(() => {
  'use strict';

  const byId = id => document.getElementById('wa-' + id);
  const height = (n, x, t) => Math.sin(n * Math.PI * x) * Math.cos(n * Math.PI * t);
  const format = (v, d = 6) => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d).replace('-', '−');
  const series = (n, f) => Array.from({ length: n }, (_, i) => f(i));

  function drag(surface, move) {
    function update(e) {
      const rect = surface.getBoundingClientRect();
      move((e.clientX - rect.left) / rect.width, (rect.bottom - e.clientY) / rect.height);
    }
    surface.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary) return;
      surface.setPointerCapture(e.pointerId);
      update(e);
    });
    surface.addEventListener('pointermove', e => {
      if (surface.hasPointerCapture(e.pointerId)) update(e);
    });
  }

  // Draw at the size of the plot so the type and samples stay legible on a phone.
  const left = 26;
  function axes(svg, labels) {
    const w = svg.clientWidth, h = svg.clientHeight;
    const width = w - left - 21, mid = (h - 23) / 2, unit = mid - 13;
    const X = f => left + f * width, Y = v => mid - unit * v;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const horizontal = [-1, 0, 1].map(v => `
      <line class="${v ? '' : 'wa-zero'}" x1="${left}" y1="${Y(v)}" x2="${X(1)}" y2="${Y(v)}"/>
      <text x="8" y="${Y(v) + 4}">${format(v, 0)}</text>`);
    const vertical = labels.map((label, i) => {
      const x = X(i / (labels.length - 1));
      return `<line x1="${x}" y1="7" x2="${x}" y2="${h-30}"/>
        <text x="${x}" y="${h-5}">${label}</text>`;
    });
    svg.innerHTML = horizontal.join('') + vertical.join('');
    return { X, Y, width, mid, unit };
  }

  function fraction(svg, x) {
    return Math.min(1, Math.max(0, (x * svg.clientWidth - left) / (svg.clientWidth - left - 21)));
  }

  const uniform = series(101, i => i / 100);
  const fullTicks = ['0', '0.25', '0.5', '0.75', '1'];
  const posLabel = x => format(x, 2);
  function stringPlot(svg, positions, centre = null) {
    const zoom = centre !== null;
    const start = zoom ? (centre - 2) / 100 : 0;
    const span = zoom ? .04 : 1;
    const labels = zoom ? series(5, i => posLabel(start + span * i / 4)) : fullTicks;
    const {X, Y, width, mid, unit} = axes(svg, labels);
    const points = zoom ? positions.filter(x => x >= start && x <= (centre + 2) / 100) : positions;
    const n = zoom ? 400 : 100;
    function path(mode, cls) {
      const coords = series(n + 1, i => {
        const x = start + span * i / n;
        return X(i/n).toFixed(2) + ',' + (-unit * height(mode, x, 0)).toFixed(3);
      });
      return `<polyline class="${cls}" points="${coords.join(' ')}" vector-effect="non-scaling-stroke"/>`;
    }

    const strip = zoom ? '' : `<g class="wa-window">
      <rect x="${-width*.02}" y="3" width="${width*.04}" height="${mid*2-6}" rx="3"/>
      <path d="M-5 ${mid*2-3}h10l-5 5Z"/>
    </g>`;
    const dots = points.map(x => {
      const focus = zoom || x === .505;
      return `<circle class="wa-fast${focus ? ' wa-mark' : ''}" cx="${X((x - start)/span)}" r="${focus ? 4.6 : Math.min(2.15, Math.max(1.08, width/215))}"/>`;
    });
    svg.insertAdjacentHTML('beforeend', strip + path(1, 'wa-slow') +
      (zoom ? path(201, 'wa-fast') : '') + dots.join(''));
    const curves = svg.querySelectorAll('polyline');
    const markers = svg.querySelectorAll('circle');
    const band = svg.querySelector('.wa-window');
    const peaks = points.map(x => height(201, x, 0));
    // Browsers drop a stroke under a singular transform. Keep less than
    // 0.001 px of height at a zero crossing, only for the SVG transform.
    const scale = v => `translate(0 ${mid}) scale(1 ${Math.abs(v) < 1e-5 ? 1e-5 : v})`;
    return (t, focus = 50) => {
      const slow = Math.cos(Math.PI * t), fast = Math.cos(201 * Math.PI * t);
      curves[0].setAttribute('transform', scale(slow));
      if (zoom) curves[1].setAttribute('transform', scale(fast));
      else band.setAttribute('transform', `translate(${X(focus/100)} 0)`);
      markers.forEach((el, i) => el.setAttribute('cy', Y(fast * peaks[i])));
    };
  }

  // The clock and both spatial plots share one instant. The time trace shows
  // a whole gap, including the parts neither frame captured.
  function timePlot(svg, frame) {
    const { X, Y } = axes(svg, [format(frame/100, 2), format((frame+.5)/100, 3), format((frame+1)/100, 2)]);
    const path = n => series(121, i => {
      const t = (frame + i / 120) / 100;
      return X(i/120).toFixed(2) + ',' + Y(height(n, .5, t)).toFixed(2);
    });
    const a = path(1), b = path(201);
    svg.insertAdjacentHTML('beforeend', `
      <polygon class="wa-between" points="${a.join(' ')} ${b.slice().reverse().join(' ')}"/>
      <polyline class="wa-slow" points="${a.join(' ')}"/>
      <polyline class="wa-fast" points="${b.join(' ')}"/>
      <circle class="wa-fast wa-mark" cx="${X(0)}" cy="${Y(height(201,.5,frame/100))}" r="4.6"/>
      <circle class="wa-fast wa-mark" cx="${X(1)}" cy="${Y(height(201,.5,(frame+1)/100))}" r="4.6"/>
      <g class="wa-cursor">
        <line y1="${Y(1)-7}" y2="${Y(-1)+7}"/>
        <circle class="wa-slow" r="6.4"/>
        <circle class="wa-fast" r="3.8"/>
      </g>`);
    const cursor = svg.querySelector('.wa-cursor');
    const dots = cursor.querySelectorAll('circle');
    return (progress, a, b) => {
      cursor.setAttribute('transform', `translate(${X(progress)} 0)`);
      dots[0].setAttribute('cy', Y(a));
      dots[1].setAttribute('cy', Y(b));
    };
  }

  function movie() {
    const figure = byId('movie');
    const overview = byId('samples'), zoom = byId('close'), trace = byId('trace');
    const timeline = byId('time'), play = byId('play'), lens = byId('window');
    let slow = false, animation = 0, frame = 0, lastFrame;
    let draw, detail, cursor;

    function magnify() {
      const i = lens.valueAsNumber;
      detail = stringPlot(zoom, uniform, i);
      const span = posLabel((i-2)/100) + ' to ' + posLabel((i+2)/100);
      byId('span').textContent = span;
      lens.setAttribute('aria-valuetext', span);
    }

    function show() {
      const value = timeline.valueAsNumber;
      if (!slow) frame = Math.min(value, 599);
      const progress = slow ? value / 100 : value - frame;
      const t = slow ? (100 * frame + value) / 10000 : value / 100;
      const a = height(1, .5, t), b = height(201, .5, t);
      if (lastFrame !== frame) {
        cursor = timePlot(trace, frame);
        lastFrame = frame;
      }
      cursor(progress, a, b);
      draw(t, lens.valueAsNumber);
      detail(t);
      byId('frame').textContent = slow && progress > 0 && progress < 1 ?
        `Frames ${frame + 1} – ${frame + 2}` : `Frame ${frame + progress + 1} of 601`;
      byId('clock').textContent = format(t, slow ? 4 : 2);
      timeline.setAttribute('aria-valuetext', 'Time ' + byId('clock').textContent);
      byId('centre1').textContent = format(a);
      byId('centre201').textContent = format(b);
      byId('diff').textContent = format(Math.abs(a - b));
    }

    function pause() {
      cancelAnimationFrame(animation);
      animation = 0;
      play.textContent = 'Play';
    }

    function selectView(between, value) {
      pause();
      slow = between;
      timeline.max = slow ? 100 : 600;
      timeline.value = value;
      byId('frames').setAttribute('aria-pressed', !slow);
      byId('gap').setAttribute('aria-pressed', slow);
      byId('interval').textContent = slow ?
        `t (${format(frame/100, 2)} – ${format((frame+1)/100, 2)})` : 'Time (0 to 6)';
      show();
    }

    play.addEventListener('click', () => {
      if (animation) return pause();
      if (timeline.valueAsNumber === Number(timeline.max)) timeline.value = 0;
      const start = performance.now(), first = timeline.valueAsNumber;
      play.textContent = 'Pause';
      function tick(now) {
        const next = first + Math.floor(Math.max(0, now - start) / (slow ? 40 : 25));
        if (next !== timeline.valueAsNumber || next === first) {
          timeline.value = next;
          show();
        }
        if (next >= Number(timeline.max)) pause();
        else animation = requestAnimationFrame(tick);
      }
      animation = requestAnimationFrame(tick);
    });

    lens.addEventListener('input', () => { magnify(); show(); });
    drag(overview, x => {
      lens.value = Math.round(100 * fraction(overview, x));
      magnify();
      show();
    });
    drag(trace, x => selectView(true, Math.round(100 * fraction(trace, x))));
    timeline.addEventListener('input', () => { pause(); show(); });
    byId('frames').addEventListener('click', () =>
      selectView(false, slow ? frame + Math.round(timeline.valueAsNumber / 100) : 0));
    byId('gap').addEventListener('click', () => selectView(true, 0));
    byId('half').addEventListener('click', () => { frame = 0; selectView(true, 50); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) pause();
    }).observe(figure);
    function resize() {
      draw = stringPlot(overview, uniform);
      magnify();
      lastFrame = null;
      show();
    }
    figure.hidden = false;
    resize();
    selectView(false, 0);
    const observer = new ResizeObserver(resize);
    observer.observe(overview);
    observer.observe(zoom);
  }

  function paintCell(canvas) {
    const ctx = canvas.getContext('2d');
    const {width, height: h} = canvas;
    const image = ctx.createImageData(width, h);
    const colors = [[11, 21, 46], [41, 67, 124], [119, 85, 152], [223, 100, 96], [255, 173, 83], [255, 239, 157]];
    byId('scale').style.background = 'linear-gradient(to right,' + colors.map(c => 'rgb(' + c.join(',') + ')').join(',') + ')';
    for (let row = 0; row < h; row++) {
      const t = .01 * (1 - row / (h - 1));
      for (let col = 0; col < width; col++) {
        const x = .5 + .01 * col / (width - 1);
        const diff = Math.abs(height(1, x, t) - height(201, x, t));
        const v = diff / 2 * (colors.length - 1);
        const i = Math.min(colors.length - 2, Math.floor(v));
        const pixel = (row * width + col) * 4;
        for (let k = 0; k < 3; k++) {
          image.data[pixel + k] = colors[i][k] + (v - i) * (colors[i + 1][k] - colors[i][k]);
        }
        image.data[pixel + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  // Integer time offsets in 0.0001 units keep the endpoints exact.
  function score(positions, dt = 0) {
    const nt = dt ? 600 : 601;
    const a = positions.map(x => Math.sin(Math.PI * x));
    const b = positions.map(x => Math.sin(201 * Math.PI * x));
    let total = 0;
    for (let j = 0; j < nt; j++) {
      const t = (100 * j + dt) / 10000;
      const c = Math.cos(Math.PI * t), d = Math.cos(201 * Math.PI * t);
      for (let i = 0; i < positions.length; i++) total += (a[i] * c - b[i] * d) ** 2;
    }
    const count = positions.length * nt;
    return { count, rmse: Math.sqrt(total / count) };
  }

  function probe() {
    const cell = byId('cell'), marker = byId('marker');
    const xSlider = byId('x'), tSlider = byId('t');
    const buttons = byId('probe').querySelectorAll('[data-offset]');
    const bars = byId('probe').querySelectorAll('.wa-meter i');
    paintCell(cell);

    function update() {
      const dx = xSlider.valueAsNumber, dt = tSlider.valueAsNumber;
      const x = .5 + dx / 10000, t = dt / 10000;
      marker.style.left = dx + '%';
      marker.style.bottom = dt + '%';
      byId('xval').textContent = format(x, 4);
      byId('tval').textContent = format(t, 4);
      xSlider.setAttribute('aria-valuetext', format(x, 4));
      tSlider.setAttribute('aria-valuetext', format(t, 4));
      const a = height(1, x, t), b = height(201, x, t);
      byId('u1').textContent = format(a);
      byId('u201').textContent = format(b);
      byId('local').textContent = format(Math.abs(a - b), 5);
      byId('scale').firstElementChild.style.left = (50 * Math.abs(a - b)) + '%';
      [a, b].forEach((v, i) => {
        const bar = bars[i].style;
        bar.left = 50 + 50 * Math.min(0, v) + '%';
        bar.width = 50 * Math.abs(v) + '%';
      });
      const positions = series(dx ? 100 : 101, i => (100 * i + dx) / 10000);
      const {count, rmse} = score(positions, dt);
      byId('count').textContent = count.toLocaleString('en-US');
      byId('rmse').textContent = format(rmse, 5);
      buttons.forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.offset === dx + ',' + dt));
    }

    buttons.forEach(btn => btn.addEventListener('click', () => {
      [xSlider.value, tSlider.value] = btn.dataset.offset.split(',');
      update();
    }));
    xSlider.addEventListener('input', update);
    tSlider.addEventListener('input', update);

    drag(cell, (x, t) => {
      xSlider.value = Math.round(100 * x);
      tSlider.value = Math.round(100 * t);
      update();
    });
    update();
    byId('probe').hidden = false;
  }

  function slope() {
    const figure = byId('slope'), svg = byId('end'), distance = byId('distance');
    const presets = figure.querySelectorAll('[data-h]');
    let X, Y, line, dot, guide;

    function show() {
      const h = distance.valueAsNumber / 10000;
      const slopeAt = n => h === 0 ? n * Math.PI : height(n, h, 0) / h;
      const m = slopeAt(201);
      // Extend the secant to the edge of the plot. At h=0 use its limit.
      const end = Math.min(.01, 1 / Math.abs(m));
      line.setAttribute('x2', X(end * 100));
      line.setAttribute('y2', Y(end * m));
      guide.setAttribute('transform', `translate(${X(100*h)} 0)`);
      dot.setAttribute('cy', Y(height(201, h, 0)));
      byId('h').textContent = format(h, 4);
      figure.querySelector('.wa-heading b').textContent = h ? 'Slope from two dots' : 'Slope at the left end';
      byId('slope1').textContent = format(slopeAt(1), 4);
      byId('slope201').textContent = format(m, 4);
      distance.setAttribute('aria-valuetext', h ? format(h, 4) : 'Zero, tangent at the end');
      presets.forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.h === distance.value));
    }

    function draw() {
      const ticks = svg.clientWidth > 380 ? ['0', '0.0025', '0.005', '0.0075', '0.01'] : ['0', '0.005', '0.01'];
      ({X, Y} = axes(svg, ticks));
      const curve = n => series(201, i =>
        X(i/200).toFixed(2) + ',' + Y(height(n, i/20000, 0)).toFixed(2)).join(' ');
      svg.insertAdjacentHTML('beforeend', `
        <polyline class="wa-slow" points="${curve(1)}"/>
        <polyline class="wa-fast" points="${curve(201)}"/>
        <line class="wa-secant" x1="${X(0)}" y1="${Y(0)}"/>
        <circle class="wa-fast wa-mark" cx="${X(0)}" cy="${Y(0)}" r="4"/>
        <g class="wa-cursor">
          <line y1="${Y(1)}" y2="${Y(-1)}"/>
          <circle class="wa-fast wa-mark" r="6"/>
        </g>`);
      line = svg.querySelector('.wa-secant');
      guide = svg.querySelector('.wa-cursor');
      dot = guide.querySelector('circle');
      show();
    }
    distance.addEventListener('input', show);
    presets.forEach(btn => btn.addEventListener('click', () => {
      distance.value = btn.dataset.h;
      show();
    }));
    drag(svg, x => {
      distance.value = Math.round(100 * fraction(svg, x));
      show();
    });
    figure.hidden = false;
    draw();
    new ResizeObserver(draw).observe(svg);
  }

  function respace() {
    const figure = byId('spacing');
    const buttons = figure.querySelectorAll('[data-grid]');
    const grids = {
      original: uniform,
      extra: [...uniform, .505],
      uniform: series(102, i => i / 101)
    };
    const changes = {
      original: 'All 101 dots agree.',
      extra: 'Only the new dot is off the curve.',
      uniform: 'All 100 interior dots have flipped.'
    };
    let key = 'original';
    function redraw() {
      const positions = grids[key];
      stringPlot(byId('points'), positions)(0);
      stringPlot(byId('ticks'), positions, 50)(0);
    }
    function compare(choice) {
      key = choice;
      redraw();
      byId('num').textContent = grids[key].length + ' dots';
      byId('change').textContent = changes[key];
      byId('score').textContent = format(score(grids[key]).rmse, 5);
      buttons.forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.grid === key));
    }
    buttons.forEach(btn => btn.addEventListener('click', () => compare(btn.dataset.grid)));
    figure.hidden = false;
    compare(key);
    new ResizeObserver(redraw).observe(byId('points'));
  }

  movie();
  probe();
  slope();
  respace();
})();
