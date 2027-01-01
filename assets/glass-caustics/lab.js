(() => {
  const {W, H, design, trace, expose, sunlight, sunDiameter} = GlassOptics;
  const {raster, bench, patch} = GlassView;
  const el = id => document.getElementById('gc-' + id);
  const controls = el('controls');
  const state = {view: 'bench', shape: 'designed', light: 'beam', group: 'out'};
  let bird, plate, frame, replay, request = 0;

  function select(key, value) {
    state[key] = value;
    for (const button of document.querySelectorAll('[data-' + key + ']')) {
      button.setAttribute('aria-pressed', button.dataset[key] === value);
    }
  }

  async function source(url, measured) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    const scale = Math.max(W / image.width, H / image.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, (W - scale * image.width) / 2, (H - scale * image.height) / 2,
      scale * image.width, scale * image.height);
    const pixels = ctx.getImageData(0, 0, W, H).data;
    const linear = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
    const light = new Float64Array(W * H);
    for (let i = 0, j = 0; i < light.length; i++, j += 4) {
      light[i] = measured ? pixels[j] / 255 :
        Math.round(255 * (.2126 * linear(pixels[j]) + .7152 * linear(pixels[j + 1])
          + .0722 * linear(pixels[j + 2]))) / 255;
    }
    const {height, target} = design(light);
    return {target, photo: raster(light, 'photo'), designed: height,
      copy: light.map(v => .1 * v), flat: new Float64Array(W * H)};
  }

  function meanPatch(values, x) {
    let sum = 0;
    for (let row = 86; row <= 94; row++) {
      for (let col = x - 4; col <= x + 4; col++) sum += values[row * W + col];
    }
    return sum / 81;
  }

  function draw() {
    frame = null;
    const distance = +el('distance').value * 10, tilt = +el('tilt').value;
    const sun = state.light === 'sun', height = plate[state.shape];
    const rays = trace(height, distance, tilt);
    const beam = expose(rays), wall = sun ? sunlight(beam, distance) : beam;
    const image = raster(wall);
    const low = Math.min(...height), high = Math.max(...height);
    const spread = high - low;
    const rms = Math.sqrt(wall.reduce((s, v, i) => s + (v - plate.target[i]) ** 2, 0) / wall.length);
    el('degrees').textContent = tilt + '°';
    el('length').textContent = distance / 10 + ' cm';
    el('error').textContent = rms.toFixed(3);
    el('depth').textContent = spread.toFixed(2) + ' mm';
    el('blur').textContent = (sun ? sunDiameter(distance) : 0).toFixed(2) + ' mm';
    el('bird-values').hidden = plate !== bird;
    el('body').textContent = meanPatch(wall, 134).toFixed(2);
    el('sky').textContent = meanPatch(wall, 182).toFixed(2);
    el('scene').hidden = state.view !== 'bench';
    el('pair').hidden = state.view === 'bench';
    if (state.view === 'bench') {
      bench(el('scene'), image, height, rays, tilt, distance, sun);
    } else {
      const photo = state.view === 'photo';
      el('left-label').textContent = photo ? 'Photograph' : 'Height · brighter is thicker';
      const left = photo ? plate.photo : raster(height.map(v => spread ? (v - low) / spread : .5), 'height');
      el('mark-label').hidden = plate !== bird;
      for (const [name, source] of [['left', left], ['right', image]]) {
        const ctx = el(name).getContext('2d');
        ctx.drawImage(source, 0, 0);
        if (plate !== bird || !el('marks').checked || (!photo && name === 'left')) continue;
        for (const x of [134, 182]) {
          ctx.strokeStyle = '#10192f';
          ctx.lineWidth = 3;
          ctx.strokeRect(x - 4.5, 85.5, 10, 10);
          ctx.strokeStyle = '#83f9ff';
          ctx.lineWidth = 1;
          ctx.strokeRect(x - 4.5, 85.5, 10, 10);
        }
      }
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function reset(p) {
    plate = p;
    select('shape', 'designed');
    select('light', 'beam');
    select('view', p === bird ? 'bench' : 'photo');
    el('distance').value = 50;
    el('tilt').value = 0;
    el('marks').checked = false;
    schedule();
  }

  function showPatch() {
    const part = +el('progress').value / 100;
    el('count').textContent = patch(el('patch'), bird.wall, bird.rays, part, state.group === 'in');
  }

  function stop() {
    cancelAnimationFrame(replay);
    replay = null;
    el('play').textContent = 'Replay';
  }

  function bind() {
    for (const key of Object.keys(state)) {
      for (const btn of document.querySelectorAll('[data-' + key + ']')) {
        btn.addEventListener('click', () => {
          select(key, btn.dataset[key]);
          if (key !== 'group') return schedule();
          stop();
          el('progress').value = 100;
          showPatch();
        });
      }
    }
    el('distance').addEventListener('input', schedule);
    el('tilt').addEventListener('input', schedule);
    el('marks').addEventListener('change', schedule);
    el('reset').addEventListener('click', () => {
      request++;
      el('status').textContent = '';
      reset(bird);
    });
    el('open').addEventListener('click', () => el('file').click());
    el('file').addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      e.target.value = '';
      const id = ++request;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        el('status').textContent = 'Choose a JPG, PNG or WebP image.';
        return;
      }
      const url = URL.createObjectURL(file);
      el('status').textContent = 'Calculating the new glass surface…';
      try {
        const custom = await source(url, false);
        if (id !== request) return;
        reset(custom);
        el('status').textContent = 'Using your photo. Reset brings the bird back.';
      } catch {
        if (id === request) el('status').textContent = 'Couldn’t read this photo. Try a different JPG, PNG or WebP.';
      } finally {
        URL.revokeObjectURL(url);
      }
    });
    el('progress').addEventListener('input', () => { stop(); showPatch(); });
    el('play').addEventListener('click', () => {
      if (replay) return stop();
      el('play').textContent = 'Stop';
      const start = performance.now();
      function tick(now) {
        const t = Math.max(0, Math.min(1, (now - start) / 2800));
        el('progress').value = Math.round(t * 100);
        showPatch();
        if (t < 1) replay = requestAnimationFrame(tick);
        else stop();
      }
      replay = requestAnimationFrame(tick);
    });
  }

  async function start() {
    el('loading').hidden = false;
    plate = bird = await source(birdLuminance, true);
    bird.rays = trace(bird.designed, 500, 0);
    bird.wall = raster(expose(bird.rays));
    bind();
    controls.hidden = false;
    draw();
    showPatch();
    el('follow').hidden = false;
    el('loading').hidden = true;
    window.addEventListener('resize', schedule);
  }
  start().catch(() => {
    el('loading').textContent = 'The experiment couldn’t start. Reload the page to try again.';
  });
})();
