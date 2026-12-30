"""Part II. Save beside tiny_gpt.py. Run python study.py for the full CPU study."""
# @setup
import argparse
import base64
import json
import struct
import sys
from pathlib import Path

import torch
import torch.nn.functional as F

source = Path(__file__).resolve().parent
if not (source / "tiny_gpt.py").is_file():
    sys.path.insert(0, str(source.parent / "llms-under-the-hood"))
import tiny_gpt as g

SEEDS = [42, 43, 44, 45, 46]
RECIPES = {"base": (0, 0), "guided": (0.5, 0.3),
           "answer": (0.5, 0), "owner": (0, 0.3)}
MODELS = ["base", "guided"]
STEPS = list(range(0, 901, 100))
TEST = g.data["test"]
X = TEST[:, :23]
Y = TEST[:, 23]
ALT = Y.reshape(-1, 2).flip(1).flatten()


def save(file, obj):
    file.write_text(json.dumps(obj, allow_nan=False, indent=2), encoding="utf8")


def pairs(ok):
    return int(ok.reshape(-1, 2).all(1).sum())


def metrics(logits):
    chosen = logits.argmax(-1)
    ok = chosen == Y
    target = logits.gather(1, Y[:, None]).flatten()
    other = logits.gather(1, ALT[:, None]).flatten()
    return dict(correct=int(ok.sum()), both=pairs(ok),
                margin=(target - other).mean().item(),
                probability=logits.softmax(-1).gather(1, Y[:, None]).mean().item(),
                outside=int(((chosen != Y) & (chosen != ALT)).sum()),
                changes=int((chosen[::2] != chosen[1::2]).sum()))


# @fit
def train(folder, recipe, seed):
    torch.manual_seed(seed)
    model = g.TinyGPT()
    opt = torch.optim.AdamW(model.parameters(), lr=0.003, weight_decay=0.01)
    rows = g.data["train"]
    a, b = RECIPES[recipe]
    for step in range(901):
        if seed == 42 and recipe in MODELS and step in STEPS:
            torch.save(model.state_dict(), folder / f"{recipe}-{step}.pt")
        if step == 900:
            break
        model.train()
        batch = rows[torch.randint(len(rows), (32,))]
        inputs, targets = batch[:, :-1], batch[:, 1:]
        if b:
            logits, owners = model(inputs, auxiliary=True)
        else:
            logits = model(inputs)
        loss = g.loss_for(logits, targets)
        if a:
            loss = loss + a * F.cross_entropy(logits[:, 22], batch[:, 23])
        if b:
            loss = loss + b * g.loss_for(owners, batch[:, [1, 9, 19]])
        opt.zero_grad(set_to_none=True)
        loss.backward()
        opt.step()
    model.eval()
    g.check_causality(model)
    with torch.no_grad():
        report = metrics(model(X)[:, -1])
        report.update(seed=seed, recipe=recipe, test_loss=g.evaluate(model, TEST)[0],
                      train_accuracy=g.evaluate(model, rows)[1],
                      valid_accuracy=g.evaluate(model, g.data["valid"])[1])
        if recipe == "guided":
            report["swap_counts"] = []
            for h in range(g.H):
                z = trace(model, X, swap_head=(1, h, 22))[0][:, -1]
                report["swap_counts"].append(int((z.argmax(-1) == ALT).sum()))
    save(folder / f"{recipe}-{seed}.json", report)
    print(recipe, seed, report["correct"], report["both"], flush=True)


# @trace
def restore(folder, recipe, step=900):
    model = g.TinyGPT()
    state = torch.load(folder / f"{recipe}-{step}.pt", map_location="cpu",
                       weights_only=True)
    model.load_state_dict(state)
    return model.eval()


def read(model, x):
    return F.linear(model.final(x), model.token.weight)


def twin(x):
    return x.index_select(0, torch.arange(len(x)) ^ 1)


@torch.no_grad()
def trace(model, tokens, mute=(), patch=None, swap_head=None):
    """patch=(stage, row). swap_head=(block, head, row). Blocks start at 1."""
    B, T = tokens.shape
    H, D, d = g.H, g.D, g.D // g.H
    x = model.token(tokens) + model.position(torch.arange(T))
    states, maps, mixes = [], [], []
    mask = torch.ones(T, T, dtype=torch.bool).tril()
    for stage in range(g.L + 1):
        if patch and patch[0] == stage:
            t = patch[1]
            x[:, t] = twin(x[:, t])
        states.append(x)
        if stage == g.L:
            break
        block = model.blocks[stage]
        projected = block.attn.qkv(block.norm1(x))
        q, k, v = (p.reshape(B, T, H, d).transpose(1, 2)
                   for p in projected.chunk(3, dim=-1))
        scores = (q @ k.transpose(-2, -1)) / d**0.5
        weights = scores.masked_fill(~mask, -torch.inf).softmax(-1)
        maps.append(weights)
        z = weights @ v
        for layer, head in mute:
            if layer == stage + 1:
                z[:, head] = 0
        if swap_head and swap_head[0] == stage + 1:
            _, head, t = swap_head
            z[:, head, t] = twin(z[:, head, t])
        mixes.append(z)
        x = x + block.attn.out(z.transpose(1, 2).reshape(B, T, D))
        x = x + block.mlp(block.norm2(x))
    logits = read(model, x)
    if not (mute or patch or swap_head):
        torch.testing.assert_close(logits, model(tokens), rtol=1e-5, atol=1e-5)
    return logits, states, maps, mixes


# @reps
@torch.no_grad()
def representations(model):
    _, states, _, _ = trace(model, X)
    result = []
    for state in states:
        h = state[:, 22]
        m, n = h[::2], h[1::2]
        logits = read(model, h)
        chosen = logits.argmax(-1)
        result.append(dict(
            d=(m - n).norm(dim=-1).mean().item(),
            cos=F.cosine_similarity(m, n).mean().item(),
            owner=int((chosen == X[:, 19]).sum()),
            location=int((chosen == Y).sum()),
            norm=h.norm(dim=-1).mean().item(),
            example_logits=logits[:2].tolist(),
            example_prob=logits[:2].softmax(-1).tolist(),
            example_states=h[:2].tolist()))
    e = model.token.weight
    return dict(stages=result,
                name_distance=(e[2] - e[3]).norm().item(),
                name_cos=F.cosine_similarity(e[2], e[3], dim=0).item(),
                embeddings=e[2:4].tolist())


# @heads
@torch.no_grad()
def heads(model):
    _, _, maps, mixes = trace(model, X)
    table = []
    correct = torch.where(X[:, 19] == X[:, 1], 7, 15)
    other = 22 - correct
    for layer, block in enumerate(model.blocks, 1):
        for h in range(g.H):
            row = maps[layer - 1][:, h, 22]
            d = g.D // g.H
            w = block.attn.out.weight[:, h*d:(h+1)*d]
            write = F.linear(mixes[layer - 1][:, h, 22], w)
            table.append(dict(
                block=layer, head=h,
                correct=row[torch.arange(len(X)), correct].mean().item(),
                other=row[torch.arange(len(X)), other].mean().item(),
                name=row[:, 19].mean().item(),
                top=int(row.mean(0).argmax()), peak=row.mean(0).max().item(),
                norm=write.norm(dim=-1).mean().item(),
                first_two=row[:2].tolist(),
                writes=write[:2].tolist()))
    return table


# @variants
def variations(row):
    p = row.tolist()
    a, b = p[1], p[9]
    third = next(g.ids[w] for w in g.names if g.ids[w] not in (a, b))
    unused = next(g.ids[w] for w in g.places if g.ids[w] not in (p[7], p[15]))
    third_statement = [third] + p[2:7] + [unused, p[8]]
    return {
        "original": p,
        "reverse": p[:1] + p[9:17] + p[1:9] + p[17:],
        "remove_one": p[:3] + p[4:],
        "remove_two": p[:3] + p[4:11] + p[12:],
        "insert_stop": p[:17] + [p[8]] + p[17:],
        "insert_place": p[:17] + [unused] + p[17:],
        "replace_stop": p[:8] + [unused] + p[9:],
        "replace_control": p[:8] + [p[3]] + p[9:],
        "rephrase": p[:17] + p[19:22] + [p[18], p[17], p[22]],
        "short": p[:20] + [p[22]],
        "third": p[:17] + third_statement + p[17:],
    }


@torch.no_grad()
def variants(model):
    versions = [variations(row) for row in X]
    out = {}
    original = model(X)[:, -1].argmax(-1)
    for name in versions[0]:
        inputs = torch.tensor([v[name] for v in versions])
        assert inputs.size(1) <= g.CONTEXT
        assert (inputs[:, -1] == g.ids["?"]).all()
        if name == "reverse":
            assert sorted(inputs.tolist()) == sorted(X.tolist())
        logits = model(inputs)[:, -1]
        chosen = logits.argmax(-1)
        out[name] = dict(**metrics(logits), position=inputs.size(1) - 1,
                         unchanged=int((chosen == original).sum()),
                         first=int((chosen == Y)[::2].sum()),
                         second=int((chosen == Y)[1::2].sum()),
                         choices=chosen.tolist(), example=inputs[0].tolist())
    return out


# @effects
@torch.no_grad()
def experiments(model):
    logits, states, maps, mixes = trace(model, X)
    original = logits[:, -1]

    def score(z):
        summary = metrics(z)
        summary.update(donor=int((z.argmax(-1) == ALT).sum()),
                       flipped=int((z.argmax(-1) != original.argmax(-1)).sum()),
                       first_pair=z[:2].tolist())
        return summary

    out = {"clean": score(original), "heads": [], "pairs": [], "patch": []}
    units = [(i, h) for i in (1, 2) for h in range(g.H)]
    for j, (i, h) in enumerate(units):
        muted = trace(model, X, mute=[(i, h)])[0][:, -1]
        swapped = trace(model, X, swap_head=(i, h, 22))[0][:, -1]
        out["heads"].append(dict(block=i, head=h, mute=score(muted),
                                 swap=score(swapped)))
        for k in range(j):
            both = trace(model, X, mute=[units[k], (i, h)])[0][:, -1]
            out["pairs"].append(dict(indices=[k, j], **score(both)))

    for stage in range(3):
        for t in range(23):
            patched = trace(model, X, patch=(stage, t))[0][:, -1]
            out["patch"].append(dict(stage=stage, row=t, **score(patched)))
            if t < 19 or (stage == 0 and t != 19) or (stage == 2 and t != 22):
                torch.testing.assert_close(patched, original)
            if (stage, t) in ((0, 19), (2, 22)):
                torch.testing.assert_close(patched, twin(original))
    for state in states:
        torch.testing.assert_close(state[::2, :19], state[1::2, :19])
    return out


# @export
def export_weights(folder):
    # Float32 little-endian. No pickle or training code runs in the browser.
    data = {}
    for recipe in MODELS:
        state = restore(folder, recipe).state_dict()
        weights = {}
        for name, tensor in state.items():
            flat = tensor.flatten().tolist()
            raw = struct.pack(f"<{len(flat)}f", *flat)
            weights[name] = base64.b64encode(raw).decode("ascii")
        data[recipe] = weights
    payload = json.dumps(dict(models=data, vocab=g.vocab, prompts=X.tolist()),
                         separators=(",", ":"))
    (folder / "weights.js").write_text(
        "window.tinyTransformer = " + payload + ";\n", encoding="ascii")


def analyse(folder):
    for name, func in [("heads", heads), ("effects", experiments),
                       ("variants", variants)]:
        save(folder / f"{name}.json", {m: func(restore(folder, m)) for m in MODELS})
    save(folder / "reps.json", {
        m: {s: representations(restore(folder, m, s)) for s in STEPS}
        for m in MODELS})
    export_weights(folder)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("runs"))
    parser.add_argument("--quick", action="store_true",
                        help="Only reproduce the two Part I models and their tests")
    parser.add_argument("--analyse-only", action="store_true",
                        help="Reuse your own Part I checkpoints already in --out")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    if not args.analyse_only:
        for seed in SEEDS[:1] if args.quick else SEEDS:
            for method in MODELS if args.quick else RECIPES:
                train(args.out, method, seed)
    analyse(args.out)
    print("Saved checkpoints, reports and Inspector weights to", args.out)
