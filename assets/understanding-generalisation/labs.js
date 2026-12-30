// Reuse the two-block forward pass from Part II. Only the inputs go to the model.
(() => {
  'use strict';
  const el = key => document.getElementById('gg-' + key);
  const src = new URL('checkpoints.js', document.currentScript.src);
  const tracker = el('tracker');
  const title = s => s[0].toUpperCase() + s.slice(1);
  const percent = x => (100*x).toFixed(2) + '%';
  const replace = (node, text) => { node.textContent = text; };

  function initialise() {
    const { models, worlds, vocab } = window.keyStudy;
    const { decode, forward } = window.tinyEngine;
    const options = Array.from(el('model').options);
    const weights = Object.fromEntries(options.map(o => [o.value, decode(models[o.value])]));
    const ids = Object.fromEntries(vocab.map((s,i) => [s,i]));
    const world = el('world'), ask = el('ask'), chosen = el('model');
    const patterns = Array.from(el('order').querySelectorAll('input'));
    worlds.forEach(([a,b,x,y,z],i) => {
      world.add(new Option((i+1) + ' · ' + title(a) + ', ' + title(b) + ' · ' + x + ', ' + y + ', ' + z, i));
    });
    const lines = [0,1,2].map(i => {
      const label = document.createElement('label');
      const omit = document.createElement('input');
      omit.type = 'checkbox';
      omit.setAttribute('aria-label', 'Omit the first “the” in statement ' + (i+1));
      const story = document.createElement('span');
      const badge = document.createElement('small');
      label.append(omit,story,badge);
      el('sequence').append(label);
      return {label, omit, story, badge};
    });
    const ns = 'http://www.w3.org/2000/svg';
    function bars(scores) {
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox','0 0 330 142');
      svg.setAttribute('role','img');
      const labels = [...vocab.slice(6,10),'Other'];
      const p = [...scores.slice(6,10),scores.reduce((s,x,i) => i<6 || i>9 ? s+x : s, 0)];
      svg.setAttribute('aria-label', labels.map((word,i) => word + ' ' + percent(p[i])).join(', '));
      function add(tag,attrs,text) {
        const node = document.createElementNS(ns,tag);
        for(const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
        if(text) node.textContent = text;
        svg.append(node);
      }
      labels.forEach((word,i) => {
        const y=28*i+7;
        add('text',{x:0,y:y+12},word);
        add('rect',{x:55,y,width:200,height:14,rx:4,class:'gg-track'});
        add('rect',{x:55,y,width:200*p[i],height:14,rx:4,class:'gg-fill'});
        add('text',{x:329,y:y+12,'text-anchor':'end'},percent(p[i]));
      });
      el('scores').replaceChildren(svg);
    }

    function update() {
      const [a,b,...places] = worlds[Number(world.value)];
      const order = patterns.find(r => r.checked).value;
      const people = {A:a, B:b};
      if (!ask.options.length) for(const role of 'AB') ask.add(new Option(role,role));
      for(const o of ask.options) o.textContent = title(people[o.value]) + ' (' + o.value + ')';
      const who = ask.value, current = {}, words = ['<bos>'];
      const source = order.lastIndexOf(who);
      lines.forEach(({label,omit,story,badge},i) => {
        const place = places[i], actor = order[i];
        current[actor] = place;
        const sentence = [people[actor],'put',...(omit.checked ? [] : ['the']),'key','in','the',place];
        words.push(...sentence,'.');
        replace(story,title(sentence.join(' ')) + '.');
        label.classList.toggle('gg-focus', i===source);
        replace(badge,i===source ? 'Answer' : '');
      });
      words.push('where','is',people[who],"'s",'key','?');
      const tokens = words.map(s => ids[s]);
      el('prompt').replaceChildren(...words.map((s,i) => {
        const item = document.createElement('span');
        item.textContent = i + ' · ' + s;
        return item;
      }));
      const target = current[who];
      el('comparison').replaceChildren();
      for(const o of options) {
        const { probs } = forward(weights[o.value], tokens);
        const top = Math.max(...probs), prediction = vocab[probs.indexOf(top)];
        const row = el('comparison').insertRow();
        for(const text of [o.text,prediction,percent(top),percent(probs[ids[target]])]) row.insertCell().textContent = text;
        if (o.value === chosen.value) {
          row.className = 'gg-focus';
          const hit = prediction === target;
          const verdict = document.createElement('strong');
          verdict.textContent = prediction + ' · ' + percent(top);
          el('outcome').classList.toggle('gg-miss',!hit);
          el('outcome').replaceChildren(verdict, document.createElement('br'),
            (hit ? 'Correct. ' : 'Incorrect. ') + title(people[who]) + '’s key is in the ' + target + '.');
          bars(probs);
        }
      }
    }
    tracker.addEventListener('change',update);
    el('move').addEventListener('click',() => {
      // The generator emits the two possible final locations consecutively.
      world.selectedIndex ^= 1;
      update();
    });
    el('reset').addEventListener('click',() => {
      world.selectedIndex = chosen.selectedIndex = ask.selectedIndex = 0;
      patterns[0].checked = true;
      for(const {omit} of lines) omit.checked = false;
      update();
    });
    update();
    el('loading').hidden = true;
    el('reset').hidden = el('active').hidden = false;
  }

  function load() {
    const script = document.createElement('script');
    script.src = src;
    el('loading').textContent = 'Loading five small models…';
    const error = () => {
      el('loading').textContent = 'The models couldn’t load. Reload to try again. You can also run the Python files at the end of the article.';
    };
    script.onerror = error;
    script.onload = () => { try { initialise(); } catch(e) { error(); console.error(e); } };
    document.head.append(script);
  }
  if('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        observer.disconnect();
        load();
      }
    }, {rootMargin:'1100px 0px'});
    observer.observe(tracker);
  } else load();
})();

(() => {
  const lab = document.getElementById('gg-risk');
  if (!lab) return;
  const at = id => lab.querySelector('#gg-risk-' + id);
  const slider = at('slider');
  function renderRisk() {
    const n = Number(slider.value);
    slider.setAttribute('aria-valuetext', n + '%');
    at('share').textContent = n + '%';
    at('questions').textContent = (100 - n / 2) + '%';
    at('count').textContent = (200 - n) + ' out of 200';
    at('pairs').textContent = (100 - n) + '%';
    at('total').textContent = (100 - n) + ' out of 100';

    // Separate the first n tiles from the remaining stories along a shared edge.
    const x = 32 * (n % 10);
    const y = 20 * Math.floor(n / 10);
    const edge = 'V' + y + 'H' + x + 'V' + (y + (x ? 20 : 0)) + 'H0Z';
    at('failed').setAttribute('d', 'M0 0H320' + edge);
    at('passed').setAttribute('d', 'M0 200H320' + edge);
  }
  slider.addEventListener('input', renderRisk);
  renderRisk();
  slider.disabled = false;
})();

(() => {
  'use strict';
  const grid = document.getElementById('gg-mask-grid');
  const out = document.getElementById('gg-mask-out');
  const buttons = grid.querySelectorAll('button');
  function show(button) {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === button));
    const { model, mask, both, correct, seen, layouts } = button.dataset;
    const label = document.createElement('strong');
    label.textContent = model + ' · ' + mask + ' · ' + (31 - mask.replace(/0/g,'').length) + ' tokens';
    const breakdown = layouts.split(',').map((n,i) => ['ABA','ABB','AAB'][i] + ' ' + n + '/96');
    out.replaceChildren(label, document.createElement('br'),
      seen === '1' ? 'This wording was available in training.' : 'This wording was held out.',
      document.createElement('br'), correct + ' of 288 questions correct. Both answers right in ' + both +
      ' of 144 stories.', document.createElement('br'), breakdown.join(' · '));
  }
  for (const button of buttons) {
    button.disabled = false;
    button.addEventListener('click', () => show(button));
  }
  show(grid.querySelector('[data-mask="101"][data-model="cover"]'));
})();

(() => {
  "use strict";
  const byId = key => document.getElementById("gg-cal-" + key);
  if (!byId("lab")) return;
  const data = JSON.parse(byId("data").textContent);
  const mask = byId("mask");
  const slider = byId("threshold");
  const pct = x => (100 * x).toFixed(1) + "%";
  const write = (key, value) => { byId(key).textContent = value; };

  function measure(rows, threshold) {
    const bins = Array.from({length: 10}, () => ({n: 0, hit: 0, sum: 0, kept: 0}));
    const words = new Map();
    let kept = 0, right = 0, caught = 0;
    for (const [score, word, hit] of rows) {
      const bin = bins[Math.min(9, Math.floor(score * 10))];
      bin.n++;
      bin.hit += hit;
      bin.sum += score;
      if (score >= threshold) {
        kept++;
        bin.kept++;
        right += hit;
        words.set(word, (words.get(word) || 0) + 1);
      } else {
        caught += 1 - hit;
      }
    }
    const ece = bins.reduce((total, b) => total + Math.abs(b.hit - b.sum), 0) / rows.length;
    return {bins, words, kept, right, caught, ece};
  }

  function draw(bins, threshold) {
    const plot = byId("drawing");
    plot.replaceChildren();
    function add(tag, attrs, value) {
      const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val);
      if (value !== undefined) el.textContent = value;
      plot.append(el);
    }
    const label = (x, y, value, anchor = "middle") =>
      add("text", {x, y, "text-anchor": anchor}, value);
    const line = (x1, y1, x2, y2, name) =>
      add("line", {x1, y1, x2, y2, class: "gg-cal-" + name});
    const x = p => 44 + 290 * p;
    const y = p => 174 - 148 * p;
    label(44, 14, "Accuracy", "start");
    for (let i = 0; i <= 4; i++) {
      const depth = y(i / 4);
      label(38, depth + 4, (25 * i) + "%", "end");
      line(44, depth, 334, depth, "grid");
    }
    for (let i = 0; i <= 10; i++) {
      const pos = x(i / 10);
      line(pos, 26, pos, 174, "grid");
      if (i % 2 === 0) {
        label(pos, 191, (i / 10).toFixed(1));
        label(pos, 308, (i / 10).toFixed(1));
      }
    }
    line(44, 174, 334, 26, "diagonal");
    line(x(threshold), 21, x(threshold), 179, "threshold");
    label(44, 212, "Questions", "start");
    line(44, 291, 334, 291, "grid");
    label(189, 326, "Confidence");
    const scale = 58 / Math.max(...bins.map(b => b.n));
    bins.forEach((bin, i) => {
      const middle = x((i + .5) / 10);
      label(middle, 285 - scale * bin.n, bin.n);
      if (!bin.n) return;
      add("circle", {cx: x(bin.sum / bin.n), cy: y(bin.hit / bin.n), r: 4.8});
      const bar = (n, name) => add("rect", {
        x: middle - 13, y: 291 - scale * n, width: 26, height: scale * n, class: "gg-cal-" + name
      });
      bar(bin.n, "all");
      if (bin.kept) bar(bin.kept, "kept");
    });
  }

  function table(bins) {
    const body = byId("bins");
    body.replaceChildren();
    bins.forEach((b, i) => {
      const row = document.createElement("tr");
      const interval = (i / 10).toFixed(1) + " to " + ((i + 1) / 10).toFixed(1);
      const cells = [interval, b.n ? pct(b.sum / b.n) : "N/A", b.hit + " / " + b.n,
                     b.n ? pct(b.hit / b.n) : "N/A", String(b.kept)];
      cells.forEach((value, j) => {
        const cell = document.createElement(j ? "td" : "th");
        if (!j) cell.scope = "row";
        cell.textContent = value;
        row.append(cell);
      });
      body.append(row);
    });
  }

  function render() {
    const rows = data[mask.value];
    const n = rows.length;
    const threshold = Number(slider.value);
    const {bins, words, kept, right, caught, ece} = measure(rows, threshold);
    const reviews = n - kept;
    const mistakes = kept - right;
    const list = [...words].sort((a, b) => b[1] - a[1])
      .map(([word, count]) => word + " (" + count + ")").join(", ");
    const score = threshold.toFixed(2);
    write("value", score);
    slider.setAttribute("aria-valuetext", score);
    write("coverage", pct(kept / n));
    write("count", kept + " of " + n + " accepted");
    write("accuracy", kept ? pct(right / kept) : "No answers");
    write("correct", kept ? right + " right, " + mistakes + " wrong" : "Accuracy is undefined");
    write("words", kept ? "Accepted words by count · " + list : "No answers meet the threshold.");
    write("review", "Sent for review · " + reviews + " of " + n + " questions, containing " +
      caught + " of " + (caught + mistakes) + " mistakes.");
    write("ece", "Expected calibration error across all " + n + " questions · " +
      (100 * ece).toFixed(1) + " percentage points.");
    write("desc", "Mask " + mask.value + " with threshold " + score + ". " + kept +
      " answers accepted, " + right + " correct. The table below gives the coordinates and counts.");
    draw(bins, threshold);
    table(bins);
  }
  mask.addEventListener("change", render);
  slider.addEventListener("input", render);
  byId("reset").addEventListener("click", () => {
    mask.value = "000";
    slider.value = "0.90";
    render();
  });
  render();
  byId("loading").hidden = true;
  byId("active").hidden = false;
  byId("reset").hidden = false;
})();
