// Inference for the two Part I checkpoints. Shapes and names match tiny_gpt.py.
(() => {
  'use strict';
  const width = 48, size = 12;
  const vector = n => new Float64Array(n);

  function decode(encoded) {
    const weights = {};
    for (const [name, text] of Object.entries(encoded)) {
      const bytes = Uint8Array.from(atob(text), c => c.charCodeAt(0));
      const view = new DataView(bytes.buffer);
      weights[name] = Float32Array.from({length: bytes.length / 4}, (_, i) => view.getFloat32(4 * i, true));
    }
    return weights;
  }

  function linear(x, matrix, bias) {
    const out = vector(matrix.length / x.length);
    let k = 0;
    for (let i = 0; i < out.length; i++) {
      let a = bias ? bias[i] : 0;
      for (let j = 0; j < x.length; j++) a += x[j] * matrix[k++];
      out[i] = a;
    }
    return out;
  }

  function norm(x, w, name) {
    let mean = 0, variance = 0;
    for (const a of x) mean += a;
    mean /= x.length;
    for (const a of x) variance += (a - mean) ** 2;
    const scale = 1 / Math.sqrt(variance / x.length + 1e-5);
    const weight = w[name + '.weight'], bias = w[name + '.bias'];
    return x.map((a, i) => (a - mean) * scale * weight[i] + bias[i]);
  }

  function gelu(x) {
    // Evaluate x * Phi(x) with a convergent series for the normal CDF.
    if (Math.abs(x) >= 8) return Math.max(0, x);
    let sum = x, term = x;
    for (let n = 3; n < 241; n += 2) {
      term *= x * x / n;
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 1e-16) break;
    }
    return x * (0.5 + sum * Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI));
  }

  function softmax(scores) {
    const max = Math.max(...scores), exp = scores.map(x => Math.exp(x - max));
    const total = exp.reduce((a, b) => a + b, 0);
    return exp.map(x => x / total);
  }

  function forward(w, tokens, muted = 0, patch = null) {
    const states = [], maps = [], mixes = [];
    let x = tokens.map((id, t) => {
      const row = vector(width);
      for (let j = 0; j < width; j++) row[j] = w['token.weight'][id*width+j] + w['position.weight'][t*width+j];
      return row;
    });
    for (let i = 0; i <= 2; i++) {
      if (patch && patch.state === i) x[patch.row] = patch.donor.states[i][patch.row];
      states.push(x);
      if (i === 2) break;
      const prefix = 'blocks.' + i + '.';
      const layer = (a, key) => linear(a, w[prefix+key+'.weight'], w[prefix+key+'.bias']);
      const qkv = x.map(a => layer(norm(a, w, prefix+'norm1'), 'attn.qkv'));
      const mixed = x.map(() => vector(width));
      const heads = [];
      for (let h = 0; h < 4; h++) {
        const start = h * size, id = 4*i+h;
        const attention = qkv.map((q, t) => {
          const row = vector(tokens.length).fill(-Infinity);
          for (let j = 0; j <= t; j++) {
            let dot = 0;
            for (let c = start; c < start + size; c++) dot += q[c] * qkv[j][width+c];
            row[j] = dot / Math.sqrt(size);
          }
          const weights = softmax(row);
          if (!(muted & (1 << id))) {
            for (let j = 0; j <= t; j++) {
              for (let c = start; c < start + size; c++) mixed[t][c] += weights[j] * qkv[j][2*width+c];
            }
          }
          if (patch && patch.head === id && patch.row === t) {
            mixed[t].set(patch.donor.mixes[i][t].subarray(start, start+size), start);
          }
          return weights;
        });
        heads.push(attention);
      }
      maps.push(heads);
      mixes.push(mixed);
      x = x.map((a, t) => {
        const update = layer(mixed[t], 'attn.out');
        const middle = a.map((v,k) => v + update[k]);
        const hidden = layer(norm(middle, w, prefix+'norm2'), 'mlp.0').map(gelu);
        const output = layer(hidden, 'mlp.2');
        return middle.map((v,k) => v + output[k]);
      });
    }
    const logits = linear(norm(x[x.length-1], w, 'final'), w['token.weight']);
    return {states, maps, mixes, logits, probs: softmax(logits)};
  }

  window.tinyEngine = {decode, forward};
})();
