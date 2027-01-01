(() => {
  const figure = document.getElementById('echo');
  const field = name => document.getElementById('echo-' + name);
  const view = figure.querySelector('.echo-view');
  const camera = field('camera'), map = field('map'), plot = field('curve');
  const time = field('time'), play = field('play'), fast = field('fast');
  const spin = field('spin'), phase = field('phase'), mass = field('mass');
  const buttons = [...figure.querySelectorAll('[data-ray]')];
  const colours = buttons.map(b => getComputedStyle(b).getPropertyValue('--ray').trim());
  const curve = document.createElement('canvas');
  let renderer, drawPaths, rays, start, end, t = 0, prepared = '';
  let frame = 0, previous, resume = false, paths = false;

  function format(delay) {
    const seconds = Math.abs(delay) * Number(mass.value) * 4.925490947e-6;
    const sign = delay < 0 ? '−' : '';
    if (+mass.value === 10) return sign + (seconds * 1000).toFixed(3) + ' ms';
    const s = Math.round(seconds);
    const pair = n => String(n).padStart(2,'0');
    return sign + pair(Math.floor(s/3600)) + ':' + pair(Math.floor(s/60)%60) + ':' + pair(s%60);
  }

  const arrival = r => fast.checked ? 0 : r.delay;
  const response = (r, at) => r.weight * Math.exp(-.5 * ((at - arrival(r)) / .55) ** 2);
  const compress = value => Math.log1p(10000 * value) / Math.log1p(10000);

  function plotCurve() {
    const w = plot.clientWidth, h = plot.clientHeight;
    const ctx = curve.getContext('2d');
    curve.width = plot.width = w*2;
    curve.height = plot.height = h*2;
    ctx.scale(2,2);
    ctx.strokeStyle = '#ffffff22';
    for (const level of [0, .25, .5, .75, 1]) {
      const y = h-8 - (h-18)*level;
      ctx.beginPath();
      ctx.moveTo(0,y);
      ctx.lineTo(w,y);
      ctx.stroke();
    }
    const y = v => h-8 - (h-18)*compress(v);
    const x = at => w*(at-start)/(end-start);
    // The ordinate is the sum of the images, compressed only after addition.
    const line = new Path2D();
    for (let i=0; i<=2*w; i++) {
      const at = start + (end-start)*i/(2*w);
      const sum = rays.reduce((total,r) => total + response(r,at),0);
      line.lineTo(i/2,y(sum));
    }
    const gradient = ctx.createLinearGradient(0,0,w,0);
    for (const [i, r] of rays.entries()) {
      if (fast.checked && i) continue;
      const mid = x(arrival(r))/w;
      const width = 2.5/(end-start);
      const colour = fast.checked ? '#ffd897' : colours[i];
      gradient.addColorStop(Math.max(0,mid-width),colour);
      gradient.addColorStop(Math.min(1,mid+width),colour);
    }
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1.8;
    ctx.stroke(line);
    ctx.globalAlpha = .16;
    ctx.fillStyle = gradient;
    ctx.fill(line);
  }

  function draw() {
    time.value = t;
    const label = format(t);
    field('clock').textContent = label + '  ·  ' + t.toFixed(2) + ' M';
    time.setAttribute('aria-valuetext', label + ', ' + t.toFixed(2) + ' gravitational time units');
    const gains = rays.map(r => compress(response(r,t)));
    buttons.forEach((b,i) => b.setAttribute('aria-current', Math.abs(t - arrival(rays[i])) < .8));
    if (paths) drawPaths(t);
    else renderer.draw(rays, gains.map(v => v*1.75));

    const ctx = plot.getContext('2d');
    ctx.clearRect(0,0,plot.width,plot.height);
    ctx.drawImage(curve,0,0);
    const x = Math.max(3,Math.min(plot.width-3,plot.width*(t-start)/(end-start)));
    ctx.fillStyle = '#ffe4b7';
    ctx.fillRect(x-1.5,5,3,plot.height-19);
    ctx.beginPath();
    ctx.arc(x,plot.height-16,7,0,2*Math.PI);
    ctx.fill();
  }

  function resize() {
    const w = view.clientWidth, h = view.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, 1500/w);
    if (paths) {
      map.width = Math.round(w*ratio);
      map.height = Math.round(h*ratio);
      drawPaths = echoMap(map, rays, +spin.value, colours);
    } else {
      const key = [w,h,ratio,spin.value].join('/');
      if (prepared !== key) {
        camera.width = Math.round(w*ratio);
        camera.height = Math.round(h*ratio);
        renderer.prepare(+spin.value, Math.max(18.5, 22.5*h/w));
        prepared = key;
      }
    }
    plotCurve();
    draw();
  }

  function stop(canResume = false) {
    cancelAnimationFrame(frame);
    frame = 0;
    resume = canResume;
    play.textContent = resume ? 'Resume' : 'Fire flash';
  }

  function configure() {
    start = paths ? -rays[0].time : -4;
    end = rays[2].delay + 4;
    time.min = start;
    time.max = end;
    t = Math.min(end,Math.max(start,t));
    field('note').textContent = paths ? 'Top view · compressed radius' :
      fast.checked ? 'Travel time ignored' : 'View from 80 M · 68°';
    buttons.forEach((b,i) => {
      b.querySelector('span').textContent = format(arrival(rays[i]));
      b.title = 'Relative image area ' + (100*rays[i].weight).toPrecision(3) + '%';
    });
    resize();
  }

  function switchView(showPaths) {
    stop();
    paths = showPaths;
    camera.hidden = paths;
    map.hidden = !paths;
    if (paths) fast.checked = false;
    fast.disabled = paths;
    field('sky').setAttribute('aria-pressed', !paths);
    field('paths').setAttribute('aria-pressed', paths);
    configure();
  }

  function updateGeometry() {
    stop();
    t = 0;
    rays = EchoRays.solve(+spin.value, +phase.value);
    configure();
  }

  function tick(now) {
    const dt = Math.min(100,now-previous) / 1000;
    previous = now;
    const finish = arrival(rays[2]);
    t += dt * (paths ? 12 : fast.checked ? 3 : (end-start)/8);
    if (t >= finish) {
      stop();
      t = finish;
    } else frame = requestAnimationFrame(tick);
    draw();
  }

  play.onclick = () => {
    if (frame) { stop(true); return; }
    if (!resume || t >= arrival(rays[2])) t = start;
    previous = performance.now();
    play.textContent = 'Pause';
    frame = requestAnimationFrame(tick);
  };
  buttons.forEach((b,i) => b.onclick = () => {
    stop();
    t = arrival(rays[i]);
    draw();
  });
  time.oninput = () => {
    stop();
    t = time.valueAsNumber;
    draw();
  };
  field('sky').onclick = () => switchView(false);
  field('paths').onclick = () => switchView(true);
  spin.onchange = phase.onchange = updateGeometry;
  mass.onchange = configure;
  fast.onchange = () => { stop(); t = 0; configure(); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && frame) stop(true);
  });

  function fallback() {
    stop();
    field('sky').disabled = true;
    field('status').textContent = 'WebGL 2 is unavailable. You can still follow the paths and scrub the graph.';
    switchView(true);
  }
  camera.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    fallback();
  });
  camera.addEventListener('webglcontextrestored', initialise);
  function initialise() {
    prepared = '';
    try { renderer = echoCamera(camera); }
    catch { renderer = null; }
    if (!renderer) { fallback(); return; }
    field('sky').disabled = false;
    field('status').textContent = '';
    switchView(false);
  }
  rays = EchoRays.solve(+spin.value, +phase.value);
  figure.hidden = false;
  initialise();
  new ResizeObserver(resize).observe(view);
})();
