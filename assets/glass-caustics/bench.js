// Drawing routines for the bench and magnified patch. The wall always uses
// the computed irradiance, including in the perspective illustration.
const GlassView = (() => {
  const { W, H } = GlassOptics;

  function raster(values, kind = 'wall') {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d'), pixels = ctx.createImageData(W, H);
    for (let i = 0; i < values.length; i++) {
      const v = values[i], j = i * 4;
      if (kind === 'wall') {
        // One fixed exposure throughout. Highlights clip on the display only.
        pixels.data[j] = 14 + 220 * v;
        pixels.data[j + 1] = 16 + 186 * v;
        pixels.data[j + 2] = 24 + 123 * v;
      } else if (kind === 'height') {
        pixels.data[j] = 12 + 114 * v;
        pixels.data[j + 1] = 42 + 191 * v;
        pixels.data[j + 2] = 69 + 178 * v;
      } else {
        const grey = 255 * (v < .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055);
        pixels.data.fill(grey, j, j + 3);
      }
      pixels.data[j + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas;
  }

  function stroke(ctx, points, colour, width = 1) {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.stroke();
  }

  function bench(canvas, wall, height, rays, tilt, distance, sun) {
    const ctx = canvas.getContext('2d');
    const widthCSS = canvas.clientWidth || 900;
    const scale = Math.min(devicePixelRatio || 1, 2);
    const resolution = Math.round(widthCSS * scale);
    if (canvas.width !== resolution) {
      canvas.width = resolution;
      canvas.height = Math.round(resolution * .4);
    }
    const small = widthCSS < 580;
    ctx.setTransform(canvas.width / 900, 0, 0, canvas.height / 360, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 900, 360);
    bg.addColorStop(0, '#0f1d2e');
    bg.addColorStop(.5, '#071221');
    bg.addColorStop(1, '#251e22');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 900, 360);
    for (let i = 14; i < 900; i += 18) {
      for (let j = 9; j < 360; j += 18) {
        ctx.fillStyle = '#c4e3ff18';
        ctx.fillRect(i, j, 1.3, 1.3);
      }
    }
    // Orthographic schematic. Compress the path length and exaggerate the relief.
    const angle = (.72 + tilt * .009);
    const reliefScale = Math.min(11, 28 / (Math.max(...height) - Math.min(...height) || 1));
    const size = 196 * Math.sin(angle), rise = 80 * Math.cos(angle);
    const surface = (u, v, offset = 0) => {
      const i = Math.round(v * (H - 1)) * W + Math.round(u * (W - 1));
      return [196 + size * (u - .5) + reliefScale * height[i] + offset,
        161 + (v - .5) * 211 - rise * (u - .5) + .16 * offset];
    };
    const px = 482, py = 45, width = 386, heightPx = width * H / W;
    const gold = ctx.createLinearGradient(0, 0, 660, 0);
    gold.addColorStop(0, '#ffe0a700');
    gold.addColorStop(.23, '#ffdb8b17');
    gold.addColorStop(.76, '#ffca721c');
    gold.addColorStop(1, '#ffca7200');
    ctx.fillStyle = gold;
    ctx.fillRect(0, py, px + 150, heightPx);
    ctx.globalCompositeOperation = 'lighter';
    const rows = small ? 9 : 13, cols = small ? 3 : 6;
    for (let j = 0; j < rows; j++) {
      for (let k = 0; k < cols; k++) {
        const u = (k + .5) / cols, v = (j + .5) / rows;
        const i = Math.round(v * (H - 1)) * W + Math.round(u * (W - 1));
        if (!rays.power[i]) continue;
        const a = surface(u, v);
        const b = [px + (rays.X[i] + .5) / W * width, py + (rays.Y[i] + .5) / H * heightPx];
        const delta = sun ? (((j * 17 + k * 3) % 11) - 5) * 1.9 : 0;
        stroke(ctx, [[0, a[1] + delta], a, b], k === 0 ? '#ffd488ba' : '#fdc57440',
          (k === 0 ? 1.3 : .7) * (small ? 1.8 : 1));
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    // Glass edge, face, then the two families of surface grid lines.
    const rim = [];
    for (let i = 0; i <= 64; i++) rim.push(surface(i / 64, 0));
    for (let i = 1; i <= 48; i++) rim.push(surface(1, i / 48));
    for (let i = 63; i >= 0; i--) rim.push(surface(i / 64, 1));
    for (let i = 47; i >= 0; i--) rim.push(surface(0, i / 48));
    ctx.shadowColor = '#5adfff77';
    ctx.shadowBlur = 20;
    stroke(ctx, rim.map(([x, y]) => [x - 10, y - 1.6]), '#a1f9ff', 1.6);
    ctx.fillStyle = '#30789770';
    ctx.fill();
    ctx.shadowBlur = 0;
    for (let i = 0; i < rim.length; i += 4) {
      const [x, y] = rim[i];
      stroke(ctx, [[x - 10, y - 1.6], [x, y]], '#beffff72', 1);
    }
    const glass = ctx.createLinearGradient(130, 72, 260, 250);
    glass.addColorStop(0, '#b6fbffd9');
    glass.addColorStop(.16, '#38aacd99');
    glass.addColorStop(.48, '#0e42666b');
    glass.addColorStop(.81, '#6ae2f78a');
    glass.addColorStop(1, '#1b687598');
    stroke(ctx, rim, '#c4ffff', 2.1);
    ctx.fillStyle = glass;
    ctx.fill();
    for (let a = 1; a < 20; a += small ? 2 : 1) {
      const across = [], down = [];
      for (let b = 0; b <= 80; b++) {
        across.push(surface(b / 80, a / 20));
        down.push(surface(a / 20, b / 80));
      }
      stroke(ctx, across, '#ccffff66', .8);
      stroke(ctx, down, '#ccffff8c', .85);
    }
    ctx.shadowBlur = 42;
    ctx.shadowColor = '#ffc2685c';
    ctx.fillStyle = '#ffd696';
    ctx.fillRect(px, py, width, heightPx);
    ctx.shadowBlur = 0;
    ctx.drawImage(wall, px, py, width, heightPx);
    ctx.strokeStyle = '#ffeed994';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px, py, width, heightPx);
    ctx.font = '500 ' + Math.max(17, 9900 / widthCSS) + 'px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#99eafa';
    ctx.fillText('Glass', 193, 329);
    ctx.fillStyle = '#ffe2b1';
    ctx.fillText('Wall', px + width / 2, 329);
    ctx.fillStyle = '#f6d293';
    ctx.fillText(distance / 10 + ' cm', 373, 329);
    if (!small) {
      stroke(ctx, [[248, 323], [328, 323]], '#e5c99b88');
      stroke(ctx, [[418, 323], [496, 323]], '#e5c99b88');
    }
  }

  function patch(canvas, wall, rays, fraction, incoming) {
    const ctx = canvas.getContext('2d'), cx = 134, cy = 90;
    const x0 = cx - 31.5, y0 = cy - 19.5; // 64 × 40 cells around the marked square
    ctx.setTransform(16, 0, 0, 16, 0, 0);
    ctx.drawImage(wall, x0, y0, 64, 40, 0, 0, 64, 40);
    ctx.fillStyle = '#0c162ca0';
    ctx.fillRect(0, 0, 64, 40);
    ctx.lineWidth = .17;
    ctx.strokeStyle = '#fff';
    ctx.setLineDash([.52, .35]);
    ctx.strokeRect(27.5, 15.5, 9, 9);
    ctx.setLineDash([]);
    const inside = (x, y) => Math.abs(x - cx) < 4.5 && Math.abs(y - cy) < 4.5;
    let marked = 0, total = 0;
    for (let i = 0; i < W * H; i++) {
      const x = i % W, y = Math.floor(i / W), u = rays.X[i], v = rays.Y[i];
      if (!(incoming ? inside(u, v) : inside(x, y))) continue;
      const ax = x + (u - x) * fraction, ay = y + (v - y) * fraction;
      if (inside(ax, ay)) marked++;
      total++;
      const p = [ax - cx + 32, ay - cy + 20];
      stroke(ctx, [[x - cx + 32, y - cy + 20], p], '#75effa50', .08);
      ctx.beginPath();
      ctx.arc(...p, .31, 0, 2 * Math.PI);
      ctx.fillStyle = '#75f8ff';
      ctx.fill();
      ctx.strokeStyle = '#09253b';
      ctx.lineWidth = .08;
      ctx.stroke();
    }
    return marked + ' of ' + total + ' inside';
  }

  return {raster, bench, patch};
})();
