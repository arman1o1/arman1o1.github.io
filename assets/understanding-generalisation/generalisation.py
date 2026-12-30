"""Part III. Keep this file and Part I's tiny_gpt.py side by side."""
# @stories
import argparse
import base64
import json
import struct
import sys
from functools import lru_cache
from itertools import combinations, permutations, product
from pathlib import Path

import torch
import torch.nn.functional as F

source = Path(__file__).resolve().parent
if not (source / "tiny_gpt.py").is_file():
    sys.path.insert(0, str(source.parent / "llms-under-the-hood"))
import tiny_gpt as g

LAYOUTS = ("ABA", "ABB", "AAB")
MASKS = ("000", "100", "010", "001", "110", "011", "101", "111")
RECIPES = {
    "late": (LAYOUTS[:2], MASKS[:1]),
    "mixed": (LAYOUTS, MASKS[:1]),
    "single": (LAYOUTS, MASKS[:4]),
    "cover": (LAYOUTS, MASKS[:6]),
}
SEEDS = (42, 43, 44)


def worlds(split):
    for i, people in enumerate(combinations(g.names, 2)):
        for j, pair in enumerate(combinations(g.places, 2)):
            group = "test" if j == i else "valid" if j == (i + 1) % 6 else "train"
            if group != split:
                continue
            for a, b in permutations(people):
                for x, y in permutations(pair):
                    for z in g.places:
                        if z not in pair:
                            yield a, b, x, y, z


def render(world, layout, mask, ask):
    a, b, x, y, z = world
    names = {"A": a, "B": b}
    current, tokens = {}, ["<bos>"]
    slots, owners = [], []
    old = None
    for actor, place, short in zip(layout, (x, y, z), mask):
        if actor in current:
            old, mover = current[actor], actor
        current[actor] = place
        tokens.extend([names[actor], "put"])
        if short == "0":
            tokens.append("the")
        tokens.extend(["key", "in", "the", place, "."])
        slots.append(len(tokens) - 2)
        owners.append(names[actor])
    tokens.extend(["where", "is", names[ask], "'s", "key", "?"])
    owners.append(names[ask])
    slots.append(len(tokens) - 1)
    other = "B" if ask == "A" else "A"
    ids = [g.ids[t] for t in tokens]
    labels = [g.ids[t] for t in owners]
    return (ids, g.ids[current[ask]], slots, labels, g.ids[old],
            g.ids[current[other]], int(ask == mover))


@lru_cache(maxsize=None)
def batch(split, layout, mask):
    samples = [render(w, layout, mask, q) for w in worlds(split) for q in "AB"]
    tensors = tuple(torch.tensor(v) for v in zip(*samples))
    x, y, slots, names, stale, other, moved = tensors
    assert len(y) == (384 if split == "train" else 96)
    assert x.size(1) == 31 - mask.count("1")
    assert (x[:, -1] == g.ids["?"]).all()
    assert (slots[-1] == slots[0]).all()
    assert (y[::2] == other[1::2]).all()
    assert (y != stale).all() and (y != other).all()
    return tensors


# @train
def train(recipe, seed):
    torch.manual_seed(seed)
    model = g.TinyGPT()
    opt = torch.optim.AdamW(model.parameters(), lr=0.003, weight_decay=0.01)
    layouts, masks = RECIPES[recipe]
    datasets = []
    for mask in masks:
        rows = [batch("train", layout, mask) for layout in layouts]
        datasets.append(tuple(torch.cat(v) for v in zip(*rows)))
    rng = torch.Generator().manual_seed(1000 + seed)
    schedule = torch.randint(len(masks), (900,), generator=rng)
    for i in schedule.tolist():
        tokens, answers, slots, owners, *_ = datasets[i]
        idx = torch.randint(len(tokens), (32,))
        x = tokens[idx]
        target = torch.cat((x[:, 1:], answers[idx, None]), dim=1)
        pos = torch.arange(x.size(1))
        h = model.token(x) + model.position(pos)
        first = model.blocks[0](h)
        final = model.blocks[1](first)
        logits = F.linear(model.final(final), model.token.weight)
        owner_logits = F.linear(model.final(first[:, slots[0]]), model.token.weight)
        loss = (g.loss_for(logits, target)
                + 0.5 * F.cross_entropy(logits[:, -1], answers[idx])
                + 0.3 * g.loss_for(owner_logits, owners[idx]))
        opt.zero_grad(set_to_none=True)
        loss.backward()
        opt.step()
    return model.eval()


def checkpoint(folder, recipe, seed):
    target = folder / f"{recipe}-{seed}.pt"
    if not target.exists():
        if recipe == "original":
            torch.manual_seed(42)
            model = g.TinyGPT()
            g.fit(model, guided=True)
        else:
            model = train(recipe, seed)
        torch.save(model.state_dict(), target)
    model = g.TinyGPT()
    model.load_state_dict(torch.load(target, map_location="cpu", weights_only=True))
    return model.eval()


# @evaluate
@torch.no_grad()
def evaluate(model, split, layout, mask, detail=False):
    x, y, slots, owners, stale, other, moved = batch(split, layout, mask)
    logits = model(x)[:, -1]
    prob = logits.softmax(-1)
    conf, pred = prob.max(-1)
    correct = pred == y
    old = pred == stale
    wrong = pred == other
    outside = ~(correct | old | wrong)
    target_p = prob[torch.arange(len(y)), y]
    stats = dict(n=len(y), correct=int(correct.sum()),
                 both=int(correct.reshape(-1, 2).all(1).sum()),
                 stale=int(old.sum()), wrong_owner=int(wrong.sum()),
                 outside=int(outside.sum()), mover_ok=int(correct[moved == 1].sum()),
                 static_ok=int(correct[moved == 0].sum()),
                 confidence=conf.mean().item(),
                 loss=F.cross_entropy(logits, y).item())
    assert sum(stats[k] for k in ("correct", "stale", "wrong_owner", "outside")) == len(y)
    if detail:
        stats.update(pred=pred.tolist(), target=y.tolist(), conf=conf.tolist(),
                     p_true=target_p.tolist(), tokens=x.tolist(),
                     logits=logits.tolist())
    return stats


def test_grid(model, detail=False):
    return {mask: {layout: evaluate(model, "test", layout, mask, detail)
                   for layout in LAYOUTS} for mask in MASKS}


def save(path, data):
    path.write_text(json.dumps(data, allow_nan=False, separators=(",", ":")),
                    encoding="utf8")


# @edits
def contrasts():
    groups = {name: [] for name in ("actor", "relevant", "irrelevant", "stale")}
    validation = set(worlds("valid"))
    for w in worlds("test"):
        a, b, x, y, z = w
        spare = next(p for p in g.places if p not in (x, y, z))
        for q in "AB":
            groups["actor"].append((render(w, "ABA", "000", q),
                                    render(w, "ABB", "000", q)))
            for layout in LAYOUTS:
                src = render(w, layout, "000", q)
                if g.ids[z] < g.ids[spare]:  # count each unordered pair once
                    twin = (a, b, x, y, spare)
                    key = "relevant" if layout[-1] == q else "irrelevant"
                    groups[key].append((src, render(twin, layout, "000", q)))
                # The first occurrence of the repeated name is obsolete.
                old_index = 1 if layout == "ABB" else 0
                changed = list(w)
                changed[2 + old_index] = spare
                if tuple(changed) in validation:
                    groups["stale"].append((src, render(changed, layout, "000", q)))
    return groups


@torch.no_grad()
def paired(model):
    report = {}
    for kind, pairs in contrasts().items():
        left, right = zip(*pairs)
        x, y = torch.tensor([r[0] for r in left]), torch.tensor([r[1] for r in left])
        u, v = torch.tensor([r[0] for r in right]), torch.tensor([r[1] for r in right])
        assert ((x != u).sum(-1) == 1).all()
        sensitive = kind in ("actor", "relevant")
        assert ((y != v) == sensitive).all()
        p, q = (model(tokens)[:, -1].softmax(-1) for tokens in (x, u))
        first, second = p.argmax(-1), q.argmax(-1)
        tv = (p - q).abs().sum(1) / 2
        report[kind] = dict(
            n=len(pairs), changed=int((first != second).sum()),
            both=int(((first == y) & (second == v)).sum()),
            tv=tv.mean().item(), max_tv=tv.max().item())
    return report


# @confidence
def reliability(rows, threshold):
    pred, truth, conf = (torch.tensor([item for r in rows for item in r[field]])
                         for field in ("pred", "target", "conf"))
    hit = (pred == truth)
    accept = conf >= threshold
    cells = []
    for b in range(10):
        in_bin = (conf * 10).long().clamp(max=9) == b
        cells.append(dict(n=int(in_bin.sum()), correct=int(hit[in_bin].sum()),
                          total_conf=float(conf[in_bin].double().sum())))
    return dict(n=len(pred), accepted=int(accept.sum()),
                accepted_correct=int((hit & accept).sum()), cells=cells)


# @export
def export(models, folder):
    encoded = {}
    for name, model in models.items():
        weights = {}
        for key, t in model.state_dict().items():
            raw = struct.pack(f"<{t.numel()}f", *t.flatten().tolist())
            weights[key] = base64.b64encode(raw).decode("ascii")
        encoded[name] = weights
    payload = dict(models=encoded, vocab=g.vocab, worlds=list(worlds("test")))
    (folder / "checkpoints.js").write_text(
        "window.keyStudy=" + json.dumps(payload, separators=(",", ":")) + ";\n",
        encoding="ascii")


def run(folder, quick=False):
    folder.mkdir(parents=True, exist_ok=True)
    models, results = {}, {}
    runs = [("original", 42)] + list(product(RECIPES, SEEDS[:1] if quick else SEEDS))
    for name, seed in runs:
        model = checkpoint(folder, name, seed)
        tag = f"{name}-{seed}"
        if seed == 42:
            models[name] = model
        grid = test_grid(model, detail=seed == 42)
        if seed == 42:
            save(folder / f"{tag}-predictions.json", grid)
        report = {m: {k: {a: b for a, b in v.items() if not isinstance(b, list)}
                      for k, v in rows.items()} for m, rows in grid.items()}
        result = dict(test=report, edits=paired(model))
        if name != "original":
            result["train"] = {l: evaluate(model, "train", l, "000") for l in LAYOUTS}
            result["valid"] = {l: evaluate(model, "valid", l, "000") for l in LAYOUTS}
        else:
            result["part1"] = g.evaluate(model, g.data["test"])
        if seed == 42:
            result["reliability"] = {
                m: reliability(list(rows.values()), 0.9) for m, rows in grid.items()}
        results[tag] = result
        print(tag, [report["000"][l]["correct"] for l in LAYOUTS], flush=True)
    export(models, folder)
    save(folder / "results.json", results)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("key-runs"))
    parser.add_argument("--quick", action="store_true", help="Use seed 42 only")
    args = parser.parse_args()
    run(args.out, args.quick)
