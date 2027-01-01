// All distances are in mm, except for the transport solve which uses grid cells.
const GlassOptics = (() => {
  const W = 256, H = 160, pitch = 160 / W, index = 1.5, focus = 500;
  const field = () => new Float64Array(W * H);

  // Cell-centred multigrid for Δu = b. Copy the nearest value across each
  // boundary so the normal derivative vanishes along the four edges.
  function relax(u, b, w, h, passes) {
    for (let pass = 0; pass < passes; pass++) {
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i++) {
          u[i] = (u[x ? i - 1 : i] + u[x + 1 < w ? i + 1 : i] +
            u[y ? i - w : i] + u[y + 1 < h ? i + w : i] - b[i]) * .25;
        }
      }
    }
  }

  function cycle(u, b, w, h) {
    if (h === 5) return relax(u, b, w, h, 40);
    relax(u, b, w, h, 3);
    const half = w / 2, size = w * h / 4;
    const residual = new Float64Array(size), correction = new Float64Array(size);
    // Summing a 2 × 2 block includes the factor of four for double spacing.
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        residual[(y >> 1) * half + (x >> 1)] += b[i] + 4 * u[i]
          - u[x ? i - 1 : i] - u[x + 1 < w ? i + 1 : i]
          - u[y ? i - w : i] - u[y + 1 < h ? i + w : i];
      }
    }
    cycle(correction, residual, half, h / 2);
    for (let y = 0, i = 0; y < h; y++) {
      const row = (y >> 1) * half;
      const dy = y === 0 || y === h - 1 ? 0 : (y & 1 ? half : -half);
      for (let x = 0; x < w; x++, i++) {
        const j = row + (x >> 1);
        const dx = x === 0 || x === w - 1 ? 0 : (x & 1 ? 1 : -1);
        u[i] += (9 * correction[j] + 3 * (correction[j + dx] + correction[j + dy])
          + correction[j + dx + dy]) / 16;
      }
    }
    relax(u, b, w, h, 3);
  }

  // Map the wall back to uniformly illuminated glass. For G(q) = q + ∇u,
  // det(DG) = target, or (1 + Δu/2)² = target + ((uxx-uyy)/2)² + uxy².
  function transport(target) {
    const u = field(), b = field();
    for (let pass = 0; pass < 16; pass++) {
      let sum = 0;
      for (let y = 0, i = 0; y < H; y++) {
        const top = y ? -W : 0, bottom = y + 1 < H ? W : 0;
        for (let x = 0; x < W; x++, i++) {
          const l = x ? i - 1 : i, r = x + 1 < W ? i + 1 : i;
          const diff = (u[l] + u[r] - u[i + top] - u[i + bottom]) / 2;
          const xy = (u[r + bottom] - u[r + top] - u[l + bottom] + u[l + top]) / 4;
          b[i] = 2 * (Math.sqrt(target[i] + diff * diff + xy * xy) - 1);
          sum += b[i];
        }
      }
      // Neumann compatibility. The nonlinear solve and linear solve are inexact.
      for (let i = 0; i < b.length; i++) b[i] -= sum / b.length;
      cycle(u, b, W, H);
    }
    return u;
  }

  // A separable minimum over parabolas, transposing after each axis.
  // Refine the winning grid point with a local quadratic fit.
  function minimise(a, w, h) {
    const out = field();
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let j = 0;
      for (let x = 0; x < w; x++) {
        while (j + 1 < w && a[row + j + 1] - a[row + j] + j - x + .5 < 0) j++;
        const i = row + j, l = j ? i - 1 : i, r = j + 1 < w ? i + 1 : i;
        const slope = (a[r] - a[l]) / 2 + j - x;
        const bend = Math.max(.01, 1 + a[r] + a[l] - 2 * a[i]);
        const shift = Math.max(-.5, Math.min(.5, -slope / bend));
        out[x * h + y] = a[i] + .5 * (j - x) ** 2 + shift * (slope + .5 * shift * bend);
      }
    }
    return out;
  }

  function design(light) {
    // Lift the blacks to keep the inverse map smooth and divide by mean power.
    const mean = light.reduce((sum, v) => sum + v, 0) / light.length;
    const target = light.map(v => (v + .09) / (mean + .09));
    const u = transport(target);
    // φ(p) = -min_q (u(q) + |p-q|²/2), so q = p + ∇φ(p).
    const cost = minimise(minimise(u, W, H), H, W);
    const centre = cost.reduce((sum, v) => sum + v, 0) / cost.length;
    const height = cost.map(v => (centre - v) * pitch ** 2 / ((index - 1) * focus));
    return {height, target};
  }

  // Parallel incident beam. Rotate the plate around its vertical centre line.
  // Refract into the flat face, then from glass into air at the local normal.
  function trace(height, distance, tilt) {
    const angle = tilt * Math.PI / 180, s = Math.sin(angle), c = Math.cos(angle);
    const ix = -s / index, iz = Math.sqrt(1 - ix * ix);
    const X = field(), Y = field(), power = field();
    for (let y = 0, i = 0; y < H; y++) {
      for (let x = 0; x < W; x++, i++) {
        const hx = (height[x + 1 < W ? i + 1 : i] - height[x ? i - 1 : i]) / (2 * pitch);
        const hy = (height[y + 1 < H ? i + W : i] - height[y ? i - W : i]) / (2 * pitch);
        const nz = 1 / Math.sqrt(1 + hx * hx + hy * hy);
        const dot = (iz - hx * ix) * nz;
        const disc = 1 - index ** 2 * (1 - dot * dot);
        if (disc < 0 || dot <= 0) continue;
        const k = (Math.sqrt(disc) - index * dot) * nz;
        const tx = index * ix - k * hx, ty = -k * hy, tz = index * iz + k;
        const forward = c * tz - s * tx;
        if (forward <= 0) continue;
        const px = (x + .5 - W / 2) * pitch;
        const travel = (distance + s * px - c * height[i]) / forward;
        X[i] = (c * px + s * height[i] + travel * (c * tx + s * tz)) / pitch + W / 2 - .5;
        Y[i] = y + travel * ty / pitch;
        power[i] = c * (1 - hx * ix / iz);
      }
    }
    return {X, Y, power};
  }

  // Integrate over each cell with bilinear interpolation of the ray map.
  // Add the ray's energy to its four nearest pixels, clipping at the wall.
  function expose({X, Y, power}) {
    const image = field();
    for (let y = 0; y < H - 1; y++) {
      for (let x = 0; x < W - 1; x++) {
        const i = y * W + x, j0 = i + W;
        const valid = power[i] && power[i + 1] && power[j0] && power[j0 + 1];
        // The outer half cells extrapolate the last internal interval.
        for (let sy = y ? 0 : -2; sy < (y === H - 2 ? 6 : 4); sy++) {
          const dy = (sy + .5) / 4;
          const x0 = X[i] + dy * (X[j0] - X[i]);
          const y0 = Y[i] + dy * (Y[j0] - Y[i]);
          const dx1 = X[i + 1] + dy * (X[j0 + 1] - X[i + 1]) - x0;
          const dy1 = Y[i + 1] + dy * (Y[j0 + 1] - Y[i + 1]) - y0;
          for (let sx = x ? 0 : -2; sx < (x === W - 2 ? 6 : 4); sx++) {
            const dx = (sx + .5) / 4;
            const cell = (sy < 2 ? i : j0) + (sx < 2 ? 0 : 1);
            const weight = power[cell] / 16;
            if (!weight) continue;
            // Do not interpolate through a totally internally reflected neighbour.
            const u = valid ? x0 + dx * dx1 : X[cell], v = valid ? y0 + dx * dy1 : Y[cell];
            const a = Math.floor(u), b = Math.floor(v), j = b * W + a;
            const fx = u - a, fy = v - b;
            if (a < -1 || a >= W || b < -1 || b >= H) continue;
            if (b >= 0 && a >= 0) image[j] += weight * (1 - fx) * (1 - fy);
            if (b >= 0 && a < W - 1) image[j + 1] += weight * fx * (1 - fy);
            if (b < H - 1 && a >= 0) image[j + W] += weight * (1 - fx) * fy;
            if (b < H - 1 && a < W - 1) image[j + W + 1] += weight * fx * fy;
          }
        }
      }
    }
    return image;
  }

  // Uniform circular source, approximated by translating the central projection.
  const sunDiameter = distance => 2 * distance * Math.tan(.265 * Math.PI / 180);
  function sunlight(image, distance) {
    const radius = sunDiameter(distance) / (2 * pitch);
    const out = field(), r = Math.ceil(radius);
    let sum = 0;
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        const w = Math.min(1, Math.max(0, radius + .5 - Math.hypot(i, j)));
        if (!w) continue;
        sum += w;
        for (let y = Math.max(0, -j); y < Math.min(H, H - j); y++) {
          for (let x = Math.max(0, -i); x < Math.min(W, W - i); x++) {
            out[y * W + x] += w * image[(y + j) * W + x + i];
          }
        }
      }
    }
    return out.map(v => v / sum);
  }

  return {W, H, pitch, focus, design, trace, expose, sunlight, sunDiameter};
})();
