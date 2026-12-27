/* Living room: draws small pixel-art animations on a canvas laid over the
   room artwork. The artwork itself stays a normal background image, so the
   page still works if this file or canvas is unavailable.

   All coordinates below are pixels in scene.png (1408 x 768). A layout says
   where each piece of that picture ended up: in WIDE nothing moved, in PHONE
   the pieces were rearranged by tools/build-phone-scene.py. */
(function () {
    'use strict';

    const canvas = document.getElementById('scene-fx');
    const ctx = canvas && canvas.getContext('2d');
    if (!ctx) return;

    // piece: [source x, source y, x on canvas, y on canvas, scale]
    const HERE = [0, 0, 0, 0, 1];
    const WIDE = {
        src: 'scene.webp', w: 1408, h: 541,
        at: {
            title: HERE, desk: HERE, lava: HERE, terminal: HERE, wow: HERE,
            lichking: HERE, skull: HERE, shelf: HERE, window: HERE
        }
    };
    const PHONE = {
        src: 'scene-phone.webp', w: 640, h: 686,
        at: {
            title: [384, 6, 0, 0, 1],
            desk: [384, 0, 0, 154, 1],
            lava: [18, 268, 24, 108, 0.82],
            terminal: [235, 241, 95, 199, 1],
            wow: [187, 336, 296, 172, 1],
            lichking: [1274, 359, 543, 141, 1],
            skull: [1084, 46, 112, 119, 1]
        }
    };

    const FPS = 12; // low on purpose: it should feel like an old game
    const phoneQuery = window.matchMedia('(orientation: portrait) and (max-width: 600px)');
    const calmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    let layout, art, cells, place;
    let t = 0;
    let talking = false;
    let gaze = { x: 0, y: 0, until: 0 };
    const boost = {}; // object id -> 1 right after a click, fading to 0

    /* ---------- Helpers ---------- */
    const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
    const power = id => boost[id] || 0;

    function noise(x, y) {
        const xi = Math.floor(x), yi = Math.floor(y);
        const u = x - xi, v = y - yi;
        const h = (a, b) => hash(a * 1.37 + b * 57.31);
        const top = h(xi, yi) * (1 - u) + h(xi + 1, yi) * u;
        const low = h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u;
        return top * (1 - v) + low * v;
    }

    const toX = x => Math.round((x - place[0]) * place[4] + place[2]);
    const toY = y => Math.round((y - place[1]) * place[4] + place[3]);

    function px(x, y, w, h, color) {
        const x1 = toX(x), y1 = toY(y);
        ctx.fillStyle = color;
        ctx.fillRect(x1, y1, toX(x + w) - x1, toY(y + h) - y1);
    }

    function glow(x, y, r, rgb, alpha) {
        const cx = toX(x), cy = toY(y), cr = r * place[4];
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cr);
        g.addColorStop(0, `rgba(${rgb},${alpha})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(cx - cr, cy - cr, cr * 2, cr * 2);
    }

    // Redraws a patch of the artwork, shifted by (dx, dy)
    function shift(x, y, w, h, dx, dy) {
        ctx.drawImage(art, toX(x), toY(y), w, h, toX(x) + dx, toY(y) + dy, w, h);
    }

    /* Finds the 2x2 cells of the artwork whose colour passes a test, so
       effects can follow the drawn shapes exactly. */
    function findCells() {
        cells = {};
        const c = document.createElement('canvas');
        c.width = layout.w;
        c.height = layout.h;
        const cc = c.getContext('2d', { willReadFrequently: true });
        cc.drawImage(art, 0, 0);
        let data;
        try {
            data = cc.getImageData(0, 0, layout.w, layout.h).data;
        } catch (e) {
            return; // opened from file://, these effects are simply skipped
        }
        const find = (piece, x0, y0, x1, y1, test) => {
            place = layout.at[piece];
            const out = [];
            if (!place) return out;
            for (let y = y0; y < y1; y += 2) {
                for (let x = x0; x < x1; x += 2) {
                    const X = toX(x) + 1, Y = toY(y) + 1;
                    if (X < 0 || Y < 0 || X >= layout.w || Y >= layout.h) continue;
                    const i = (Y * layout.w + X) * 4;
                    if (test(data[i], data[i + 1], data[i + 2])) out.push([x, y]);
                }
            }
            return out;
        };
        const green = (r, g, b) => g > 120 && g > r * 1.3 && g > b * 1.15;
        cells.title = find('title', 386, 10, 1022, 94, (r, g, b) => r > 170 && g > 70 && b < 120);
        cells.wifi = find('desk', 926, 392, 974, 426, green);
        cells.antenna = find('shelf', 122, 128, 158, 150, green);
        cells.sign = find('shelf', 250, 116, 338, 140, green);
        cells.sky = find('window', 1306, 44, 1408, 186, (r, g, b) => b > 100 && b > r);
        cells.low = find('window', 1304, 204, 1408, 336, (r, g, b) => b > 60 && b > r);
        cells.flag = find('shelf', 176, 16, 230, 70, (r, g, b) =>
            (g > 90 && r < 70) || (r > 190 && g > 180) || (r > 170 && g < 70));
        cells.lowSet = new Set(cells.low.concat(cells.sky).map(p => p[0] + ',' + p[1]));
    }

    /* ---------- Effects, one per piece ---------- */
    const blobs = [
        [41, 0.31, 0.0, 9], [50, 0.23, 2.1, 8], [45, 0.41, 4.0, 6],
        [38, 0.27, 5.2, 6], [54, 0.35, 1.2, 5]
    ];

    const effects = {
        lava() {
            const p = power('lava');
            const speed = 1 + p * 1.5;
            effects.lavaClock = (effects.lavaClock || 0) + speed / FPS;
            const c = effects.lavaClock;
            for (let y = 302; y < 384; y += 2) {
                const k = (y - 302) / 80;
                const left = Math.ceil((38 - 11 * k) / 2) * 2;
                const right = Math.floor((54 + 8 * k) / 2) * 2;
                for (let x = left; x < right; x += 2) {
                    let f = 260 / (Math.pow(x - 45, 2) * 0.35 + Math.pow(y - 392, 2) + 1);
                    f += 60 / (Math.pow(x - 46, 2) + Math.pow(y - 298, 2) + 1);
                    for (const [bx, s, ph, r] of blobs) {
                        const cy = 344 + 42 * Math.sin(c * s + ph);
                        const cx = bx + 4 * Math.sin(c * s * 1.7 + ph);
                        f += r * r / (Math.pow(x - cx, 2) + Math.pow((y - cy) * 0.85, 2) + 1);
                    }
                    px(x, y, 2, 2, f > 2.4 ? '#ffc420' : f > 1.35 ? '#ff9c14' : f > 1.05 ? '#ff5a0c' : '#ec1806');
                }
            }
            glow(46, 345, 95, '255,110,20', 0.2 + 0.07 * Math.sin(c * 0.9) + p * 0.2);
        },

        wow() {
            const p = power('wow');
            portal(214, 243, () => 360, () => 406, 228, 383, p);
            torch(205, 375, 1);
            torch(256, 370, 2);
            glow(228, 383, 60, '90,255,80', 0.12 + 0.05 * Math.sin(t * 2) + p * 0.35);
        },

        shelf() {
            portal(90, 109, x => 398 - (x - 90) * 0.3, x => 447 - (x - 90) * 0.35, 100, 420, 0);
            torch(81, 414, 3);
            torch(126, 401, 4);

            // Server lights
            [255, 263, 271, 279].forEach((x, i) => {
                [142, 149, 163, 170].forEach((y, j) => {
                    const id = i * 7 + j * 13 + 1;
                    const on = hash(id + Math.floor(t * (1.5 + hash(id) * 5))) > 0.45;
                    px(x, y, 4, 3, on ? (hash(id * 3) > 0.75 ? '#ff5a3c' : '#5dff6e') : '#12351c');
                });
            });
            px(304, 146, 4, 3, Math.floor(t * 6) % 3 ? '#ffe45c' : '#5a3a10');
            px(304, 166, 4, 3, Math.floor(t * 4) % 2 ? '#ffe45c' : '#5a3a10');
            px(133, 179, 4, 3, Math.floor(t * 2) % 2 ? '#6dff7e' : '#1d4a26');

            waves(cells.antenna, 140, 140, [9, 13]);
            if (cells.sign && hash(Math.floor(t * 8)) > 0.965) {
                cells.sign.forEach(([x, y]) => px(x, y, 2, 2, 'rgba(8,24,14,.65)'));
            }

            // Folds running through the flag
            (cells.flag || []).forEach(([x, y]) => {
                const f = Math.sin((x - 176) * 0.22 + (y - 16) * 0.05 - t * 4) * Math.min(1, (x - 172) / 18);
                if (f > 0.35) px(x, y, 2, 2, 'rgba(255,255,255,.22)');
                else if (f < -0.35) px(x, y, 2, 2, 'rgba(0,0,30,.28)');
            });
        },

        terminal() {
            const step = Math.floor(t * 1.5);
            for (let i = 0; i < 6; i++) {
                const y = 254 + i * 4;
                const left = 280 + (y - 250) * 0.56;
                const right = 312 + (y - 250) * 0.6;
                px(left - 2, y - 1, right - left + 2, 4, '#30312c');
                let x = left;
                for (let n = 0; x < right - 4; n++) {
                    const w = 2 + Math.floor(hash((step + i) * 9 + n) * 5) * 2;
                    if (hash((step + i) * 31 + n) > 0.45) px(x, y, Math.min(w, right - x), 2, '#5f9a4c');
                    x += w + 2;
                }
            }
            if (Math.floor(t * 2) % 2) px(296, 278, 4, 2, '#a6ff8a');
        },

        window() {
            // Clouds drifting past the moon
            (cells.sky || []).forEach(([x, y]) => {
                const n = noise(x / 34 - t * 0.12, y / 9) * 0.65 + noise(x / 13 - t * 0.2, y / 5) * 0.35;
                if (n > 0.68) px(x, y, 2, 2, 'rgba(70,96,150,.8)');
                else if (n > 0.58) px(x, y, 2, 2, 'rgba(62,100,150,.45)');
            });
            const inside = (x, y) => cells.lowSet && cells.lowSet.has(x + ',' + y);
            const dot = (x, y, color) => {
                x = Math.round(x / 2) * 2;
                y = Math.round(y / 2) * 2;
                if (inside(x, y)) px(x, y, 2, 2, color);
            };
            [[1314, 78], [1316, 164], [1396, 60], [1400, 158], [1340, 174], [1318, 236], [1388, 226], [1336, 226], [1398, 250]]
                .forEach(([x, y], i) => {
                    const a = 0.25 + 0.75 * Math.abs(Math.sin(t * (0.5 + hash(i) * 0.9) + i));
                    dot(x, y, `rgba(225,245,255,${a.toFixed(2)})`);
                });
            // Somebody is awake in the castle
            [[1358, 262], [1340, 286], [1366, 292], [1324, 306], [1382, 304]].forEach(([x, y], i) => {
                if (hash(i * 5 + Math.floor(t / (5 + i))) > 0.4) {
                    px(x, y, 2, 4, hash(i + Math.floor(t * 7)) > 0.2 ? '#ffd36b' : '#e09a3c');
                }
            });
            // Bats
            for (let i = 0; i < 3; i++) {
                const cycle = (t * (9 + i * 3) + i * 90) % 260;
                const bx = 1420 - cycle;
                const by = 232 + i * 14 + Math.sin(t * 2 + i * 2) * 7;
                const up = Math.floor(t * 6 + i) % 2 ? -2 : 2;
                [[0, 0], [-2, 0], [2, 0], [-4, up], [4, up], [-6, up], [6, up]].forEach(([a, b]) => dot(bx + a, by + b, '#0c1f38'));
            }
        },

        lichking() {
            const p = power('lichking');
            const a = 0.45 + 0.25 * Math.sin(t * 1.6) + p * 0.5;
            glow(1292, 431, 15 + p * 14, '90,220,255', a);
            glow(1318, 431, 15 + p * 14, '90,220,255', a);
            px(1289, 430, 6, 2, '#c8f8ff');
            px(1315, 430, 6, 2, '#c8f8ff');
            for (let i = 0; i < 9 + p * 12; i++) {
                const life = (t * (0.18 + hash(i) * 0.15) + hash(i * 3)) % 1;
                const x = 1278 + hash(i * 7) * 74 + Math.sin(t + i) * 4;
                px(x, 440 - life * 78, 2, 2, `rgba(190,240,255,${(0.7 * Math.sin(life * Math.PI)).toFixed(2)})`);
            }
        },

        skull() {
            const p = power('skull');
            const a = Math.max(p, 0.35 * Math.max(0, Math.sin(t * 0.7)));
            [1116, 1138].forEach(x => {
                glow(x, 94, 9 + p * 14, '255,40,20', a);
                if (a > 0.15) px(x - 1, 93, 3, 3, `rgba(255,${90 + Math.round(p * 100)},60,${Math.min(1, a + 0.2).toFixed(2)})`);
            });
        },

        title() {
            const pos = (t % 9) * 640 - 60; // one glint every nine seconds
            if (pos > 760) return;
            (cells.title || []).forEach(([x, y]) => {
                const d = (x - 386) + (y - 10) * 0.6 - pos;
                if (d > 0 && d < 36) px(x, y, 2, 2, `rgba(255,250,210,${d > 10 && d < 26 ? 0.75 : 0.35})`);
            });
        },

        desk() {
            monitor();
            face();
            waves(cells.wifi, 950, 428, [13, 22]);
            px(911, 484, 5, 3, Math.floor(t * 5) % 3 ? '#d8ff6a' : '#4c6420');
            // Glint on the crystal
            const g = t % 5;
            if (g < 0.5) {
                const s = g < 0.17 || g > 0.33 ? 2 : 4;
                px(792 - s, 484, s * 2 + 2, 2, '#ffffff');
                px(792, 484 - s, 2, s * 2 + 2, '#ffffff');
            }
            glow(735, 460, 105, '0,240,255', 0.1 + 0.05 * Math.sin(t * 1.5) + power('laptop') * 0.2);
        }
    };

    const portalColours = ['#03130e', '#08301a', '#14602a', '#38a834', '#8cf25c'];
    function portal(x0, x1, top, bottom, cx, cy, p) {
        for (let x = x0; x < x1; x += 2) {
            for (let y = Math.round(top(x) / 2) * 2; y < bottom(x); y += 2) {
                const dx = (x - cx) * 1.5, dy = y - cy;
                const r = Math.sqrt(dx * dx + dy * dy);
                const v = Math.sin(Math.atan2(dy, dx) * 2 + r * 0.28 - t * (2 + p * 3))
                    + noise(x / 5 + t, y / 5) * 1.1 - 0.75 + r / 48 + p * 0.6;
                const i = Math.max(0, Math.min(4, Math.floor(v * 1.9 + 1.3)));
                px(x, y, 2, 2, portalColours[i]);
            }
        }
    }

    function torch(x, y, seed) {
        const n = Math.floor(t * 8);
        glow(x, y, 13, '255,140,40', 0.25 + hash(n + seed) * 0.2);
        for (let i = 0; i < 4; i++) {
            const h = hash(n * 3 + i * 11 + seed);
            px(x - 4 + Math.floor(h * 4) * 2, y - 5 + i * 2, 2, 2, h > 0.5 ? '#ffd257' : '#ff7a1e');
        }
    }

    // Wireless arcs lighting up from the inside out
    function waves(list, cx, cy, rings) {
        if (!list) return;
        const lit = [1, 2, 3, 3, 3][Math.floor(t * 3) % 5];
        list.forEach(([x, y]) => {
            const d = Math.hypot(x - cx, y - cy);
            const ring = d < rings[0] ? 0 : d < rings[1] ? 1 : 2;
            px(x, y, 2, 2, ring < lit ? 'rgba(170,255,170,.3)' : 'rgba(6,30,18,.5)');
        });
    }

    const home = [516, 265];
    const sources = [[483, 269], [494, 284], [547, 262], [523, 270], [472, 260]];
    function monitor() {
        const p = power('laptop');
        // Attacks flying across the threat map
        for (let i = 0; i < 2 + Math.round(p * 3); i++) {
            const run = t * 0.55 + i * 0.47;
            const from = sources[Math.floor(hash(Math.floor(run) * 3 + i) * sources.length)];
            const k = run % 1;
            const lift = 6 + Math.abs(from[0] - home[0]) * 0.2;
            for (let n = 0; n < 7; n++) {
                const q = Math.min(1, k * 1.25) - n * 0.045;
                if (q < 0 || k > 0.85) continue;
                px(Math.round(from[0] + (home[0] - from[0]) * q),
                    Math.round(from[1] + (home[1] - from[1]) * q - Math.sin(q * Math.PI) * lift),
                    2, 2, n ? `rgba(255,80,70,${(0.8 - n * 0.11).toFixed(2)})` : '#ffe9a0');
            }
            if (k > 0.8) {
                const r = Math.round((k - 0.8) * 30);
                ctx.strokeStyle = `rgba(255,220,120,${(1 - (k - 0.8) * 5).toFixed(2)})`;
                ctx.strokeRect(toX(home[0] - r) + 0.5, toY(home[1] - r) + 0.5, r * 2 + 1, r * 2 + 1);
            }
        }
        // Alerts list
        for (let i = 0; i < 6; i++) {
            if (hash(i + Math.floor(t * 2) * 7) > 0.6) px(462, 313 + i * 5, 2, 3, '#ff5a6a');
        }
        // Terminal: lines typed at the bottom, then scrolled up
        const speed = 1.1, line = Math.floor(t * speed), typed = (t * speed) % 1;
        const slope = x => -Math.round((x - 507) * 0.14);
        for (let x = 508; x < 562; x += 2) px(x, 303 + slope(x), 2, 32, '#070b2a');
        for (let i = 0; i < 6; i++) {
            const id = line - 5 + i;
            let x = 510;
            const end = 514 + hash(id * 5) * 44;
            const limit = i === 5 ? 510 + (end - 510) * typed : end;
            const colour = hash(id * 17) > 0.85 ? '#ff6b6b' : hash(id * 19) > 0.7 ? '#7fd8ff' : '#7dea6a';
            for (let n = 0; x < limit; n++) {
                const w = 2 + Math.floor(hash(id * 23 + n) * 4) * 2;
                for (let c = x; c < Math.min(x + w, limit); c += 2) px(c, 306 + i * 5 + slope(c), 2, 2, colour);
                x += w + 2;
            }
            if (i === 5 && Math.floor(t * 4) % 2) px(limit, 305 + i * 5 + slope(limit), 2, 3, '#ffffff');
        }
        glow(512, 288, 105, '0,220,255', 0.12 + 0.05 * Math.sin(t * 1.1) + p * 0.2);
    }

    function face() {
        // Look at the pointer, or glance at the monitor now and then
        let gx = 0, gy = 0;
        if (performance.now() < gaze.until) {
            const dx = gaze.x - toX(722), dy = gaze.y - toY(258);
            gx = Math.abs(dx) < 40 ? 0 : Math.sign(dx) * 2;
            gy = Math.abs(dy) < 50 ? 0 : Math.sign(dy) * 2;
        } else if (t % 11 > 8) {
            gx = -2;
            gy = 2;
        }
        const blink = t % 4.3 < 0.17 || (t % 13 > 6 && t % 13 < 6.17);
        if (blink) {
            px(694, 249, 15, 17, '#cf9a78');
            px(733, 249, 24, 17, '#d79a70');
            px(694, 262, 14, 2, '#3a1d16');
            px(735, 262, 20, 2, '#3a1d16');
        } else if (gx || gy) {
            shift(694, 251, 13, 15, gx, gy);
            shift(735, 251, 19, 15, gx, gy);
        }
        if (talking) {
            const m = Math.floor(hash(Math.floor(t * 9)) * 3);
            if (m) {
                px(713, 295, 26, 5, '#ec9060');
                px(717, 294, 18, m === 2 ? 9 : 5, '#2c0b0e');
                px(719, 294, 14, 2, '#f3e6d8');
                if (m === 2) px(720, 300, 12, 3, '#a8423a');
            }
        }
    }

    /* ---------- Loop ---------- */
    function draw() {
        ctx.clearRect(0, 0, layout.w, layout.h);
        for (const name in layout.at) {
            place = layout.at[name];
            effects[name]();
        }
    }

    let last = 0, running = false, onScreen = true, paused = false;
    function frame(now) {
        if (!running) return;
        requestAnimationFrame(frame);
        if (now - last < 1000 / FPS - 4) return;
        const dt = Math.min(0.2, (now - last) / 1000);
        last = now;
        t += dt;
        for (const id in boost) boost[id] = Math.max(0, boost[id] - dt / 2.5);
        draw();
    }

    function update() {
        const go = !!cells && onScreen && !paused && !document.hidden && !calmQuery.matches;
        if (go && !running) {
            running = true;
            requestAnimationFrame(frame);
        } else if (!go) {
            running = false;
        }
        // Reduced motion: the plain artwork, nothing moving on top of it
        if (cells && calmQuery.matches) ctx.clearRect(0, 0, layout.w, layout.h);
    }

    function load() {
        const next = phoneQuery.matches ? PHONE : WIDE;
        if (next === layout) return;
        layout = next;
        cells = null;
        running = false;
        const img = new Image();
        img.onload = () => {
            if (layout !== next) return;
            art = img;
            canvas.width = next.w;
            canvas.height = next.h;
            findCells();
            update();
        };
        img.src = next.src;
    }

    phoneQuery.addEventListener('change', load);
    calmQuery.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    if ('IntersectionObserver' in window) {
        new IntersectionObserver(e => { onScreen = e[e.length - 1].isIntersecting; update(); }).observe(canvas);
    }
    function look(e) {
        const r = canvas.getBoundingClientRect();
        if (!r.width) return;
        gaze = {
            x: (e.clientX - r.left) / r.width * canvas.width,
            y: (e.clientY - r.top) / r.height * canvas.height,
            until: performance.now() + 2500
        };
    }
    window.addEventListener('pointermove', look, { passive: true });
    window.addEventListener('pointerdown', look, { passive: true });

    window.livingRoom = {
        talk(on) { talking = on; },
        react(id) { boost[id] = 1; },
        pause(on) { paused = on; update(); }
    };
    load();
})();
