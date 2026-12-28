// A canvas inside an iframe also intersects the top-level viewport.
function startSimulation(canvas, render) {
  let visible = !('IntersectionObserver' in window);
  let paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let firstFrame = true;
  let contextLost = false;
  let frameId = null;
  let previousFrame = null;
  let simulationTime = performance.now();

  // Place playback outside the drawing surface, including for embedded demos.
  const panel = window.frameElement || canvas.parentElement;
  const playback = panel.ownerDocument.createElement('button');
  playback.type = 'button';
  playback.className = 'sim-playback';
  if (panel.closest('figure')) {
    panel.after(playback);
    if (window.frameElement) {
      window.addEventListener('pagehide', event => {
        if (!event.persisted) playback.remove();
      });
    }
  } else {
    // A standalone demo occupies the entire viewport.
    playback.classList.add('ui');
    playback.style.cssText = 'position:fixed;bottom:8px;right:8px;z-index:12;padding:6px 10px';
    document.body.append(playback);
  }

  function updatePlayback() {
    playback.textContent = paused ? 'Play simulation' : 'Pause simulation';
    schedule();
  }
  playback.addEventListener('click', () => {
    paused = !paused;
    updatePlayback();
  });

  function frame(now) {
    frameId = null;
    firstFrame = false;
    const elapsed = previousFrame === null ? 0 : now - previousFrame;
    simulationTime += elapsed;
    previousFrame = now;
    render(simulationTime, elapsed);
    schedule();
  }

  function schedule() {
    if (visible && !document.hidden && !contextLost && (!paused || firstFrame)) {
      if (frameId === null) frameId = requestAnimationFrame(frame);
    } else {
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
      previousFrame = null;
    }
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].isIntersecting;
      schedule();
    });
    observer.observe(canvas);
  }
  document.addEventListener('visibilitychange', schedule);
  canvas.addEventListener('webglcontextlost', () => {
    contextLost = true;
    schedule();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    schedule();
  });
  updatePlayback();
}
