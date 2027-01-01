"""Run with Python 3. No packages or image files required."""
from math import cos, pi, sin


def rows(ms):
    """Times relative to the middle row. Negative ms scans upwards."""
    for y in range(601):
        yield y, (y - 300) * ms / 600_000


def fan(ms, rpm=1800):
    """Rasterise the red disc alone. Report separate 8-connected patches."""
    pixels = set()
    for y, t in rows(ms):
        theta = 2 * pi * rpm / 60 * t
        x0, y0 = 400 + 200 * cos(theta), 300 + 200 * sin(theta)
        for x in range(800):
            if (x - x0)**2 + (y - y0)**2 <= 14**2:
                pixels.add((x, y))

    patches = []
    while pixels:
        stack = [pixels.pop()]
        ys = []
        while stack:
            x, y = stack.pop()
            ys.append(y)
            for i in range(x - 1, x + 2):
                for j in range(y - 1, y + 2):
                    if (i, j) in pixels:
                        pixels.remove((i, j))
                        stack.append((i, j))
        patches.append((min(ys), max(ys)))
    return sorted(patches)


def ball(ms):
    # At x = 400, test the distance from the centre at each row's own time.
    return [y for y, t in rows(ms) if abs(y - (300 + 8000*t + 4905*t*t)) <= 120]


def door(ms):
    return [320 + 8000*t for y, t in rows(ms) if y in (120, 480)]


if __name__ == "__main__":
    for ms in (0, 15, 16, 20, 25, -25, 40):
        ys = ball(ms)
        print(f"{ms:+3} ms   red patches (rows): {fan(ms)}")
        print(f"         ball: {ys[0]} to {ys[-1]} ({len(ys)} rows), door x: {door(ms)}")

    print("Scan meets the centre of the red dot:")
    for y, t in rows(25):
        theta = 2*pi*30*t
        if abs(300 + 200*sin(theta) - y) < 1e-9:
            print(f"  row {y} at {t*1000:+.3f} ms, x = {400 + 200*cos(theta):.0f}")
    print(f"Critical scan time: {600 / (200 * 2*pi*30) * 1000:.4f} ms")
