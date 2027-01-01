"""Python 3.13, NumPy 2.2 and PyTorch 2.8 on CPU. Run python experiment.py."""
import argparse
import json
from pathlib import Path

import numpy as np
import torch

STEPS = 256
TIMES = [2, 4, 6, 8, 10, 12, 18]
START, TRUE = -0.42, -0.4
# 40 midpoints, plus the separate example from the article.
STARTS = np.r_[START, np.arange(-439, -360, 2) / 1000]
BUDGET, MAX_MOVE, HALVINGS = 6, 0.01, 8
PLACES = [1, 2, 3, 4, 5, 6]


def sources(t, n):
    angle = 0.8184 * np.arange(t * n + 1) / n
    return 0.72 * np.stack((np.cos(angle), np.sin(angle)), axis=1)


def backward(v, t, n=STEPS):
    """Reverse-mode differentiation of the actual sequence of kicks and drifts."""
    u = torch.tensor(v, dtype=torch.float64, requires_grad=True)
    binary = torch.from_numpy(sources(t, n))
    x = torch.zeros_like(u)
    q = torch.stack((x, x + 1.2), dim=1)
    p = torch.stack((u, x), dim=1)
    h = 1 / n
    for i, b in enumerate(binary[:-1]):
        a, c = b - q, -b - q
        force = a / (a.square().sum(1, keepdim=True) + 0.035).pow(1.5)
        force = force + c / (c.square().sum(1, keepdim=True) + 0.035).pow(1.5)
        # Adjacent half-kicks combine. The last kick cannot affect position.
        p = p + (h / 2 if i == 0 else h) * force
        q = q + h * p

    target = q[-1].detach()  # The last launch is the reference run.
    loss = 0.5 * (q - target).square().sum(dim=1)
    slope, = torch.autograd.grad(loss.sum(), u)
    return q.detach().numpy(), slope.detach().numpy()


def fly(v, times=TIMES, n=STEPS, tangent=False, central=False):
    """Batched Verlet. Optionally propagate dq/dv forward, independent of PyTorch."""
    vx = np.asarray(v, dtype=np.float64).ravel().copy()
    x = np.zeros_like(vx)
    y = x + 1.2
    vy = x.copy()
    if tangent:
        sx, sy, ux, uy = x.copy(), x.copy(), x + 1, x.copy()
    h = 1 / n
    save = {t * n for t in times}
    out = []
    for i, (bx, by) in enumerate(sources(max(times), n)[:-1]):
        if central:
            bx = by = 0.0
        dt = h / 2 if i == 0 else h
        for dx, dy in ((bx - x, by - y), (-bx - x, -by - y)):
            r = dx * dx + dy * dy + 0.035
            k = dt / (r * np.sqrt(r))
            vx += k * dx
            vy += k * dy
            if tangent:
                dot = 3 * (dx * sx + dy * sy) / r
                ux += k * (dx * dot - sx)
                uy += k * (dy * dot - sy)
        x += h * vx
        y += h * vy
        if tangent:
            sx += h * ux
            sy += h * uy
        if i + 1 in save:
            out.append(np.stack((x, y, sx, sy) if tangent else (x, y), axis=-1))
    return np.stack(out)


def length(a):
    return np.linalg.norm(a, axis=-1)


def objective(q, target):
    return 0.5 * np.sum((q - target) ** 2, axis=-1)


def fit(target):
    """One independent fit per (time, start). Use forward sensitivities for speed."""
    v = np.tile(np.r_[STARTS, np.full(len(PLACES), START)], (len(TIMES), 1))
    observed = np.repeat(target[:, None], v.shape[1], axis=1)
    for i, places in enumerate(PLACES):
        observed[:, len(STARTS) + i] = target.round(places)
    rows = np.arange(len(TIMES))
    paths = []
    for step in range(BUDGET + 1):
        data = fly(v, tangent=True).reshape(len(rows), *v.shape, 4)
        local = data[rows, rows]
        miss = local[:, :, :2] - observed
        error = length(miss)
        at10 = length(data[TIMES.index(10), :, :, :2] - target[TIMES.index(10)])
        paths.append(np.stack((v, error, at10), axis=-1))
        if step == BUDGET:
            break
        j = local[:, :, 2:]
        delta = -(j * miss).sum(-1) / np.maximum((j * j).sum(-1), 1e-24)
        delta = delta.clip(-MAX_MOVE, MAX_MOVE)
        # Evaluate every candidate in a batch. Take the first strict improvement.
        candidates = v[:, :, None] + delta[:, :, None] * (0.5 ** np.arange(HALVINGS + 1))
        trial = fly(candidates).reshape(len(rows), *candidates.shape, 2)[rows, rows]
        improved = length(trial - observed[:, :, None]) < error[:, :, None]
        choice = np.take_along_axis(candidates, improved.argmax(-1)[..., None], -1)[..., 0]
        v = np.where(improved.any(-1) & (error > 1e-10), choice, v)
    return np.stack(paths, axis=2)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path(__file__).with_name("results.js"))
    args = parser.parse_args()
    torch.set_num_threads(1)
    initial = fly(np.r_[STARTS, TRUE], tangent=True)
    central = fly([START], tangent=True, central=True)
    target = initial[:, -1, :2]
    q, j = initial[:, :-1, :2], initial[:, :-1, 2:]
    slope = ((q - target[:, None]) * j).sum(-1)
    loss = objective(q, target[:, None])
    out = {}
    for k, t in enumerate(TIMES):
        pos, grad = backward(np.r_[STARTS, TRUE], t)
        np.testing.assert_allclose(pos, initial[k, :, :2], rtol=1e-7, atol=2e-7)
        np.testing.assert_allclose(grad[:-1], slope[k], rtol=2e-6, atol=2e-6)
        print(f"T={t:2} loss={loss[k,0]:.9g} grad={grad[0]:.9g} sensitivity={length(j[k,0]):.9g}",
              flush=True)
        out[t] = dict(target=target[k].tolist(), start=q[k,0].tolist(),
                      central=length(central[k, 0, 2:]),
                      grad=grad[0], sensitivity=length(j[k,0]), loss=loss[k,0])

    # The target stays fixed at the endpoint of the reference launch.
    ds = 10.0 ** -np.arange(1, 11)
    high, low = np.split(fly(np.r_[START + ds, START - ds]), 2, axis=1)
    fd = (objective(high, target[:, None]) - objective(low, target[:, None])) / (2 * ds)
    perturbations = np.array([0, 0.0001, 0.001, 0.02])
    examples = fly(START + perturbations)
    lengths = [0.01, 0.001, 0.0001, 0.00001]
    moved = STARTS[None, :, None] - np.sign(slope[:, :, None]) * lengths
    idx = np.arange(len(TIMES))
    trials = fly(moved).reshape(len(idx), *moved.shape, 2)[idx, idx]
    improved = objective(trials, target[:, None, None]) < loss[:, :, None]
    for k, t in enumerate(TIMES):
        out[t].update(fd=fd[k].tolist(), moves=lengths,
                      better=improved[k, 1:].sum(0).tolist(),
                      offsets=perturbations.tolist(),
                      examples=objective(examples[k], target[k]).tolist())
        print(t, "downhill out of 40", out[t]["better"], "differences", fd[k, 2:7])

    # Refine both launches together, keeping the same two initial conditions.
    for n in [64, 128, 256, 512, 1024, 2048]:
        fine = fly([START, TRUE], n=n, tangent=True)
        for k, t in enumerate(TIMES):
            d = fine[k, 0, :2] - fine[k, 1, :2]
            g = d @ fine[k, 0, 2:]
            out[t].setdefault("refinement", []).append([n, 0.5 * (d @ d), g])
    paths, rounded = np.split(fit(target), [len(STARTS)], axis=1)
    for k, t in enumerate(TIMES):
        out[t]["paths"] = paths[k].tolist()
        out[t]["rounded"] = rounded[k, :, -1].tolist()
        print(t, "hits at fit time / at 10", (paths[k, 1:, -1, 1:] < 0.01).sum(0),
              "example", paths[k, 0, -1])
    print("Rounded early observation: velocity, fit distance, distance at 10", rounded[0, :, -1])
    args.out.write_text("const chaosResults = " + json.dumps(out, allow_nan=False,
                        separators=(",", ":")) + ";\n", encoding="utf-8")


if __name__ == "__main__":
    main()
