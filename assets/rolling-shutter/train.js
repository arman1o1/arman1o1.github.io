// Side elevation. Only the coach repeats and moves relative to the track.
window.drawTrain = function (background, carriage) {
    const sky = background, car = carriage;
    const ink = '#142b36', blue = '#125066', cream = '#ffefc8';

    function rect(ctx, x, y, w, h, fill, radius = 0) {
        ctx.fillStyle = fill;
        if (!radius) return ctx.fillRect(x, y, w, h);
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        ctx.fill();
    }
    function bands(ctx, x, y, w, h, ...colours) {
        const g = ctx.createLinearGradient(0, y, 0, y + h);
        colours.forEach((c, i) => g.addColorStop(i / (colours.length - 1), c));
        rect(ctx, x, y, w, h, g);
    }
    function shape(ctx, fill, path) {
        ctx.fillStyle = fill;
        ctx.fill(new Path2D(path));
    }
    function text(str, x, y, size, fill) {
        car.fillStyle = fill;
        car.font = 'bold ' + size + 'px Arial, sans-serif';
        car.textAlign = 'center';
        car.fillText(str, x, y);
    }

    // Low sun, catenary wires and sleepers.
    bands(sky, 0, 0, 800, 120, '#ffa46b', '#ffce82', '#fff4bc');
    rect(sky, 106, 14, 66, 66, '#fff6c0', 33);
    shape(sky, '#fff3c284', 'M0 48 Q30 45 41 40 Q57 25 78 41 L210 49Z M412 27 Q505 22 533 14 Q556 2 591 20 L755 29Z');
    shape(sky, ink, 'M0 9 Q320 42 673 13 L800 1 V3 L673 15 Q320 44 0 11Z');
    rect(sky, 654, 0, 7, 91, ink);
    shape(sky, ink, 'M658 4 L584 26 L584 30 L657 10Z M656 62 L622 15 L626 15 L656 55Z');
    rect(sky, 0, 470, 800, 131, '#493e3b');
    for (let x = 12; x < 800; x += 91) {
        rect(sky, x, 571, 63, 30, '#2c3030');
        rect(sky, x + 3, 585, 57, 5, '#6c5651');
    }
    bands(sky, 0, 563, 800, 22, '#f8c584', '#82594a', '#3f3632', '#be8359');

    const panel = (...args) => rect(car, ...args);
    const strip = (y, h, colour) => panel(0, y, 1100, h, colour);
    strip(490, 51, '#101d27');
    for (const x of [95, 240, 560, 705, 940]) {
        // The wheels are rotationally symmetric. The axle boxes stay level.
        for (const [r, c] of [[65, '#6a6360'], [61, '#19232a'], [47, '#303338'], [43, '#1d2529']]) {
            panel(x - r, 499 - r, r * 2, r * 2, c, r);
        }
        panel(x - 44, 498, 88, 30, '#3c4141', 5);
        panel(x - 29, 501, 58, 29, '#202b33', 4);
        panel(x - 13, 500, 26, 26, '#5f5550', 13);
    }
    for (let y = 508; y < 565; y += 23) {
        panel(325, y, 150, 10, ink, 3);
        panel(325, y, 150, 3, '#d5965b');
    }

    bands(car, 0, 61, 1100, 43, '#fff6d2', '#e0c499', '#907968', '#3b4249');
    for (let x = 20; x < 1100; x += 100) {
        panel(x, 62, 3, 38, '#493a303d');
        panel(x + 3, 62, 2, 38, '#fff3cb60');
    }
    strip(94, 8, '#dbc59d');
    bands(car, 0, 102, 1100, 78, ink, '#1b6879', '#237489');
    bands(car, 0, 180, 1100, 179, cream, '#f5dcab', '#ebc598');
    strip(352, 8, '#ca4629');
    bands(car, 0, 360, 1100, 130, '#1e7384', blue, '#10374c');
    strip(365, 3, '#ffda85');
    strip(470, 4, '#227084');
    strip(474, 18, '#0f3244');
    strip(492, 8, '#182733');
    for (let x = 12; x < 1100; x += 25) {
        panel(x, 480, 4, 4, '#789593', 2);
    }
    for (const x of [16, 584, 850]) {
        panel(x - 5, 197, 210, 141, '#b58967', 23);
        panel(x - 5, 201, 210, 141, '#ffedc3', 23);
        panel(x - 3, 198, 206, 141, ink, 22);
        car.save();
        car.translate(x, 0);
        car.beginPath();
        car.roundRect(6, 207, 188, 122, 14);
        car.clip();
        bands(car, 0, 207, 200, 122, '#21596a', '#53949b', '#eabe81');
        shape(car, '#396474', 'M0 292 Q29 288 52 277 T109 273 T201 264 V330 H0Z');
        shape(car, '#214658', 'M0 318 L39 295 L66 312 L143 285 L200 312 V330 H0Z');
        shape(car, ink, 'M0 248 Q24 236 31 259 L46 318 L125 330 H0Z M164 333 L180 262 Q186 249 201 251 V333Z');
        if (x !== 584) {
            shape(car, '#142d39', 'M27 330 L39 296 Q44 281 70 277 L74 268 Q57 248 68 234 Q77 218 96 227 Q108 231 106 246 L112 255 L107 257 Q108 270 96 267 L95 281 Q117 294 125 330Z');
        }
        shape(car, '#fff2c929', 'M59 205 H98 L19 332 H0 V303Z M107 205 H117 L38 332 H28Z M185 205 H201 V256 L150 332 H112Z');
        car.restore();
        for (let y = 230; y < 329; y += 25) {
            panel(x + 2, y, 196, 5, ink);
            panel(x + 2, y, 196, 1, '#9da79d');
        }
        panel(x - 1, 339, 202, 4, '#a98367');
    }

    panel(19, 125, 194, 37, ink, 3);
    panel(21, 127, 190, 33, '#ffcc65', 2);
    text('MUMBAI  –  PUNE', 116, 150, 19, ink);
    text('INDIAN RAILWAYS', 686, 152, 21, cream);
    panel(233, 200, 49, 53, ink, 3);
    panel(235, 202, 45, 49, '#fbc757', 2);
    text('S1', 257, 236, 26, ink);
    for (const x of [50, 667, 888]) {
        for (let y = 395; y <= 438; y += 8) {
            panel(x, y, 84, 4, '#113a4c', 2);
            panel(x, y + 4, 84, 1, '#388297');
        }
    }
    text('CR', 240, 429, 26, '#ffe9b5');
    text('17408', 969, 152, 22, cream);

    // The outside of the door paint has a sharp, measurable edge at x = 320.
    panel(310, 104, 180, 388, ink, 6);
    panel(320, 112, 160, 374, '#f36134');
    bands(car, 329, 119, 144, 364, '#d34725', '#ff7340', '#e8542d', '#b03523');
    panel(349, 172, 102, 143, '#ff9960', 18);
    panel(349, 168, 102, 143, ink, 18);
    panel(358, 177, 84, 125, '#2c6471', 11);
    shape(car, '#88b4ad60', 'M400 177 H424 L358 284 V244Z M432 177 L439 181 L364 300 L358 295Z');
    for (let y = 197; y < 300; y += 23) panel(354, y, 92, 4, ink);
    for (const x of [295, 505]) {
        panel(x - 7, 266, 14, 139, '#152f3e88', 6);
        for (const y of [265, 391]) panel(x - 8, y, 17, 14, ink, 4);
        panel(x - 4, 268, 8, 133, '#9e9180', 4);
        panel(x - 4, 268, 4, 133, cream, 2);
    }
    panel(338, 333, 15, 44, ink, 4);
    panel(341, 341, 34, 8, '#dbc299', 3);
    panel(342, 341, 31, 3, cream);
    panel(338, 458, 124, 4, '#fb8450');
    panel(338, 462, 124, 3, '#a33322');
};
