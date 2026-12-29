"""LLMs: Under the Hood. Run with Python 3 and PyTorch on a CPU."""

# 1. A language we can enumerate
import argparse
from itertools import combinations, permutations

import torch
from torch import nn
import torch.nn.functional as F

torch.manual_seed(42)
torch.set_num_threads(1)

names = ["maya", "leo", "nia", "omar"]
places = ["box", "bag", "jar", "tin"]
vocab = ["<bos>", "<eos>", *names, *places,
         "put", "the", "key", "in", ".", "where", "is", "'s", "?"]
ids = {word: i for i, word in enumerate(vocab)}


def encode(text):
    return [ids[word] for word in text.split()]


def story(a, b, x, y, who):
    answer = x if who == a else y
    text = (f"<bos> {a} put the key in the {x} . "
            f"{b} put the key in the {y} . "
            f"where is {who} 's key ? {answer} . <eos>")
    return encode(text)


def make_data():
    groups = {"train": [], "valid": [], "test": []}
    for i, people in enumerate(combinations(names, 2)):
        for j, objects in enumerate(combinations(places, 2)):
            split = "train"
            if j == i:
                split = "test"
            elif j == (i + 1) % 6:
                split = "valid"
            for a, b in permutations(people):
                for x, y in permutations(objects):
                    for who in (a, b):
                        groups[split].append(story(a, b, x, y, who))
    return {k: torch.tensor(v, dtype=torch.long) for k, v in groups.items()}


data = make_data()
V, D, H, L, CONTEXT = len(vocab), 48, 4, 2, 32
assert [len(data[k]) for k in ("train", "valid", "test")] == [192, 48, 48]
assert all((rows[:, 22] == ids["?"]).all() for rows in data.values())


# 2. Causal self-attention
class Attention(nn.Module):
    def __init__(self):
        super().__init__()
        self.qkv = nn.Linear(D, 3 * D)
        self.out = nn.Linear(D, D)

    def forward(self, x):
        B, T, _ = x.shape
        d = D // H
        q, k, v = self.qkv(x).chunk(3, dim=-1)

        def heads(t):
            return t.reshape(B, T, H, d).transpose(1, 2)

        q, k, v = map(heads, (q, k, v))  # [B, H, T, d]
        scores = (q @ k.transpose(-2, -1)) / d**0.5
        allowed = torch.ones(T, T, device=x.device, dtype=torch.bool).tril()
        weights = scores.masked_fill(~allowed, -torch.inf).softmax(dim=-1)
        mixed = (weights @ v).transpose(1, 2).reshape(B, T, D)
        return self.out(mixed)


# 3. The decoder block and language model
class Block(nn.Module):
    def __init__(self):
        super().__init__()
        self.norm1 = nn.LayerNorm(D)
        self.attn = Attention()
        self.norm2 = nn.LayerNorm(D)
        self.mlp = nn.Sequential(
            nn.Linear(D, 4 * D), nn.GELU(), nn.Linear(4 * D, D)
        )

    def forward(self, x):
        x = x + self.attn(self.norm1(x))
        return x + self.mlp(self.norm2(x))


class TinyGPT(nn.Module):
    def __init__(self):
        super().__init__()
        self.token = nn.Embedding(V, D)
        self.position = nn.Embedding(CONTEXT, D)
        self.blocks = nn.ModuleList(Block() for _ in range(L))
        self.final = nn.LayerNorm(D)
        for p in self.parameters():
            if p.ndim == 2:
                nn.init.normal_(p, std=0.02)

        with torch.no_grad():
            self.token.weight.mul_(5)
            self.position.weight.mul_(5)

    def forward(self, idx, auxiliary=False):
        T = idx.size(1)
        if not 1 <= T <= CONTEXT:
            raise ValueError("Input must fit the learned position table")
        pos = torch.arange(T, device=idx.device)
        x = self.token(idx) + self.position(pos)
        first = self.blocks[0](x)
        x = first
        for i in range(1, len(self.blocks)):
            x = self.blocks[i](x)
        h = self.final(x)
        logits = F.linear(h, self.token.weight)  # [B, T, V], tied weights
        if auxiliary:
            selected = self.final(first[:, [7, 15, 22]])
            return logits, F.linear(selected, self.token.weight)
        return logits


# 4. Aligned targets and measurements
def loss_for(logits, targets):
    return F.cross_entropy(logits.reshape(-1, V), targets.reshape(-1))


@torch.no_grad()
def evaluate(model, rows):
    model.eval()
    logits = model(rows[:, :-1])
    loss = loss_for(logits, rows[:, 1:])
    accuracy = (logits[:, 22].argmax(-1) == rows[:, 23]).float().mean()
    return loss.item(), accuracy.item()


def fit(model, guided=True, steps=900):
    opt = torch.optim.AdamW(model.parameters(), lr=0.003, weight_decay=0.01)
    train = data["train"]
    for step in range(steps + 1):
        if step % 100 == 0:
            loss, acc = evaluate(model, data["valid"])
            print(f"{step:3d}  valid loss {loss:.4f}  answer accuracy {acc:.1%}")
        if step == steps:
            break
        model.train()
        batch = train[torch.randint(len(train), (32,))]
        x, targets = batch[:, :-1], batch[:, 1:]
        if guided:
            logits, owners = model(x, auxiliary=True)
            answer_loss = F.cross_entropy(logits[:, 22], batch[:, 23])
            owner_loss = loss_for(owners, batch[:, [1, 9, 19]])
            loss = loss_for(logits, targets) + 0.5 * answer_loss + 0.3 * owner_loss
        else:
            loss = loss_for(model(x), targets)
        opt.zero_grad(set_to_none=True)
        loss.backward()
        opt.step()


# 5. Prefix-only prediction, generation and a leakage test
@torch.no_grad()
def generate(model, prefix, max_new=3, temperature=0.0):
    model.eval()
    if temperature < 0:
        raise ValueError("Use a non-negative temperature")
    sequence = list(prefix)
    if not 1 <= len(sequence) <= CONTEXT:
        raise ValueError("Prefix must have 1 to 32 tokens")
    for _ in range(min(max_new, CONTEXT - len(sequence))):
        logits = model(torch.tensor([sequence]))[0, -1]
        if temperature == 0:
            token = logits.argmax().item()
        else:
            probs = (logits / temperature).softmax(dim=-1)
            token = torch.multinomial(probs, 1).item()
        sequence.append(token)
        if token == ids["<eos>"]:
            break
    return [vocab[i] for i in sequence[len(prefix):]]


@torch.no_grad()
def check_causality(model):
    model.eval()
    rows = data["valid"][:8]
    prefix_only = model(rows[:, :23])
    with_answers = model(rows[:, :-1])[:, :23]
    torch.testing.assert_close(prefix_only, with_answers, atol=1e-5, rtol=1e-5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", action="store_true",
                        help="Train with next-token loss alone")
    args = parser.parse_args()
    model = TinyGPT()
    print("Parameters", sum(p.numel() for p in model.parameters()))
    check_causality(model)
    fit(model, guided=not args.baseline)
    check_causality(model)
    loss, acc = evaluate(model, data["test"])
    print(f"Test loss {loss:.4f}  answer accuracy {acc:.1%}")
    for row in data["test"][:2]:
        prefix = row[:23].tolist()
        print(" ".join(vocab[i] for i in prefix), "->", *generate(model, prefix))
