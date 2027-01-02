"""Run python experiment.py with NumPy and the previous post's models.js."""

import json
from pathlib import Path

import numpy as np


def load_weights():
    path = Path(__file__).with_name("models.js")
    if not path.exists():
        path = path.parent.parent / "wave-extrapolation" / "models.js"
    data = path.read_text(encoding="utf-8").split("=", 1)[1].strip().removesuffix(";")
    weights = json.loads(data)["runs"]["cos"][0]  # Cosine input, fixed ends, seed 0
    return {k: np.array(v) for k, v in weights.items()}


def predict(x, t, weights):
    h = np.column_stack((x, np.full_like(x, np.cos(np.pi * t))))
    for layer in (0, 2, 4):
        h = h @ weights[f"net.{layer}.weight"].T + weights[f"net.{layer}.bias"]
        if layer != 4:
            h = np.tanh(h)
    return 4 * x * (1 - x) * h[:, 0]


def wave(n, x, t):
    return np.sin(n * np.pi * x) * np.cos(n * np.pi * t[:, None])


def rmse(error):
    return np.sqrt(np.mean(error**2))


def main():
    x = np.arange(201) / 200
    t = np.arange(1201) / 200
    exact = wave(1, x, t)
    error = wave(201, x, t) - exact
    weights = load_weights()
    model_error = np.array([predict(x, time, weights) for time in t]) - exact

    # Rows are times, columns are positions. Odd indices are the new midpoints.
    grids = {
        "Original": np.s_[::2, ::2],
        "Shift x": np.s_[::2, 1::2],
        "Shift t": np.s_[1::2, ::2],
        "Shift both": np.s_[1::2, 1::2],
        "All points": np.s_[:, :],
    }
    print("Grid           Points     Wave RMSE     Max |diff|    Model RMSE")
    for name, grid in grids.items():
        d = error[grid]
        print(f"{name:12} {d.size:8,} {rmse(d):13.7g} {np.abs(d).max():14.7g}"
              f" {rmse(model_error[grid]):13.8f}")


if __name__ == "__main__":
    main()
