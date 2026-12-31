"""Run with Python 3.13 and PyTorch 2.8 on CPU. See --help for the two modes."""

import argparse
import json
import math
import statistics
from pathlib import Path

import torch
from torch import nn


HERE = Path(__file__).resolve().parent
SEEDS = range(5)
# (time inputs, enforce zero endpoints, period)
SETUPS = {
    "raw": ("t", False, None),
    "fixed": ("t", True, None),
    "pair": ("pair", False, 2.0),
    "both": ("pair", True, 2.0),
    "slow": ("pair", True, 2.1),
    "cos": ("cos", True, 2.0),
    "push_pair": ("pair", True, 2.0),
    "push_cos": ("cos", True, 2.0),
}


class String(nn.Module):
    def __init__(self, setup):
        super().__init__()
        self.mode, self.fixed, self.period = SETUPS[setup]
        width = 3 if self.mode == "pair" else 2
        self.net = nn.Sequential(nn.Linear(width, 32), nn.Tanh(),
                                 nn.Linear(32, 32), nn.Tanh(), nn.Linear(32, 1))

    def forward(self, xt):
        x, t = xt.split(1, dim=1)
        if self.period:
            phase = (2 * math.pi / self.period) * t
            inputs = (x, phase.cos()) if self.mode == "cos" else (x, phase.cos(), phase.sin())
            xt = torch.cat(inputs, dim=1)
        y = self.net(xt)
        return 4 * x * (1 - x) * y if self.fixed else y


def grad(y, xt):
    # Each output depends only on its own row of xt.
    return torch.autograd.grad(y.sum(), xt, create_graph=True)[0]


def residual(model, xt):
    xt = xt.requires_grad_(True)
    dx, dt = grad(model(xt), xt).split(1, dim=1)
    return grad(dt, xt)[:, 1:] - grad(dx, xt)[:, :1]


def mse(y):
    return y.square().mean()


def train(setup, seed):
    torch.manual_seed(seed)
    model = String(setup)
    # Separate generator so changing the input width doesn't change the points.
    rng = torch.Generator().manual_seed(seed + 1000)
    optimiser = torch.optim.Adam(model.parameters(), lr=0.002)
    for _ in range(1500):
        optimiser.zero_grad()
        interior = torch.rand(512, 2, generator=rng)
        x = torch.rand(128, 1, generator=rng)
        t = torch.rand(128, 1, generator=rng)
        pde = mse(residual(model, interior))
        start = torch.cat((x, torch.zeros_like(x)), dim=1).requires_grad_(True)
        y = model(start)
        profile = torch.sin(math.pi * x)
        velocity = math.pi * profile if setup.startswith("push_") else 0
        ic = mse(y - profile) + mse(grad(y, start)[:, 1:] - velocity)
        bc = 0
        if not model.fixed:
            left = model(torch.cat((torch.zeros_like(t), t), dim=1))
            right = model(torch.cat((torch.ones_like(t), t), dim=1))
            bc = mse(left) + mse(right)
        loss = pde + 10 * (ic + bc)
        loss.backward()
        optimiser.step()
    return model


def restore(setup, weights):
    model = String(setup).double()
    model.load_state_dict({k: torch.tensor(v, dtype=torch.float64) for k, v in weights.items()})
    return model


def grid(times):
    x = torch.linspace(0, 1, 101, dtype=torch.float64)
    t, x = torch.meshgrid(times, x, indexing="ij")
    xt = torch.stack((x, t), dim=-1).reshape(-1, 2)
    return xt, torch.sin(math.pi * x) * torch.cos(math.pi * t)


def original_stats(model):
    # One slice every 0.01. No finite differences, including at the endpoints.
    xt, exact = grid(torch.arange(601, dtype=torch.float64) / 100)
    with torch.no_grad():
        pred = model(xt).reshape_as(exact)
    r = torch.cat([residual(model, part).detach() for part in xt.split(4096)]).reshape_as(exact)
    rmse = (pred - exact).square().mean(1).sqrt()
    rms = r.square().mean(1).sqrt()
    limit = model.net[2:](model.net[0].weight[:, 1].sign()).item()
    assert model.net[0].weight[:, 1].ne(0).all()
    print("Time   Left    Centre   Right    RMSE       RMS residual")
    for i in (0, 50, 100, 150, 200, 300, 400, 500, 600):
        print(f"{i/100:4.1f} {pred[i,0]:8.4f} {pred[i,50]:8.4f} {pred[i,-1]:8.4f}"
              f" {rmse[i]:10.7f} {rms[i]:10.7f}")
    print(f"Error ratio {rmse[-1]/rmse[0]:.4f}, residual ratio {rms[0]/rms[-1]:.4f}")
    print(f"Limit {limit:.10f}")
    return dict(limit=limit, rmse=rmse.tolist(), rms=rms.tolist())


@torch.no_grad()
def scores(model, push):
    xt, exact = grid(torch.arange(4301, dtype=torch.float64) / 100)
    if push:
        x, t = xt.T
        exact += (torch.sin(math.pi * x) * torch.sin(math.pi * t)).reshape_as(exact)
    pred = torch.cat([model(part) for part in xt.split(16384)]).reshape_as(exact)
    err = (pred - exact).square()
    windows = {"fit": (0, 101), "next": (101, 201), "later": (201, 601),
               "opposite": (2100, 2201), "return": (4200, 4301)}
    return {name: err[a:b].mean().sqrt().item() for name, (a, b) in windows.items()}


def read_js(path):
    return json.loads(path.read_text(encoding="utf-8").split("=", 1)[1].strip().removesuffix(";"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--train", nargs="*", metavar="SETUP",
                        help="Train all 40 models, or just the named setups. Export lab data.")
    parser.add_argument("--original", type=Path, help="Original wave.js, if training without models.js.")
    parser.add_argument("--out", type=Path, help="Export results here, even if using saved weights.")
    args = parser.parse_args()
    torch.set_num_threads(1)
    training = set(SETUPS if args.train == [] else args.train or [])
    if not training.issubset(SETUPS):
        parser.error("Choose from " + ", ".join(SETUPS))
    saved = {} if args.original and training == SETUPS.keys() else read_js(HERE / "models.js")
    original = read_js(args.original) if args.original else saved["original"]
    stats = original_stats(restore("raw", original))
    runs, measurements = {}, {}
    for setup in SETUPS:
        runs[setup], measurements[setup] = [], []
        for seed in SEEDS:
            if setup in training:
                model = train(setup, seed)
                weights = {k: v.tolist() for k, v in model.state_dict().items()}
            else:
                weights = saved["runs"][setup][seed]
            runs[setup].append(weights)
            row = scores(restore(setup, weights), setup.startswith("push_"))
            measurements[setup].append(row)
            print(setup, seed, " ".join(f"{v:.6f}" for v in row.values()), flush=True)
        print("Median", setup, {k: round(statistics.median(r[k] for r in measurements[setup]), 6)
                                for k in row})
    curves = {k: [round(v, 9) for v in stats[k]] for k in ("rmse", "rms")}
    result = {"original": original, "runs": runs, "curves": curves}
    summary = {"original": stats, "runs": measurements}
    if training or args.out:
        folder = args.out or HERE
        folder.mkdir(parents=True, exist_ok=True)
        js = json.dumps(result, separators=(",", ":"), allow_nan=False)
        (folder / "models.js").write_text(f"const waveModels = {js};\n", encoding="utf-8")
        (folder / "results.json").write_text(json.dumps(summary, indent=2, allow_nan=False) + "\n",
                                              encoding="utf-8")
    elif (HERE / "results.json").exists():
        published = json.loads((HERE / "results.json").read_text(encoding="utf-8"))
        for key, value in stats.items():
            torch.testing.assert_close(value, published["original"][key], atol=1e-8, rtol=1e-7)
        torch.testing.assert_close(measurements, published["runs"], atol=1e-8, rtol=1e-7)
        torch.testing.assert_close(curves, saved["curves"], atol=1e-8, rtol=1e-7)
        print("All saved measurements agree.")


if __name__ == "__main__":
    main()
