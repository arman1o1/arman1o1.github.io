// Project the stored (u, du, cos θ, dcos θ, φ, lookback) samples down the
// spin axis. Compress radius so both the inner loop and camera fit.
function echoMap(canvas, rays, spin, colours) {
  const ctx = canvas.getContext('2d'), w = canvas.clientWidth, h = canvas.clientHeight;
  const scale = Math.min(w / 6.5, h / 4.65);
  const cx = w / 2 - .96 * scale, cy = h * .54;
  const length = r => scale * Math.asinh(r / 3);
  function project([u, , mu, , phi, lookback]) {
    const d = length(1/u) * Math.sqrt(1 - mu*mu);
    return [cx + d * Math.cos(phi), cy - d * Math.sin(phi), lookback];
  }
  const paths = rays.map(ray => ray.path.map(project).reverse());
  const start = paths[0][0], end = paths[0].at(-1);
  const phase = rays[0].path.at(-1)[4];
  const omega = 1 / (EchoRays.radius ** 1.5 + spin);
  ctx.setTransform(canvas.width/w, 0, 0, canvas.height/h, 0, 0);

  function circle(x,y,r,fill,stroke) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,2*Math.PI);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }
  function line(points,colour,width) {
    ctx.beginPath();
    for (const [x,y] of points) ctx.lineTo(x,y);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  return function paint(time) {
    const horizon = length(1 + Math.sqrt(1 - spin * spin));
    const sky = ctx.createRadialGradient(cx,cy,horizon,cx,cy,scale*2.9);
    sky.addColorStop(0,'#56331d');
    sky.addColorStop(.16,'#211c21');
    sky.addColorStop(.6,'#101421');
    sky.addColorStop(1,'#060910');
    ctx.fillStyle = sky;
    ctx.fillRect(0,0,w,h);
    ctx.lineWidth = 1;
    for (const r of [3, 5, 12, 20, 40, 80])
      circle(cx,cy,length(r),null,'#ffffff0f');
    ctx.setLineDash([3,5]);
    circle(cx,cy,length(EchoRays.radius),null,'#ffffff42');
    ctx.setLineDash([]);
    circle(cx,cy,horizon,'#020308','#eda761');
    for (const [i, path] of paths.entries()) {
      const colour = colours[i];
      line(path,colour+'59',1.5);
      // The integrator traced from the camera. The light runs the other way.
      const remaining = rays[i].delay - time;
      const j = path.findIndex(p => p[2] <= remaining);
      if (j < 0) {
        line(path, colour + 'a8', 1.6);
        continue;
      }
      const from = path[Math.max(0,j-1)], to = path[j];
      const f = j ? (from[2]-remaining)/(from[2]-to[2]) : 0;
      const x = from[0] + f*(to[0]-from[0]), y = from[1] + f*(to[1]-from[1]);
      line([...path.slice(0,j),[x,y]],colour,2);
      ctx.shadowBlur = 14;
      ctx.shadowColor = colour;
      circle(x,y,4,colour,'white');
      ctx.shadowBlur = 0;
    }
    ctx.font = '500 ' + (w < 460 ? 11 : 13) + 'px Inter, sans-serif';
    ctx.fillStyle = '#e7ebf4';
    ctx.textAlign = 'center';
    ctx.fillText('Camera',Math.min(w-31,end[0]),end[1]-22);
    ctx.fillText('Flash',start[0],start[1]+(start[1]>cy ? 21 : -15));
    circle(start[0],start[1],4,'#ffce8a','white');
    circle(end[0],end[1],5,'#141b29','white');
    const angle = phase + omega * (rays[0].time + time);
    ctx.save();
    ctx.translate(cx,cy);
    ctx.rotate(-angle);
    ctx.translate(length(EchoRays.radius),0);
    ctx.beginPath();
    ctx.moveTo(0,-10);
    ctx.lineTo(7,7);
    ctx.lineTo(0,4);
    ctx.lineTo(-7,7);
    ctx.closePath();
    ctx.fillStyle = '#fff0cb';
    ctx.strokeStyle = '#15111b';
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  };
}
