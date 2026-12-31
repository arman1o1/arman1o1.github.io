(() => {
  const get = id => document.getElementById('wa-' + id);
  const slider = get('mix');
  const preset = get('order');
  const align = get('align');
  const ids = Array.from({ length: 32 }, (_, i) => i);
  const swap = (i, j) => ids.map(k => k === i ? j : k === j ? i : k);
  const orders = {
    reverse: ids.slice().reverse(),
    middle: swap(15, 16),
    quiet: swap(8, 26)
  };

  // Grid RMSE for 0% to 50% B, from reproduce.py --curves. Each order is
  // self-inverse, so swapping A and B leaves the predicted function unchanged.
  const errors = {
    reverse: [
      0.0125894637, 0.0323356899, 0.060124084, 0.0885984633, 0.1171692307, 0.1456910479,
      0.1741009228, 0.2023602466, 0.2304397401, 0.2583143317, 0.2859610716, 0.3133581604,
      0.3404844396, 0.3673190952, 0.3938414648, 0.4200308995, 0.4458666566, 0.4713278113,
      0.4963931817, 0.5210412659, 0.5452501896, 0.5689976656, 0.5922609662, 0.6150169094,
      0.63724186, 0.6589117466, 0.6800020949, 0.7004880781, 0.7203445826, 0.7395462897,
      0.7580677716, 0.7758835997, 0.792968464, 0.8092973009, 0.8248454275, 0.8395886797,
      0.8535035514, 0.8665673337, 0.8787582508, 0.8900555904, 0.9004398287, 0.9098927464,
      0.9183975367, 0.9259389026, 0.9325031445, 0.9380782369, 0.9426538946, 0.9462216277,
      0.9487747873, 0.9503085994, 0.95082019
    ],
    middle: [
      0.0125894637, 0.0444814209, 0.0846800081, 0.125343315, 0.1660359612, 0.2066456972,
      0.2471174432, 0.2874121942, 0.3274964504, 0.3673386438, 0.4069076983, 0.4461723804,
      0.4851009813, 0.5236611586, 0.56181986, 0.5995432943, 0.6367969322, 0.6735455277,
      0.7097531549, 0.7453832575, 0.7803987095, 0.8147618846, 0.8484347356, 0.8813788819,
      0.9135557041, 0.9449264463, 0.9754523252, 1.0050946444, 1.0338149151, 1.0615749799,
      1.088337142, 1.1140642956, 1.1387200599, 1.1622689131, 1.1846763266, 1.2059088992,
      1.2259344883, 1.2447223392, 1.2622432105, 1.278469495, 1.2933753344, 1.3069367293,
      1.3191316404, 1.3299400838, 1.3393442164, 1.3473284135, 1.353879337, 1.3589859931,
      1.3626397808, 1.3648345293, 1.3655665254
    ],
    quiet: [
      0.0125894637, 0.0125275887, 0.0124721257, 0.0124228312, 0.0123794546, 0.0123417391,
      0.0123094232, 0.0122822415, 0.012259926, 0.0122422071, 0.0122288148, 0.0122194796,
      0.0122139336, 0.0122119111, 0.0122131499, 0.0122173916, 0.0122243826, 0.0122338746,
      0.0122456252, 0.0122593982, 0.0122749643, 0.0122921013, 0.0123105943, 0.012330236,
      0.012350827, 0.0123721757, 0.0123940986, 0.0124164202, 0.012438973, 0.0124615978,
      0.0124841433, 0.012506466, 0.0125284307, 0.0125499097, 0.0125707832, 0.0125909389,
      0.012610272, 0.0126286853, 0.0126460887, 0.0126623994, 0.0126775415, 0.0126914463,
      0.0127040519, 0.012715303, 0.0127251513, 0.0127335548, 0.0127404783, 0.0127458931,
      0.0127497767, 0.0127521132, 0.0127528931
    ]
  };

  function reorder(p, order) {
    return {
      ...p,
      'net.0.weight': order.map(i => p['net.0.weight'][i]),
      'net.0.bias': order.map(i => p['net.0.bias'][i]),
      'net.2.weight': p['net.2.weight'].map(row => order.map(i => row[i]))
    };
  }

  // Compute the initial string directly from the interpolated checkpoint.
  // At t = 0 only the x column of the first weight matrix contributes.
  function stringAtStart(a, b, alpha) {
    const mix = (u, v) => (1 - alpha) * u + alpha * v;
    const wx = ids.map(i => mix(a['net.0.weight'][i][0], b['net.0.weight'][i][0]));
    const bias = ids.map(i => mix(a['net.0.bias'][i], b['net.0.bias'][i]));
    const w = a['net.2.weight'].map((row, i) =>
      row.map((v, j) => mix(v, b['net.2.weight'][i][j])));
    return idsX.map(x => {
      const h = wx.map((v, i) => Math.tanh(v * x + bias[i]));
      let y = a['net.4.bias'][0];
      for (let i = 0; i < w.length; i++) {
        let z = a['net.2.bias'][i];
        for (let j = 0; j < h.length; j++) z += w[i][j] * h[j];
        y += a['net.4.weight'][0][i] * Math.tanh(z);
      }
      return y;
    });
  }

  const idsX = Array.from({ length: 101 }, (_, i) => i / 100);
  const xPos = i => 54 + i * 3;
  const heightY = y => 98 - 78 * y;
  const line = (ys, scale) => ys.map((y, i) =>
    (i ? 'L' : 'M') + xPos(i) + ' ' + scale(y).toFixed(3)).join(' ');
  const path = (id, d) => get(id).setAttribute('d', d);
  const setText = (id, label) => { get(id).textContent = label; };
  const exact = line(idsX.map(x => Math.sin(Math.PI * x)), heightY);
  path('exact', exact);

  let aligned = false;
  let other, errorAt, errorY;

  function updateOrder() {
    const key = preset.value;
    const order = orders[key];
    other = reorder(waveWeights, order);
    if (aligned) other = reorder(other, order);

    const errorsByMix = errors[key];
    const curve = idsX.map((_, i) => errorsByMix[Math.min(i, 100 - i)]);
    errorAt = i => curve[aligned ? 0 : i];
    const [low, high] = { reverse: [0, 1], middle: [0, 1.5], quiet: [0.012, 0.013] }[key];
    errorY = y => 176 - 156 * (y - low) / (high - low);
    setText('high', high);
    setText('mid', Number(((low + high) / 2).toFixed(4)));
    setText('low', low);
    path('trace', line(curve, errorY));
    const active = line(idsX.map((_, i) => errorAt(i)), errorY);
    path('curve', active);
    path('area', active + 'L354 176H54Z');
    get('lab').classList.toggle('wa-aligned', aligned);
    setText('align', aligned ? 'Undo alignment' : 'Align neurons');
    setText('state', aligned ? 'Aligned with A' : 'Before alignment');
    setText('scale', key === 'quiet' ? 'RMSE · enlarged scale' : 'RMSE');
    updateMix();
  }

  function updateMix() {
    const i = slider.valueAsNumber;
    const heights = stringAtStart(waveWeights, other, i / 100);
    const height = heights[50];
    const error = errorAt(i);
    const ratio = error / errors.reverse[0];
    const mix = (100 - i) + '% A + ' + i + '% B';
    const centre = (height < 0 ? '−' : '+') + Math.abs(height).toFixed(3);
    const factor = ratio.toFixed(ratio < 2 ? 3 : 1) + '×';
    const rmse = error.toFixed(5);
    path('string', line(heights, heightY));
    get('centre').setAttribute('cy', heightY(height));
    get('marker').setAttribute('cx', xPos(i));
    get('marker').setAttribute('cy', errorY(error));
    path('guide', 'M' + xPos(i) + ' 176V' + errorY(error));
    setText('blend', mix);
    slider.setAttribute('aria-valuetext', mix);
    setText('height', centre);
    setText('error', rmse);
    setText('factor', factor + ' original RMSE');
    setText('summary', get('state').textContent + '. Centre height ' + centre +
      '. Grid RMSE ' + rmse + ', ' + factor + ' original RMSE.');
  }

  slider.addEventListener('input', updateMix);
  align.addEventListener('click', () => {
    aligned = !aligned;
    updateOrder();
  });
  preset.addEventListener('change', () => {
    aligned = false;
    updateOrder();
  });
  get('half').addEventListener('click', () => {
    slider.value = 50;
    updateMix();
  });
  get('try-quiet').addEventListener('click', () => {
    preset.value = 'quiet';
    slider.value = 0;
    aligned = false;
    updateOrder();
  });
  updateOrder();
  get('lab').hidden = false;
})();
