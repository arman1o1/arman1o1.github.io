// The camera samples a stationary backdrop and a moving layer for each scene.
function drawFan(back, rotor) {
    function disc(ctx, x, y, r, fill) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 2 * Math.PI);
        ctx.fillStyle = fill;
        ctx.fill();
    }

    function metal(ctx, size, colours) {
        const g = ctx.createLinearGradient(-size, -size, size, size);
        colours.forEach((v, i) => g.addColorStop(i / (colours.length - 1), v));
        return g;
    }

    const brass = ['#b37b3b', '#ffe8a3', '#d9a156', '#9c632f', '#e4b86f'];
    const steel = ['#244956', '#66939a', '#315961', '#142b37', '#41717b'];
    back.translate(400.5, 300.5);
    back.fillStyle = metal(back, 350, ['#7bb2b1', '#448b90', '#175665']);
    back.fillRect(-401, -301, 801, 602);
    back.shadowColor = '#00131fd0';
    back.shadowOffsetY = 13;
    back.shadowBlur = 24;
    disc(back, 0, 0, 283, '#112c39');
    back.shadowBlur = back.shadowOffsetY = 0;
    disc(back, 0, -2, 282, metal(back, 240, steel));
    disc(back, 0, 0, 273, metal(back, 190, brass));
    disc(back, 0, 0, 269, '#122e38');
    const well = back.createRadialGradient(-15, -30, 0, 0, 0, 268);
    well.addColorStop(0, '#34616a');
    well.addColorStop(.88, '#193f4c');
    well.addColorStop(1, '#091f2a');
    disc(back, 0, 0, 266, well);
    for (let i = 0; i < 120; i++) {
        back.rotate(Math.PI / 60);
        back.fillStyle = i % 5 ? '#c2e1d66e' : '#f4dda0';
        back.fillRect(-1, -260, 2, i % 5 ? 5 : 12);
    }
    for (const x of [-344, 344]) {
        for (const y of [-245, 245]) {
            disc(back, x, y, 11, '#163d49');
            disc(back, x, y - 1, 9, '#92bab3');
            back.fillStyle = '#224752';
            back.fillRect(x - 6, y - 2, 12, 3);
        }
    }

    rotor.translate(400.5, 300.5);
    const vane = new Path2D('M27 -15 L202 -59 Q223 -64 229 -45 Q239 -12 231 33 Q228 49 211 49 L27 15 Z');
    const enamel = rotor.createLinearGradient(0, -59, 0, 49);
    ['#f6dab0', '#fffae2', '#efe1bf', '#c59664'].forEach((c, i) => enamel.addColorStop(i / 3, c));
    for (let i = 0; i < 3; i++) {
        rotor.fillStyle = '#0b2029';
        rotor.lineWidth = 4;
        rotor.strokeStyle = '#0b2029';
        rotor.stroke(vane);
        rotor.fillStyle = enamel;
        rotor.fill(vane);
        rotor.fillStyle = '#fff6d6';
        rotor.fill(new Path2D('M51 -20 L201 -58 Q217 -62 224 -51 Q214 -56 203 -53Z'));
        rotor.fillStyle = '#87522b6b';
        rotor.fill(new Path2D('M45 18 L207 42 Q224 44 230 30 Q230 50 209 49Z'));
        for (const y of [-9, 9]) {
            disc(rotor, 68, y, 5, '#a17e54');
            disc(rotor, 68, y - 1, 3, '#f4d79a');
        }
        // Exactly one painted disc, on the blade pointing right at time zero.
        if (i === 0) {
            disc(rotor, 200, 0, 19, '#743622');
            disc(rotor, 200, 0, 17, '#fffbea');
            disc(rotor, 200, 0, 14, '#f32622');
        }
        rotor.rotate(2 * Math.PI / 3);
    }
    disc(rotor, 0, 0, 57, '#112a36');
    disc(rotor, 0, 0, 53, metal(rotor, 42, brass));
    disc(rotor, 0, 0, 46, '#092734');
    disc(rotor, 0, 0, 43, metal(rotor, 37, steel));
    disc(rotor, 0, 0, 19, '#0c2b37');
    disc(rotor, 0, 0, 16, metal(rotor, 12, brass));
    rotor.fillStyle = '#714f32';
    rotor.fillRect(-9, -2, 18, 4);
}

function drawBall(back, ball) {
    const wall = back.createLinearGradient(0, 0, 660, 550);
    wall.addColorStop(0, '#2b7584');
    wall.addColorStop(1, '#0d3343');
    back.fillStyle = wall;
    back.fillRect(0, 0, 800, 601);
    for (let y = 0; y <= 600; y += 10) {
        const major = y % 100 === 0;
        back.fillStyle = major ? '#c4e9e74a' : '#c4e9e70d';
        back.fillRect(0, y, 800, major ? 2 : 1);
        back.fillStyle = major ? '#ffdd9c' : '#bfdfdc';
        const length = major ? 47 : y % 50 === 0 ? 32 : 18;
        back.fillRect(0, y, length, 2);
        back.fillRect(800 - length, y, length, 2);
        if (major && y && y < 600) {
            back.font = '500 23px monospace';
            back.fillText(y, 61, y - 8);
        }
    }
    ball.translate(400.5, 300.5);
    ball.beginPath();
    ball.arc(0, 0, 120, 0, Math.PI * 2);
    ball.clip();
    const skin = ball.createRadialGradient(-47, -60, 5, -15, -22, 146);
    skin.addColorStop(0, '#ffbb5e');
    skin.addColorStop(.52, '#fa7530');
    skin.addColorStop(.88, '#ae331d');
    skin.addColorStop(1, '#6f2c22');
    ball.fillStyle = skin;
    ball.fillRect(-120, -120, 240, 240);
    ball.fillStyle = '#6c33153d';
    for (let y = -120; y < 120; y += 4) {
        for (let x = -120; x < 120; x += 4) {
            ball.fillRect(x + (y % 8 ? 0 : 2), y, 2, 2);
        }
    }
    ball.rotate(-.38);
    const seams = new Path2D('M-122 3 Q-20 38 122 -5 M-4 -123 Q-74 -9 6 125 M-87 -90 C-63 -33 45 -18 75 -101 M-90 87 C-60 66 49 26 93 91');
    ball.lineWidth = 6;
    ball.strokeStyle = '#38292a';
    ball.stroke(seams);
}
