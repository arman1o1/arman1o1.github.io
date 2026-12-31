(() => {
  'use strict';
  const $ = id => document.getElementById('wx-' + id);
  const {original, curves, runs} = waveModels;
  const pi = Math.PI;
  const series = (n, fn) => Array.from({length: n}, (_, i) => fn(i));
  const fmt = (n, digits = 3) => (Math.abs(n) < .5 * 10 ** -digits ? 0 : n).toFixed(digits).replace('-', '−');
  const exact = (x, t, push) => Math.sin(pi * x) * (Math.cos(pi * t) + (push ? Math.sin(pi * t) : 0));

  // Identical row ordering and time features to experiment.py.
  function layer(p, index, input) {
    const bias = p['net.' + index + '.bias'];
    return p['net.' + index + '.weight'].map((row, j) => {
      let z = bias[j];
      for (let k = 0; k < row.length; k++) z += row[k] * input[k];
      return index === 4 ? z : Math.tanh(z);
    });
  }
  const finish = (p, first) => layer(p, 4, layer(p, 2, first))[0];
  function network(p, setup) {
    const fixed = setup !== 'raw' && setup !== 'pair';
    return (x, t) => {
      let input = [x, t];
      if (setup === 'cos' || setup === 'push_cos') input = [x, Math.cos(pi * t)];
      if (['pair', 'both', 'slow', 'push_pair'].includes(setup)) {
        const angle = 2 * pi * t / (setup === 'slow' ? 2.1 : 2);
        input = [x, Math.cos(angle), Math.sin(angle)];
      }
      const u = finish(p, layer(p, 0, input));
      return fixed ? 4 * x * (1 - x) * u : u;
    };
  }

  // All charts use the same plot rectangle. Keep the axes outside the data.
  function plot(svg, xTicks, yTicks, yRange, log = false, training = false) {
    const left = log ? 52 : 36, right = 364, top = 14, bottom = 165;
    const x0 = xTicks[0], x1 = xTicks.at(-1);
    const X = x => left + (right - left) * (x - x0) / (x1 - x0);
    const Y = y => bottom - (bottom - top) * ((log ? Math.log10(y) : y) - yRange[0]) / (yRange[1] - yRange[0]);
    let html = '';
    if (training && x0 === 0) html += `<rect class="wx-train" x="${left}" y="${top}" width="${X(1)-left}" height="${bottom-top}"/>`;
    for (const x of xTicks) {
      html += `<line class="wx-grid" x1="${X(x)}" x2="${X(x)}" y1="${top}" y2="${bottom}"/>
               <text x="${X(x)}" y="187">${x}</text>`;
    }
    for (const y of yTicks) {
      html += `<line class="${y === 0 ? 'wx-zero' : 'wx-grid'}" x1="${left}" x2="${right}" y1="${Y(y)}" y2="${Y(y)}"/>
               <text class="wx-ytick" x="${left-7}" y="${Y(y)+5}">${String(y).replace('-', '−')}</text>`;
    }
    return {
      line(values, cls) {
        const d = values.map((v,i) => (i ? 'L' : 'M') +
          (left + i * (right-left) / (values.length-1)).toFixed(2) + ' ' + Y(v).toFixed(2)).join('');
        html += `<path class="wx-${cls}" d="${d}"/>`;
      },
      dot(x, y, cls) {
        html += `<circle class="wx-${cls}" r="4.7" cx="${X(x)}" cy="${Y(y)}"/>`;
      },
      cursor(x) {
        html += `<line class="wx-cursor" x1="${X(x)}" x2="${X(x)}" y1="${top}" y2="${bottom}"/>`;
      },
      draw() { svg.innerHTML = html; }
    };
  }

  function string(id, fn, t, bound, push = false) {
    const u = series(101, i => fn(i / 100, t));
    const truth = series(101, i => exact(i / 100, t, push));
    const chart = plot($(id), [0,.25,.5,.75,1], id === 'wave' ? [-1,0,1,2] : [-bound,0,bound],
                       id === 'wave' ? [-1.2,2.15] : [-bound*1.1,bound*1.1]);
    chart.line(u, 'pred');
    chart.line(truth, 'ref');
    for (const i of [0,50,100]) chart.dot(i / 100, u[i], 'pred');
    chart.draw();
    if (id === 'wave') {
      $('left').textContent = fmt(u[0]);
      $('right').textContent = fmt(u[100]);
    }
    $(id + '-mid').textContent = fmt(u[50]);
    $(id + '-exact').textContent = fmt(truth[50]);
    $(id + '-rmse').textContent = fmt(Math.sqrt(u.reduce((s, v, i) => s + (v - truth[i])**2, 0) / 101), 5);
    $(id).setAttribute('aria-label', `At time ${t}, predicted heights at left, centre and right are ${fmt(u[0])}, ${fmt(u[50])} and ${fmt(u[100])}. The exact centre is ${fmt(truth[50])}.`);
  }

  const base = network(original, 'raw');
  function originalSlice(t) {
    string('wave', base, t, 2);
    const i = Math.round(t * 100);
    const graph = plot($('errors'), [0,1,2,3,4,5,6], [.01,.1,1,10], [-3,1], true, true);
    graph.line(curves.rmse, 'pred');
    graph.line(curves.rms, 'res');
    graph.cursor(t);
    graph.dot(t, curves.rmse[i], 'pred');
    graph.dot(t, curves.rms[i], 'res');
    graph.draw();
    $('residual').textContent = fmt(curves.rms[i], 5);
  }

  function neurons(t) {
    const i = Number($('unit').value) - 1;
    const first = layer(original, 0, [.5, t]);
    const w = original['net.0.weight'];
    const width = Math.max(280, Math.round($('units').getBoundingClientRect().width));
    const step = (width - 34) / 32;
    $('units').setAttribute('viewBox', `0 0 ${width} 188`);
    let bars = '';
    for (const y of [1, 0, -1]) {
      const yy = 82 - 66 * y;
      bars += `<line class="wx-grid" x1="30" x2="${width}" y1="${yy}" y2="${yy}"/>
               <text class="wx-ytick" x="25" y="${yy+5}">${y === -1 ? '−1' : y}</text>`;
    }
    first.forEach((v,j) => {
      const x = 31 + step * j, y = 82 - 66 * Math.max(0, v);
      const end = 82 - 66 * Math.sign(w[j][1]);
      const cls = j === i ? 'wx-chosen' : v > 0 ? 'wx-ref' : 'wx-pred';
      bars += `<rect x="${x}" y="${y}" width="${step-2}" height="${Math.abs(v)*66}" class="${cls}"/>
               <line class="wx-target" x1="${x}" x2="${x+step-2}" y1="${end}" y2="${end}"/>`;
      if ([1,5,9,13,17,21,25,29].includes(j+1)) bars += `<text x="${x+step/2-1}" y="175">${j+1}</text>`;
    });
    $('units').innerHTML = bars;
    $('unit-weight').textContent = fmt(w[i][1], 6);
    $('unit-value').textContent = fmt(first[i], 6);
    $('count').textContent = first.filter(v => Math.abs(v) >= .99).length + ' / 32';
    $('limit-mid').textContent = fmt(finish(original, first), 6);
    $('units').setAttribute('aria-label', `First hidden layer at time ${t}. Neuron ${i+1} has activation ${fmt(first[i],6)}, tending to ${Math.sign(w[i][1])}.`);
  }

  let current = '', predict, centre, bound;
  function comparison(t) {
    const setup = $('setup').value, seed = $('seed').value;
    const push = setup.startsWith('push_');
    if (current !== setup + seed) {
      current = setup + seed;
      predict = network(runs[setup][seed], setup);
      centre = series(4201, i => predict(.5, i / 100));
      // Keep the axes steady as the time changes for this run.
      const peak = Math.max(push ? Math.SQRT2 : 1, ...centre.map(Math.abs));
      bound = peak < 1.1 ? 1 : Math.ceil(peak + .1);
    }
    string('test', predict, t, bound, push);
    const start = Math.max(0, Math.min(Math.floor(t) - 3, 36));
    const chart = plot($('history'), series(7,i => start + i), [-bound,0,bound],
                       [-bound*1.1,bound*1.1], false, true);
    chart.line(centre.slice(start * 100, start * 100 + 601), 'pred');
    chart.line(series(601, i => exact(.5, start + i/100, push)), 'ref');
    chart.cursor(t);
    chart.dot(t, centre[Math.round(t * 100)], 'pred');
    chart.draw();
    $('test-end').textContent = fmt(Math.max(Math.abs(predict(0,t)),Math.abs(predict(1,t))), 5);
  }

  // Only one animation runs at a time. Manual changes stop playback.
  let pause;
  function controls(id, draw, selectors = []) {
    const figure = $(id);
    const range = figure.querySelector('input');
    const output = figure.querySelector('output');
    const play = figure.querySelector('.wx-play');
    const buttons = figure.querySelectorAll('[data-t]');
    function update() {
      const t = range.valueAsNumber;
      output.textContent = 't = ' + t.toFixed(range.step === '1' ? 0 : 2);
      for (const b of buttons) b.setAttribute('aria-pressed', Number(b.dataset.t) === t);
      draw(t);
    }
    function manual() {
      pause?.();
      update();
    }
    range.addEventListener('input', manual);
    for (const b of buttons) b.addEventListener('click', () => {
      range.value = b.dataset.t;
      manual();
    });
    for (const select of selectors) $(select).addEventListener('change', manual);
    if (play) play.addEventListener('click', () => {
      const running = play.textContent === 'Pause';
      pause?.();
      if (running) return;
      const last = Number(range.max);
      const from = range.valueAsNumber === last ? 0 : range.valueAsNumber;
      const start = performance.now();
      play.textContent = 'Pause';
      let frame;
      pause = () => {
        cancelAnimationFrame(frame);
        play.textContent = 'Play';
        pause = null;
      };
      function advance(now) {
        const t = Math.min(last, from + Math.max(0,now - start) / (last === 6 ? 1700 : 650));
        if (range.valueAsNumber !== Math.round(t * 100) / 100) {
          range.value = t.toFixed(2);
          update();
        }
        if (t < last) frame = requestAnimationFrame(advance);
        else pause();
      }
      frame = requestAnimationFrame(advance);
    });
    figure.hidden = false;
    update();
    if (id === 'limit') new ResizeObserver(update).observe(figure);
  }

  for (let i = 1; i <= 32; i++) $('unit').add(new Option(i, i));
  $('unit').value = '5';
  controls('first', originalSlice);
  controls('limit', neurons, ['unit']);
  controls('compare', comparison, ['setup','seed']);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause?.(); });
})();
