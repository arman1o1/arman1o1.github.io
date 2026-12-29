// These examples are independent of KaTeX, Prism and any network connection.
(() => {
  const byId = id => document.getElementById(id);
  const number = id => Number(byId('llm-' + id).value);
  const selection = name => Number(document.querySelector('input[name="llm-' + name + '"]:checked').value);
  const labels = ['box', 'bag', 'jar', 'tin'];
  const sum = a => a.reduce((s, x) => s + x, 0);
  const normalise = a => a.map(x => x / sum(a));
  const softmax = a => normalise(a.map(x => Math.exp(x - Math.max(...a))));
  const vector = a => '[' + a.map(x => x.toFixed(4)).join(', ') + ']';

  function example(id, render) {
    const panel = byId('lab-' + id);
    const refresh = () => {
      for (const slider of panel.querySelectorAll('[type=range]')) {
        panel.querySelector('output[for="' + slider.id + '"]').value = slider.value;
      }
      panel.querySelector('.llm-result').textContent = render(panel);
    };
    panel.addEventListener('input', refresh);
    refresh();
    panel.hidden = false;
    return refresh;
  }

  function bars(panel, probabilities) {
    panel.querySelectorAll('.llm-bars div').forEach((row, i) => {
      const pct = probabilities[i] * 100;
      row.querySelector('rect').setAttribute('width', pct);
      row.lastElementChild.textContent = pct > 0 && pct < 0.01 ? '<0.01%' : pct.toFixed(2) + '%';
    });
  }

  const tokens = "<bos> maya put the key in the box . leo put the key in the bag . where is maya 's key ? box . <eos>".split(' ');
  const pieces = tokens.map(token => {
    const span = document.createElement('span');
    span.textContent = token;
    return span;
  });
  byId('lab-shift').querySelector('.llm-tokens').append(...pieces);
  example('shift', () => {
    const pos = number('position');
    pieces.forEach((el, i) => {
      el.className = i === pos ? 'llm-active' : i === pos + 1 ? 'llm-next' : i > pos ? 'llm-future' : '';
    });
    return `Visible through “${tokens[pos]}” at ${pos}. Predict “${tokens[pos + 1]}” at ${pos + 1}. The outlined target and everything after it are hidden from this row.`;
  });

  const scores = [[1, 0, 2], [0, 1, 1], [1, 1, 3]];
  example('attention', panel => {
    const query = selection('query') - 1;
    const mask = byId('llm-mask').checked;
    const weights = scores.map((row, i) =>
      softmax(row.map((x, j) => mask && j > i ? -Infinity : x / Math.SQRT2)));
    panel.querySelectorAll('svg g').forEach((cell, n) => {
      const i = Math.floor(n / 3), j = n % 3;
      const rect = cell.querySelector('rect');
      rect.setAttribute('fill-opacity', weights[i][j] * 0.4);
      cell.classList.toggle('llm-selected', i === query);
      cell.querySelector('text').textContent = mask && j > i ? '×' : weights[i][j].toFixed(3);
    });
    const [a, b, c] = weights[query];
    return `Row ${query + 1} has weights ${vector(weights[query])}. The resulting vector is ${vector([2 * (a + c), 2 * (b + c)])}.`;
  });

  const logits = [10, 6, 3, 1].map(Math.log);
  example('loss', panel => {
    const p = softmax(logits.map((z, i) => i ? z : z + number('delta')));
    bars(panel, p);
    return `Loss = ${(-Math.log(p[0])).toFixed(4)} nats. Slope for the box logit = ${(p[0] - 1).toFixed(4)}.`;
  });

  const predictions = JSON.parse(byId('llm-predictions').textContent);
  example('results', panel => {
    const [a, x, b, y, runs] = predictions[number('story')];
    const who = selection('who');
    const answer = who ? y : x;
    const entry = runs[selection('run')][who];
    const p = entry.slice(0, 4);
    panel.querySelector('.llm-prompt').textContent =
      `${a} put the key in the ${x} . ${b} put the key in the ${y} . where is ${who ? b : a} 's key ?`;
    bars(panel, [...p, Math.max(0, 1 - sum(p))]);
    return `Predicted “${entry[4]}”. Correct answer “${answer}”. “Other” combines the remaining 15 tokens.`;
  });

  const refreshSampler = example('sampler', panel => {
    // The four logits are already sorted in descending order.
    const p = softmax(logits.map(z => z / number('temp')));
    const topK = normalise(p.map((x, i) => i < number('k') ? x : 0));
    let cumulative = 0;
    const filtered = normalise(topK.map(x => {
      const keep = cumulative + 1e-12 < number('p');
      cumulative += x;
      return keep ? x : 0;
    }));
    bars(panel, filtered);
    let start = 0;
    for (let i = 0; i < filtered.length; i++) {
      const end = start + filtered[i];
      if (number('draw') + 1e-12 < end) {
        return `Draw ${number('draw').toFixed(2)} selects “${labels[i]}” in [${start.toFixed(4)}, ${end.toFixed(4)}). Bounds shown rounded.`;
      }
      start = end;
    }
  });
  byId('llm-reset').addEventListener('click', () => {
    byId('lab-sampler').querySelectorAll('input').forEach(el => { el.value = el.defaultValue; });
    refreshSampler();
  });
})();