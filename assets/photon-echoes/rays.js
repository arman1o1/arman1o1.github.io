// The Kerr renderer's screen convention and Mino time, with G = c = M = 1.
const EchoRays = (() => {
  const inclination = 68 * Math.PI / 180;
  const sinI = Math.sin(inclination), cosI = Math.cos(inclination);
  const radius = 8, observer = 80;

  // Follow a ray backwards to its (order + 1)th equatorial crossing.
  function trace(alpha, beta, spin, order, path, step = .002) {
    const a = spin, a2 = a * a, xi = -alpha * sinI;
    const eta = beta * beta + (alpha * alpha - a2) * cosI * cosI;
    const K = eta + (xi - a) ** 2, C = eta + xi * xi - a2;
    const start = 1 / observer;
    const du = Math.sqrt(1 - C * start ** 2 + 2 * K * start ** 3 - a2 * eta * start ** 4);
    const state = [start, du, cosI, sinI * beta, 0, 0];
    const tmp = [], k1 = [], k2 = [], k3 = [], k4 = [], next = [];
    const horizon = 1 / (1 + Math.sqrt(1 - a2));

    function slope(s, d) {
      const u = s[0], mu = s[2], r = 1 / u;
      const delta = r * r - 2 * r + a2;
      d[0] = s[1];
      d[1] = -C * u + 3 * K * u * u - 2 * a2 * eta * u * u * u;
      d[2] = s[3];
      d[3] = -C * mu - 2 * a2 * mu * mu * mu;
      d[4] = -xi / (1 - mu * mu) - a * (2 * r - a * xi) / delta;
      d[5] = r * r + a2 * mu * mu + 2 * r * (r * r + a2 - a * xi) / delta;
    }

    function advance(h) {
      slope(state, k1);
      for (let j = 0; j < 6; j++) tmp[j] = state[j] + .5 * h * k1[j];
      slope(tmp, k2);
      for (let j = 0; j < 6; j++) tmp[j] = state[j] + .5 * h * k2[j];
      slope(tmp, k3);
      for (let j = 0; j < 6; j++) tmp[j] = state[j] + h * k3[j];
      slope(tmp, k4);
      for (let j = 0; j < 6; j++)
        next[j] = state[j] + h * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]) / 6;
    }

    if (path) path.push(state.slice());
    for (let i = 0; i < 5000; i++) {
      // Resolve the large dt/dτ near the camera.
      let h = Math.min(step, 20 * step * state[0]);
      advance(h);
      if (next[0] >= horizon || next[0] < start) return null;
      if (next[2] * state[2] <= 0 && order-- === 0) {
        // Land on the plane, even when a step straddles it.
        for (let j = 0; j < 3; j++) {
          h -= next[2] / next[3];
          advance(h);
        }
        if (path) path.push(next.slice());
        return {u: next[0], phi: next[4], time: next[5]};
      }
      for (let j = 0; j < 6; j++) state[j] = next[j];
      if (path) path.push(state.slice());
    }
    return null;
  }

  // Two-dimensional shooting. Both the radius and the azimuth must agree.
  function shoot([x, y], spin, phase, order, step) {
    const hit = (a, b) => trace(a, b, spin, order, null, step);
    const h = 1e-6;
    for (let i = 0; i < 12; i++) {
      const c = hit(x, y), p = hit(x + h, y), q = hit(x, y + h);
      const l = hit(x - h, y), b = hit(x, y - h);
      if (!c || !p || !q || !l || !b) break;
      const du = c.u - 1 / radius;
      const dp = Math.atan2(Math.sin(c.phi - phase), Math.cos(c.phi - phase));
      const ux = (p.u - l.u) / (2 * h), uy = (q.u - b.u) / (2 * h);
      const px = (p.phi - l.phi) / (2 * h), py = (q.phi - b.phi) / (2 * h);
      const det = ux * py - uy * px;
      if (Math.max(Math.abs(du), Math.abs(dp)) < 1e-9) {
        const path = [];
        trace(x, y, spin, order, path, step);
        return {x, y, time: c.time, area: 1 / Math.abs(det), path};
      }
      x -= (py * du - uy * dp) / det;
      y -= (ux * dp - px * du) / det;
    }
    throw new Error('Ray missed the source');
  }

  // Starting guesses for Newton's method, continued from zero spin.
  // Rows are the direct image and two higher orders for each orbital phase.
  const guesses = {
    225: {
      0: [[-8.199, 3.071], [5.592, -2.095], [-4.8727, 1.8253]],
      0.5: [[-8.068, 2.841], [6.396, -1.619], [-4.1609, -.6054]],
      0.9: [[-7.975, 2.692], [7.007, -1.223], [-2.3472, -2.9464]]
    },
    45: {
      0: [[6.238, -2.337], [-5.028, 1.883], [4.8943, -1.8334]],
      0.5: [[6.35, -2.323], [-4.464, .581], [6.0751, -.2145]],
      0.9: [[6.462, -2.317], [-3.709, -.112], [6.5981, 1.0776]]
    }
  };

  function solve(spin, degrees, step) {
    const rays = guesses[degrees][spin].map((seed, order) =>
      shoot(seed, spin, degrees * Math.PI / 180, order, step));
    for (const ray of rays) {
      ray.delay = ray.time - rays[0].time;
      ray.weight = ray.area / rays[0].area;
    }
    return rays;
  }
  return {solve, inclination, radius, observer};
})();
