(() => {
  'use strict';
  const $ = id => document.getElementById('cg-' + id);
  const rate = 256, start = -.42, answer = -.4;
  const T = id => Number($(id).value);
  const fmt = (v, places = 4) => (Math.abs(v) < .5 * 10 ** -places ? 0 : v).toFixed(places).replace('-', '−');
  const small = v => v < 1e-9 ? '< 10⁻⁹' : v < .0001 ? v.toExponential(2) : fmt(v, 5);
  const set = (id, value) => { $(id).textContent = value; };
  const times = Object.keys(chaosResults);
  for (const id of ['time', 'local-time', 'fit-time']) {
    for (const t of times) $(id).add(new Option('T = ' + t, t));
    $(id).value = '10';
  }

  // The two sources follow prescribed paths. Tabulate them once for every launch.
  const bx = new Float64Array(18 * rate + 1), by = bx.slice();
  for (let i = 0; i < bx.length; i++) {
    bx[i] = .72 * Math.cos(.8184 * i / rate);
    by[i] = .72 * Math.sin(.8184 * i / rate);
  }
  function flight(v, time, trace = false) {
    let x = 0, y = 1.2, vx = v, vy = 0, sx = 0, sy = 0, ux = 1, uy = 0;
    const n = rate * time;
    const path = trace ? new Float64Array(2 * (n + 1)) : null;
    if (path) path[1] = y;
    for (let i = 0; i < n; i++) {
      const h = (i === 0 ? .5 : 1) / rate;
      for (let sign = 1; sign >= -1; sign -= 2) {
        const dx = sign * bx[i] - x, dy = sign * by[i] - y;
        const r = dx * dx + dy * dy + .035;
        const k = h / (r * Math.sqrt(r));
        vx += k * dx;
        vy += k * dy;
        if (trace) {
          const z = 3 * (dx * sx + dy * sy) / r;
          ux += k * (dx * z - sx);
          uy += k * (dy * z - sy);
        }
      }
      x += vx / rate;
      y += vy / rate;
      if (path) {
        sx += ux / rate;
        sy += uy / rate;
        path[2*i+2] = x;
        path[2*i+3] = y;
      }
    }
    const goal = chaosResults[time].target;
    const a = x - goal[0], b = y - goal[1];
    return {path, loss: .5 * (a*a + b*b), gradient: a*sx + b*sy, miss: Math.hypot(a,b)};
  }

  const canvas = $('orbit'), ctx = canvas.getContext('2d');
  let trial, reference, extent, frame, instant, horizon;
  const velocity = () => T('v') / 100000;
  function paint() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const radius = Math.min(w,h) / 2 - 19;
    if (radius <= 0) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {
      canvas.width = Math.round(w*dpr);
      canvas.height = Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const k = radius / extent;
    const X = x => w/2 + x*k, Y = y => h/2 - y*k;
    const t = Math.round(instant * rate);
    const target = chaosResults[horizon].target;
    const bg = ctx.createRadialGradient(w/2,h/2,5,w/2,h/2,w*.68);
    bg.addColorStop(0,'#142945');
    bg.addColorStop(1,'#060e20');
    ctx.fillStyle = bg;
    ctx.fillRect(0,0,w,h);
    for (let i = 1; i <= 105; i++) {
      ctx.fillStyle = 'rgba(201,231,255,' + (.12+(i%7)*.05) + ')';
      ctx.fillRect((i*i*.3175%1)*w, (i*.61803%1)*h, 1.3,1.3);
    }
    function disk(x,y,r,colour,glow = 0) {
      ctx.beginPath();
      ctx.arc(X(x),Y(y),r,0,Math.PI*2);
      ctx.shadowColor = colour;
      ctx.shadowBlur = glow*dpr;
      ctx.fillStyle = colour;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#9abfeb32';
    ctx.beginPath();
    ctx.moveTo(w/2,0); ctx.lineTo(w/2,h);
    ctx.moveTo(0,h/2); ctx.lineTo(w,h/2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w/2,h/2,k*.72,0,Math.PI*2);
    ctx.stroke();

    function trail(p, colour, ghost) {
      ctx.beginPath();
      ctx.moveTo(X(p[0]),Y(p[1]));
      for (let i = 1; i <= t; i++) ctx.lineTo(X(p[2*i]),Y(p[2*i+1]));
      ctx.strokeStyle = colour;
      ctx.lineWidth = ghost ? 2 : 2.3;
      ctx.setLineDash(ghost ? [4,5] : []);
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.setLineDash([]);
      disk(p[2*t],p[2*t+1],ghost ? 4 : 5,colour,9);
    }
    if ($('reveal').checked) trail(reference.path,'#56e7e0',true);
    trail(trial.path,'#ffab64',false);
    for (const sign of [1,-1]) {
      disk(sign*bx[t],sign*by[t],7,'#ffc467',20);
      disk(sign*bx[t],sign*by[t],4,'#fffaf0',8);
    }
    disk(0,1.2,3.2,'#e1ecff');
    const a = X(target[0]), b = Y(target[1]);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#56e7e0';
    ctx.beginPath();
    ctx.arc(a,b,9,0,2*Math.PI);
    for (const s of [1,-1]) {
      ctx.moveTo(a+6*s,b); ctx.lineTo(a+13*s,b);
      ctx.moveTo(a,b+6*s); ctx.lineTo(a,b+13*s);
    }
    ctx.stroke();
    set('clock', 't = ' + fmt(t/rate,2));
    $('clock-range').value = t;
    $('clock-range').setAttribute('aria-valuetext',$('clock').textContent);
    canvas.setAttribute('aria-label', 'At time ' + fmt(t/rate,2) + ' the probe is at (' +
      fmt(trial.path[2*t],3) + ', ' + fmt(trial.path[2*t+1],3) + '). The target at T = ' +
      horizon + ' is (' + fmt(target[0],3) + ', ' + fmt(target[1],3) + ').');
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = null;
    set('play', instant === horizon ? 'Replay' : 'Play');
  }
  function launch() {
    horizon = T('time');
    instant = horizon;
    stop();
    $('clock-range').max = horizon * rate;
    const v = velocity();
    trial = flight(v,horizon,true);
    reference = flight(answer,horizon,true);
    extent = 1.65;
    for (const p of [trial.path,reference.path]) {
      for (const value of p) extent = Math.max(extent,Math.abs(value));
    }
    set('speed',fmt(v,5));
    $('v').setAttribute('aria-valuetext',fmt(v,5));
    set('miss',small(trial.miss));
    set('loss',small(trial.loss));
    set('gradient',Math.abs(trial.gradient) < 1e-7 ? '0.000' : fmt(trial.gradient,3));
    set('outcome',trial.miss < .01 ? 'Hit' : 'Miss');
    for (const b of document.querySelectorAll('[data-launch]')) {
      b.setAttribute('aria-pressed', Number(b.dataset.launch) === T('v'));
    }
    paint();
  }
  $('v').addEventListener('input',launch);
  $('time').addEventListener('change',launch);
  $('reveal').addEventListener('change',paint);
  for (const b of document.querySelectorAll('[data-launch]')) {
    b.addEventListener('click', () => { $('v').value = b.dataset.launch; launch(); });
  }
  $('play').addEventListener('click', () => {
    if (frame) return stop();
    const from = instant >= horizon ? 0 : instant;
    const epoch = performance.now();
    set('play','Pause');
    function animate(now) {
      instant = Math.min(horizon, from + Math.max(0,now-epoch)/700);
      paint();
      if (instant >= horizon) stop();
      else frame = requestAnimationFrame(animate);
    }
    frame = requestAnimationFrame(animate);
  });
  $('clock-range').addEventListener('input', () => {
    instant = T('clock-range')/rate;
    stop();
    paint();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  $('launch').hidden = false;
  launch();
  new ResizeObserver(paint).observe(canvas);

  // Recompute the chart geometry on resize so labels stay legible on phones.
  function chart(id, lo, hi, bottom, top) {
    const node = $(id), w = Math.max(230, Math.floor(node.getBoundingClientRect().width));
    const l = w < 400 ? 54 : 68, r = w - (id === 'slope' ? 26 : 14);
    const h = w < 410 ? 220 : 270;
    const X = x => l + (x-lo)/(hi-lo) * (r-l);
    const Y = y => h-34 - (y-bottom)/(top-bottom) * (h-50);
    node.setAttribute('viewBox', `0 0 ${w} ${h}`);
    let svg = `<defs><clipPath id="cg-${id}-clip"><rect x="${l-5}" y="10" width="${r-l+10}" height="${h-38}"/></clipPath></defs>`;
    const line = (x1,y1,x2,y2,cls) => {
      svg += `<line x1="${X(x1)}" y1="${Y(y1)}" x2="${X(x2)}" y2="${Y(y2)}" class="${cls}"/>`;
    };
    return {
      axes(xs,ys,xLabel = String,yLabel = String) {
        for (const x of xs) {
          line(x,bottom,x,top,'cg-grid');
          svg += `<text x="${X(x)}" y="${h-10}">${xLabel(x)}</text>`;
        }
        for (const y of ys) {
          line(lo,y,hi,y,'cg-grid');
          svg += `<text class="cg-right" x="${l-8}" y="${Y(y)+4}">${yLabel(y)}</text>`;
        }
        svg += `<g clip-path="url(#cg-${id}-clip)">`;
      },
      line,
      path(points,cls) {
        const d = points.map(([x,y])=>X(x).toFixed(2)+','+Y(y).toFixed(2)).join(' ');
        svg += `<polyline points="${d}" class="${cls}"/>`;
      },
      dot(x,y,cls,radius=4) {
        svg += `<circle cx="${X(x)}" cy="${Y(y)}" r="${radius}" class="${cls}"/>`;
      },
      show(description) {
        node.innerHTML = svg + '</g>';
        node.setAttribute('aria-label',description);
      }
    };
  }
  const spans = [.02,.01,.001,.0001,.00001,.000001,.0000001];
  function number(v) {
    const a = Math.abs(v);
    if (a < 1e-14) return '0';
    return (a < .001 ? v.toExponential(1) : Number(v.toPrecision(3)).toString()).replaceAll('-', '−');
  }
  let cacheKey, points;
  function slope() {
    const time = T('local-time'), h = spans[T('zoom')], k = time + '/' + h;
    const row = chaosResults[time];
    if (cacheKey !== k) {
      // Sample both sides of the starting velocity, including exactly ±h.
      const base = flight(start,time).loss;
      points = Array.from({length:481}, (_,i) => {
        const delta = (i-240) * h / 200;
        return [delta,flight(start+delta,time).loss - base];
      });
      cacheKey = k;
    }
    const a = points[40][1], b = points[440][1], secant = (b-a)/(2*h);
    const ys = points.map(pair=>pair[1]);
    const min = Math.min(...ys), max = Math.max(...ys);
    const pad = (max-min) * .08;
    const plot = chart('slope',-1.2*h,1.2*h,min-pad,max+pad);
    const ticks = [min,0,max].filter(y => !y || Math.abs(y)>pad*1.7);
    plot.axes([-h,0,h],ticks,number,number);
    plot.line(-h,a,h,b,'cg-secant');
    plot.line(-1.2*h,-1.2*h*row.grad,1.2*h,1.2*h*row.grad,'cg-tangent');
    plot.path(points,'cg-loss');
    plot.dot(-h,a,'cg-side');
    plot.dot(h,b,'cg-side');
    plot.dot(0,0,'cg-anchor',5);
    plot.show(`At T = ${time}, the gradient is ${fmt(row.grad,4)}. The secant slope at offset ${h} is ${fmt(secant,4)}.`);
    set('span','s = ' + h.toFixed(Math.max(2,T('zoom')+1)));
    $('zoom').setAttribute('aria-valuetext',$('span').textContent);
    set('auto',fmt(row.grad,4));
    set('fd',fmt(secant,4));
    set('sign',Math.sign(secant) === Math.sign(row.grad) ? 'Same' : 'Opposite');
    for (const btn of document.querySelectorAll('[data-zoom]')) {
      btn.setAttribute('aria-pressed',Number(btn.dataset.zoom)===T('zoom'));
    }
  }
  $('zoom').addEventListener('input',slope);
  $('local-time').addEventListener('change',slope);
  for (const btn of document.querySelectorAll('[data-zoom]')) {
    btn.addEventListener('click', () => { $('zoom').value = btn.dataset.zoom; slope(); });
  }

  const starts = chaosResults[10].paths;
  starts.forEach((p,i) => $('start').add(new Option(fmt(p[0][0],3) + (i ? '' : ' (example)'),i)));
  function replay() {
    const time = T('fit-time'), step = T('iteration'), selected = T('start');
    const runs = chaosResults[time].paths, series = runs.slice(1);
    const chosen = runs[selected][step];
    const velocities = runs.flatMap(path=>path.map(row=>row[0]));
    const lo = Math.floor((Math.min(...velocities)+1e-10)*50)/50;
    const hi = Math.ceil((Math.max(...velocities)-1e-10)*50)/50;
    const chartFit = chart('paths',0,6,lo-.002,hi+.002);
    chartFit.axes([0,1,2,3,4,5,6],Array.from({length:Math.round((hi-lo)*50)+1},(_,i)=>lo+i/50),
                  String,v=>fmt(v,2));
    chartFit.line(0,answer,6,answer,'cg-tangent');
    chartFit.line(step,lo-.002,step,hi+.002,'cg-cursor');
    let hits = 0;
    for (const path of series) {
      const hit = path[step][2]<.01;
      if (hit) hits++;
      const cls = hit ? 'cg-hit' : 'cg-miss';
      chartFit.path(path.slice(0,step+1).map((row,i)=>[i,row[0]]), cls);
      chartFit.dot(step,path[step][0],cls,2.5);
    }
    const trace = runs[selected].slice(0,step+1).map((row,i)=>[i,row[0]]);
    chartFit.path(trace,'cg-chosen');
    for (const [x,y] of trace) chartFit.dot(x,y,'cg-anchor',4);
    chartFit.show(`After ${step} updates using the position at time ${time}, ${hits} of 40 launches hit the target at time 10.`);
    set('progress',step+' / 6');
    set('hits',hits+' / 40');
    set('fitted',fmt(chosen[0],8));
    set('fit-error',small(chosen[1]));
    set('final-error',small(chosen[2]));
    set('next',step===6?'Restart':'Next step');
  }
  $('next').addEventListener('click', () => {
    $('iteration').value = (T('iteration')+1)%7;
    replay();
  });
  for (const id of ['fit-time','start','iteration']) $(id).addEventListener('input',replay);
  for (const [id,draw] of [['local',slope],['optim',replay]]) {
    $(id).hidden = false;
    draw();
    new ResizeObserver(draw).observe($(id));
  }
})();
