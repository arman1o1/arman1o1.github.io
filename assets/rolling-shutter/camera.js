(() => {
    const get = name => document.getElementById('rs-' + name);
    const lab = get('lab');
    const live = get('live').getContext('2d');
    const photo = get('photo').getContext('2d');
    const scan = get('scan'), speed = get('speed'), cursor = get('cursor');
    const scenes = {
        fan: { draw: drawFan, initial: 1800, max: 2400, step: 60, unit: 'rpm' },
        train: { draw: drawTrain, initial: 8000, max: 10000, step: 250, unit: 'px/s' },
        ball: { draw: drawBall, initial: 8000, max: 8000, step: 250, unit: 'px/s' }
    };
    let scene, direction, playing, paused, start, waiting;

    function layer(width) {
        const c = document.createElement('canvas');
        c.width = width;
        c.height = 601;
        return c.getContext('2d');
    }

    function prepare(name) {
        const spec = scenes[name];
        if (spec.back) return;
        const a = layer(800), b = layer(name === 'train' ? 1100 : 800);
        spec.draw(a, b);
        spec.back = a.canvas;
        spec.subject = b.canvas;
    }

    // Positions in sensor pixels, times in seconds. All scenes share t = 0 at row 300.
    const time = row => (row - 300) * direction * scan.valueAsNumber / 600000;
    function drawSubject(ctx, name, t, velocity) {
        const subject = scenes[name].subject;
        const travel = velocity * t;
        if (name === 'fan') {
            ctx.translate(400.5, 300.5);
            ctx.rotate(travel * Math.PI / 30);
            ctx.drawImage(subject, -400.5, -300.5);
        } else if (name === 'train') {
            ctx.drawImage(subject, travel, 0);
            if (travel > 0) ctx.drawImage(subject, travel - subject.width, 0);
        } else {
            ctx.drawImage(subject, 0, travel + 4905 * t * t);
        }
    }

    function capture(ctx, name, velocity, rowTime) {
        ctx.drawImage(scenes[name].back, 0, 0);
        for (let y = 0; y <= 600; y++) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, y, 800, 1);
            ctx.clip();
            drawSubject(ctx, name, rowTime(y), velocity);
            ctx.restore();
        }
    }

    function showRow(progress, inspect) {
        const y = direction === 1 ? progress : 600 - progress;
        live.drawImage(scenes[scene].back, 0, 0);
        live.save();
        drawSubject(live, scene, time(y), speed.valueAsNumber);
        live.restore();
        cursor.value = progress;
        const ms = (time(y) * 1000).toFixed(2);
        get('readout').textContent = 'Row ' + y + ' · ' + (ms > 0 ? '+' : '') + ms + ' ms';
        cursor.setAttribute('aria-valuetext', get('readout').textContent);
        lab.style.setProperty('--row', ((y + .5) / 601 * 100) + '%');
        lab.classList.toggle('inspecting', inspect);
    }

    function stop() {
        cancelAnimationFrame(playing);
        playing = 0;
        paused = false;
        get('play').textContent = 'Replay scan';
    }

    function tick(now) {
        const progress = Math.min(600, Math.max(0, Math.round((now - start) / 8)));
        showRow(progress, progress < 600);
        if (progress === 600) stop();
        else playing = requestAnimationFrame(tick);
    }

    get('play').onclick = () => {
        if (playing) {
            stop();
            paused = true;
            get('play').textContent = 'Resume';
            return;
        }
        start = performance.now() - (paused ? 8 * cursor.valueAsNumber : 0);
        get('play').textContent = 'Pause';
        playing = requestAnimationFrame(tick);
    };

    cursor.oninput = () => {
        stop();
        showRow(cursor.valueAsNumber, true);
    };

    function update() {
        waiting = 0;
        get('duration').textContent = scan.value + ' ms';
        get('velocity').textContent = speed.value + ' ' + scenes[scene].unit;
        get('speed-name').textContent = scene === 'ball' ? 'Speed at row 300' : scene === 'train' ? 'Train speed' : 'Fan speed';
        lab.classList.toggle('up', direction < 0);
        for (const b of lab.querySelectorAll('[data-direction]')) {
            b.setAttribute('aria-pressed', Number(b.dataset.direction) === direction);
        }
        for (const b of lab.querySelectorAll('[data-scene]')) {
            b.setAttribute('aria-pressed', b.dataset.scene === scene);
        }
        const v = speed.valueAsNumber;
        const measure = get('measure');
        cursor.removeAttribute('list');
        if (scene === 'train') {
            const dx = v * (time(480) - time(120));
            measure.textContent = 'Door edge at rows 120 and 480 · ' + (320 - dx / 2).toFixed(1) +
                ' px and ' + (320 + dx / 2).toFixed(1) + ' px';
        } else if (scene === 'ball') {
            // Solve for the two silhouette crossings on the central column.
            const dt = time(301);
            const b = 1 - v * dt;
            const edge = h => 2 * h / (b + Math.sqrt(b * b - 4 * 4905 * dt * dt * h));
            measure.textContent = 'Ball height · 240 px in the scene, ' + (edge(120) - edge(-120)).toFixed(1) + ' px in the photo';
        } else {
            const turn = v * scan.valueAsNumber * .006;
            if (turn === 270 && direction === 1) cursor.setAttribute('list', 'rs-stops');
            measure.textContent = 'Fan rotation during the scan · ' + Number(turn.toFixed(2)) + '° clockwise';
        }
        capture(photo, scene, v, time);
        showRow(300, false);
    }

    function refresh() {
        stop();
        if (!waiting) waiting = requestAnimationFrame(update);
    }
    function choose(name) {
        scene = name;
        const spec = scenes[name];
        speed.max = spec.max;
        speed.step = spec.step;
        speed.value = spec.initial;
        prepare(name);
        refresh();
    }
    function reset() {
        direction = 1;
        scan.value = 25;
        choose('fan');
    }
    for (const b of lab.querySelectorAll('[data-scene]')) b.onclick = () => choose(b.dataset.scene);
    for (const b of lab.querySelectorAll('[data-direction]')) {
        b.onclick = () => {
            direction = Number(b.dataset.direction);
            refresh();
        };
    }
    scan.oninput = speed.oninput = refresh;
    get('reset').onclick = reset;
    for (const link of document.querySelectorAll('a[data-preset]')) {
        link.onclick = () => {
            direction = 1;
            scan.value = 25;
            choose(link.dataset.preset);
        };
    }
    reset();
    lab.hidden = false;

    // A separate top-down sweep at 1,800 rpm. Plot the dot and the camera
    // against the same clock, with row zero at the top of both pictures.
    const graph = get('graph'), interval = get('interval');
    const detail = get('detail').getContext('2d');
    function plot() {
        const ms = interval.valueAsNumber;
        const t = y => (y - 300) * ms / 600000;
        const dot = y => 300 + 200 * Math.sin(60 * Math.PI * t(y));
        capture(detail, 'fan', 1800, t);
        get('ms').textContent = ms + ' ms';
        const width = graph.clientWidth, height = graph.clientHeight;
        const scale = Math.min(3, Math.max(2, window.devicePixelRatio));
        graph.width = Math.round(scale * width);
        graph.height = Math.round(scale * height);
        const ctx = graph.getContext('2d');
        ctx.scale(scale, scale);
        ctx.font = '12px Inter, sans-serif';
        const X = y => 37 + (width - 69) * y / 600;
        const Y = y => 12 + (height - 45) * y / 600;
        function line(fn, colour, weight) {
            ctx.strokeStyle = colour;
            ctx.lineWidth = weight;
            ctx.beginPath();
            for (let y = 0; y <= 600; y++) ctx.lineTo(X(y), Y(fn(y)));
            ctx.stroke();
        }
        ctx.fillStyle = '#c6dadf';
        ctx.textAlign = 'right';
        for (let y = 0; y <= 600; y += 100) {
            line(() => y, '#31505a', 1);
            ctx.fillText(y, 28, Y(y) + 4);
        }
        ctx.textAlign = 'center';
        for (const y of [0, 300, 600]) {
            ctx.fillText(((y - 300) * ms / 600) + ' ms', X(y), height - 9);
        }
        line(dot, '#ff8271', 2.6);
        line(y => y, '#92efda', 2);
        // The first additional pair of intersections is symmetric about row
        // 300. In this slider's range there can be at most one on either side.
        const hits = [300];
        if (60 * Math.PI * 200 * ms / 600000 > 1) {
            let a = 300, b = 500;
            for (let i = 0; i < 32; i++) {
                const mid = (a + b) / 2;
                if (dot(mid) > mid) a = mid;
                else b = mid;
            }
            hits.unshift(600 - b);
            hits.push(b);
        }
        for (const y of hits) {
            ctx.beginPath();
            ctx.arc(X(y), Y(y), 4.5, 0, 2 * Math.PI);
            ctx.fillStyle = '#fff6cb';
            ctx.fill();
            ctx.strokeStyle = '#102531';
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }
        get('hits').textContent = hits.length === 1 ? 'One crossing at row 300' :
            'Three crossings near rows ' + Math.round(hits[0]) + ', 300 and ' + Math.round(hits[2]);
    }
    get('timing').hidden = false;
    interval.oninput = plot;
    new ResizeObserver(plot).observe(graph);
})();
