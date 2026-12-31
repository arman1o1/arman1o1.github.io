"""Run python reproduce.py with NumPy installed and wave.js beside this file."""

import json
import sys
from itertools import combinations
from pathlib import Path

import numpy as np


def predict(p, inputs):
    h = np.tanh(inputs @ p["net.0.weight"].T + p["net.0.bias"])
    h = np.tanh(h @ p["net.2.weight"].T + p["net.2.bias"])
    return (h @ p["net.4.weight"].T + p["net.4.bias"]).ravel()


def reorder(p, order):
    # Reorder both the first layer's outputs and the next layer's inputs.
    return {
        **p,
        "net.0.weight": p["net.0.weight"][order],
        "net.0.bias": p["net.0.bias"][order],
        "net.2.weight": p["net.2.weight"][:, order],
    }


def swap(i, j):
    # The article numbers neurons from 1 to 32.
    order = np.arange(32)
    order[[i - 1, j - 1]] = [j - 1, i - 1]
    return order


def average(a, b, alpha=0.5):
    return {key: (1 - alpha) * a[key] + alpha * b[key] for key in a}


source = Path(__file__).with_name("wave.js").read_text(encoding="utf-8")
data = json.loads(source.split("=", 1)[1].strip().removesuffix(";"))
a = {key: np.asarray(value, dtype=np.float64) for key, value in data.items()}
reverse = np.arange(32)[::-1]
b = reorder(a, reverse)

axis = np.linspace(0, 1, 101)
x, t = np.meshgrid(axis, axis)
inputs = np.column_stack((x.ravel(), t.ravel()))
target = (np.sin(np.pi * x) * np.cos(np.pi * t)).ravel()


def rmse(prediction):
    return np.sqrt(np.mean((prediction - target) ** 2))


ya = predict(a, inputs)
yb = predict(b, inputs)
merged = predict(average(a, b), inputs)
aligned = predict(average(a, reorder(b, np.argsort(reverse))), inputs)

print(f"Original RMSE              {rmse(ya):.10f}")
print(f"Reversed RMSE              {rmse(yb):.10f}")
print(f"50/50 weight average RMSE  {rmse(merged):.10f}")
print(f"50/50 output average RMSE  {rmse((ya + yb) / 2):.10f}")
print(f"Aligned average RMSE       {rmse(aligned):.10f}")
print(f"Max |original - reversed|  {np.max(np.abs(ya - yb)):.3e}")
print(f"Weight average / original  {rmse(merged) / rmse(ya):.4f}x")
print(f"Centre at t=0              {ya[50]:.6f} -> {merged[50]:.6f}")
print(f"Midpoint maximum           {merged.max():.6f}")

if "--swaps" in sys.argv:
    errors = []
    for i, j in combinations(range(1, 33), 2):
        model = average(a, reorder(a, swap(i, j)))
        errors.append((float(rmse(predict(model, inputs))), i, j))
    print("Single swaps (RMSE, i, j):", len(errors))
    print("Minimum", min(errors))
    print("Median RMSE", np.median([row[0] for row in errors]))
    print("Maximum", max(errors))

if "--curves" in sys.argv:
    # Each of these permutations is its own inverse, so the curves are symmetric.
    for order in [reverse, swap(16, 17), swap(9, 27)]:
        other = reorder(a, order)
        curve = [rmse(predict(average(a, other, i / 100), inputs)) for i in range(51)]
        print(json.dumps([round(float(error), 10) for error in curve]))
