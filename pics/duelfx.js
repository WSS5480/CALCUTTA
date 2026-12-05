// Oddable Football Duel FIELD + REPLAY (v307, Dec 5 2026). Loaded by pics/duel.js (duelfx.js?v=<same tag>), never on its own.
// Owner (5:42 PM CT): "Add players on the field and some video action shot at the end of every play."
// One SVG that stays alive between repaints (duel.js re-attaches it after every paint): a top-down field with yard lines, end zones (team names),
// goal posts, the line of scrimmage and the first-down line, and 22 players (offense in the offense side's colour, numbers on the jerseys).
// After every snap it plays a 4-second "action replay" of what the server decided (offense call, defense call, kind, yards from the play log entry):
// formation -> snap -> the play (run lanes, pass arcs with the ball's height, sacks, picks, punts, kicks) -> pursuit and the tackle, with a camera that
// follows the ball and zooms in, slow motion on the decisive moment, TV letterbox bars, a REPLAY tag, and a big call at the end (TOUCHDOWN!, SACKED!...).
// Tap the field to skip. Nothing here decides anything: the result is the server's; this file only draws it.
(function () {
  const NS = 'http://www.w3.org/2000/svg', W = 120, H = 53.3, C = H / 2, VH = 67.5; // VH: the picture is 16:9 (120 x 67.5); the field is 53.3 deep inside it
  const COL = { A: ['#8b5cf6', '#fff', '#4c1d95'], B: ['#f59e0b', '#111', '#92400e'] };
  const mk = (tag, at, parent) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (parent) parent.appendChild(e); return e; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (u) => u * u * (3 - 2 * u);
  const KF = (pts) => (t) => { if (t <= pts[0][0]) return [pts[0][1], pts[0][2]]; for (let i = 1; i < pts.length; i++) { const [t1, x1, y1] = pts[i], [t0, x0, y0] = pts[i - 1]; if (t <= t1) { const e = ease((t - t0) / ((t1 - t0) || 1)); return [x0 + (x1 - x0) * e, y0 + (y1 - y0) * e]; } } const l = pts[pts.length - 1]; return [l[1], l[2]]; };
  // formation, [dx behind(-)/past(+) the line, y]. Offense: C LG RG LT RT TE QB RB WR1 WR2 SLOT. Defense: 4 DL, 3 LB, 2 CB, 2 S.
  const OS = [[-0.8, C], [-0.9, C - 2], [-0.9, C + 2], [-1, C - 4], [-1, C + 4], [-1, C + 6.5], [-1.8, C], [-6.5, C], [-1, C - 20], [-1, C + 20], [-1.5, C - 13]];
  const DS = [[1.2, C - 4.5], [1.2, C - 1.5], [1.2, C + 1.5], [1.2, C + 4.5], [5, C - 6], [5, C], [5, C + 6], [7, C - 20], [7, C + 20], [13, C - 9], [13, C + 9]];
  const ONUM = [55, 66, 71, 74, 77, 88, 12, 28, 81, 11, 17], DNUM = [91, 93, 97, 99, 54, 52, 58, 24, 21, 32, 41];

  let svg = null, cam = null, P = null, ball = null, shadow = null, los = null, fd = null, cap = null, capT = null, capS = null, bars = null, tag = null, ezA = null, ezB = null, fieldG = null;
  let raf = 0, anim = null, lastN = -1, lastSeen = null, names = ['', ''];

  function build() {
    svg = mk('svg', { viewBox: '0 0 ' + W + ' ' + VH, preserveAspectRatio: 'xMidYMid meet', class: 'dfxsvg', role: 'img', 'aria-label': 'Football field' });
    const defs = mk('defs', {}, svg);
    const gr = mk('linearGradient', { id: 'dfxgr', x1: 0, y1: 0, x2: 0, y2: 1 }, defs); mk('stop', { offset: 0, 'stop-color': '#2f8f4e' }, gr); mk('stop', { offset: 1, 'stop-color': '#1e6b37' }, gr);
    const sh = mk('radialGradient', { id: 'dfxsh' }, defs); mk('stop', { offset: 0, 'stop-color': '#000', 'stop-opacity': '.45' }, sh); mk('stop', { offset: 1, 'stop-color': '#000', 'stop-opacity': '0' }, sh);
    cam = mk('g', {}, svg);
    fieldG = mk('g', {}, cam);
    mk('rect', { x: -40, y: -20, width: W + 80, height: H + 40, fill: '#174d2a' }, fieldG); // sideline area
    mk('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#dfxgr)' }, fieldG);
    for (let i = 0; i < 20; i++) mk('rect', { x: 10 + i * 5, y: 0, width: 5, height: H, fill: i % 2 ? '#ffffff08' : '#00000010' }, fieldG);
    ezA = mk('rect', { x: 0, y: 0, width: 10, height: H, fill: COL.A[2] }, fieldG); ezB = mk('rect', { x: 110, y: 0, width: 10, height: H, fill: COL.B[2] }, fieldG);
    names = [mk('text', { x: 5, y: C, 'font-size': 4.2, 'font-weight': 900, fill: '#fff', 'text-anchor': 'middle', 'dominant-baseline': 'middle', transform: 'rotate(-90 5 ' + C + ')', 'letter-spacing': 1 }, fieldG), mk('text', { x: 115, y: C, 'font-size': 4.2, 'font-weight': 900, fill: '#fff', 'text-anchor': 'middle', 'dominant-baseline': 'middle', transform: 'rotate(90 115 ' + C + ')', 'letter-spacing': 1 }, fieldG)];
    for (let y = 0; y <= 100; y += 5) { const x = 10 + y; mk('line', { x1: x, y1: 0, x2: x, y2: H, stroke: '#ffffffcc', 'stroke-width': y % 50 === 0 ? 0.5 : y % 10 === 0 ? 0.35 : 0.2 }, fieldG);
      if (y % 10 === 0 && y > 0 && y < 100) { const n = String(y > 50 ? 100 - y : y); mk('text', { x, y: 7, 'font-size': 3.6, fill: '#ffffffbb', 'text-anchor': 'middle', 'font-weight': 700 }, fieldG).textContent = n; mk('text', { x, y: H - 4.5, 'font-size': 3.6, fill: '#ffffffbb', 'text-anchor': 'middle', 'font-weight': 700, transform: 'rotate(180 ' + x + ' ' + (H - 5.7) + ')' }, fieldG).textContent = n; } }
    for (let y = 1; y < 100; y++) { const x = 10 + y; [[1, 1.8], [H - 1.8, H - 1], [C - 6.2, C - 5.4], [C + 5.4, C + 6.2]].forEach(([a, b]) => mk('line', { x1: x, y1: a, x2: x, y2: b, stroke: '#ffffff88', 'stroke-width': 0.15 }, fieldG)); }
    mk('rect', { x: 0, y: 0, width: W, height: H, fill: 'none', stroke: '#fff', 'stroke-width': 0.6 }, fieldG);
    [0, W].forEach((x) => { const d = x ? 1 : -1; mk('line', { x1: x, y1: C - 3, x2: x, y2: C + 3, stroke: '#facc15', 'stroke-width': 0.6 }, fieldG); mk('line', { x1: x, y1: C - 3, x2: x + d * 2.5, y2: C - 3.6, stroke: '#facc15', 'stroke-width': 0.45 }, fieldG); mk('line', { x1: x, y1: C + 3, x2: x + d * 2.5, y2: C + 3.6, stroke: '#facc15', 'stroke-width': 0.45 }, fieldG); });
    los = mk('line', { x1: 0, y1: 0, x2: 0, y2: H, stroke: '#60a5fa', 'stroke-width': 0.45, opacity: 0.9 }, cam);
    fd = mk('line', { x1: 0, y1: 0, x2: 0, y2: H, stroke: '#facc15', 'stroke-width': 0.5, opacity: 0.95 }, cam);
    const pg = mk('g', {}, cam); P = [];
    for (let i = 0; i < 22; i++) { const g = mk('g', {}, pg); const s = mk('ellipse', { cx: 0.35, cy: 0.5, rx: 1.35, ry: 1.0, fill: 'url(#dfxsh)' }, g); const b = mk('circle', { r: 1.35, 'stroke-width': 0.25 }, g); const h = mk('circle', { r: 0.72, cx: 0, cy: 0, opacity: 0.85 }, g); const t = mk('text', { y: 0.48, 'font-size': 1.3, 'font-weight': 900, 'text-anchor': 'middle' }, g); P.push({ g, b, h, t, s, x: 0, y: 0 }); }
    shadow = mk('ellipse', { rx: 0.7, ry: 0.4, fill: '#0008' }, cam);
    ball = mk('ellipse', { rx: 0.75, ry: 0.45, fill: '#7c3f1d', stroke: '#fff', 'stroke-width': 0.12 }, cam);
    bars = [mk('rect', { x: 0, y: 0, width: W, height: 0, fill: '#000' }, svg), mk('rect', { x: 0, y: VH, width: W, height: 0, fill: '#000' }, svg)];
    tag = mk('g', { opacity: 0 }, svg); mk('rect', { x: 2, y: 2, width: 15, height: 4.4, rx: 1, fill: '#000a' }, tag); mk('circle', { cx: 4.4, cy: 4.2, r: 1, fill: '#ef4444' }, tag); mk('text', { x: 6.2, y: 5.4, 'font-size': 3, 'font-weight': 900, fill: '#fff' }, tag).textContent = 'REPLAY';
    cap = mk('g', { opacity: 0 }, svg);
    capT = mk('text', { x: W / 2, y: VH / 2, 'font-size': 10, 'font-weight': 900, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#fff', stroke: '#000', 'stroke-width': 0.9, 'paint-order': 'stroke', 'font-style': 'italic', 'letter-spacing': 0.3 }, cap);
    capS = mk('text', { x: W / 2, y: VH / 2 + 8.5, 'font-size': 3.6, 'font-weight': 800, 'text-anchor': 'middle', fill: '#fde68a', stroke: '#000', 'stroke-width': 0.5, 'paint-order': 'stroke' }, cap);
    svg.addEventListener('click', () => { if (anim) anim.skip = true; });
  }

  // ---------- drawing helpers ----------
  let FR = { offA: true, los: 25 };
  const X = (dx) => 10 + (FR.offA ? FR.los + dx : 100 - (FR.los + dx));
  function setTeams(a, b) { names[0].textContent = String(a || '').toUpperCase().slice(0, 12); names[1].textContent = String(b || '').toUpperCase().slice(0, 12); }
  function colourPlayers(offSide) {
    const o = COL[offSide], d = COL[offSide === 'A' ? 'B' : 'A'];
    P.forEach((p, i) => { const c = i < 11 ? o : d; p.b.setAttribute('fill', c[0]); p.b.setAttribute('stroke', c[2]); p.h.setAttribute('fill', c[2]); p.t.setAttribute('fill', c[1]); p.t.textContent = String(i < 11 ? ONUM[i] : DNUM[i - 11]); });
  }
  function place(i, dx, y, ring) { const p = P[i]; p.x = X(dx); p.y = y; p.g.setAttribute('transform', 'translate(' + p.x.toFixed(2) + ' ' + y.toFixed(2) + ')'); p.b.setAttribute('stroke-width', ring ? 0.55 : 0.25); if (ring) p.b.setAttribute('stroke', '#fde047'); }
  function drawBall(dx, y, h) { const x = X(dx), s = 1 + h / 9; ball.setAttribute('cx', x.toFixed(2)); ball.setAttribute('cy', (y - h * 0.55).toFixed(2)); ball.setAttribute('rx', (0.75 * s).toFixed(2)); ball.setAttribute('ry', (0.45 * s).toFixed(2)); shadow.setAttribute('cx', (x + h * 0.25).toFixed(2)); shadow.setAttribute('cy', (y + 0.3).toFixed(2)); shadow.setAttribute('opacity', clamp(1 - h / 14, 0.25, 1)); return x; }
  function camera(cx, cy, w) { w = clamp(w, 30, W); const h = w * (VH / W), s = W / w; const vx = clamp(cx - w / 2, -4, W + 4 - w), vy = h >= H + 4 ? (H - h) / 2 : clamp(cy - h / 2, -2, H + 2 - h); cam.setAttribute('transform', 'scale(' + s.toFixed(3) + ') translate(' + (-vx).toFixed(2) + ' ' + (-vy).toFixed(2) + ')'); }
  function lines(losDx, toGo) { const lx = X(0); los.setAttribute('x1', lx); los.setAttribute('x2', lx); const f = X(toGo); fd.setAttribute('x1', f); fd.setAttribute('x2', f); fd.setAttribute('opacity', toGo > 0 && FR.los + toGo < 100 ? 0.95 : 0); }

  // still picture: both teams lined up at the current spot
  function formation(fb) {
    FR = { offA: fb.offense === 'A', los: fb.ballOn }; colourPlayers(fb.offense);
    const kick = fb.down === 4 && fb.myRole && false;
    OS.forEach((p, i) => place(i, p[0], p[1])); DS.forEach((p, i) => place(11 + i, p[0], p[1]));
    drawBall(0.4, C, 0); lines(0, fb.toGo); camera(X(4), C, 92); cap.setAttribute('opacity', 0); tag.setAttribute('opacity', 0); bars[0].setAttribute('height', 0); bars[1].setAttribute('y', VH); bars[1].setAttribute('height', 0);
    return kick;
  }

  // ---------- the replay ----------
  function buildPlay(L, offName, defName) {
    const oc = L.offCall, dc = L.defCall, k = L.kind, before = L.before || { ballOn: 25, down: 1, toGo: 10 };
    const toGoal = 100 - before.ballOn, rnd = (a) => (Math.sin(L.n * 12.9898 + a * 78.233) * 43758.5453) % 1;
    let Y = L.yards || 0; if (k === 'td') Y = toGoal + 2.5; if (k === 'safety') Y = -before.ballOn - 1.5;
    const O = OS.map((p) => KF([[0, p[0], p[1]]])), Dd = DS.map((p) => KF([[0, p[0], p[1]]]));
    let carrier = 7, ballFn = null, catchT = 0.5, cap1 = '', cap2 = L.text || '', tacklers = true, slowAt = 0.55, focusEnd = null, catcherIsD = -1;
    const isPass = oc === 'SHORT' || oc === 'DEEP' || oc === 'SCREEN';
    // offensive line blocks; WRs release
    for (let i = 0; i < 6; i++) O[i] = KF([[0, OS[i][0], OS[i][1]], [0.3, OS[i][0] + (isPass ? -1.2 : 1.4), OS[i][1]], [0.9, OS[i][0] + (isPass ? -1 : 2.2), OS[i][1] + (i % 2 ? 0.6 : -0.6)]]);
    const wr = (i, depth, yEnd) => KF([[0, OS[i][0], OS[i][1]], [0.35, depth * 0.6, OS[i][1]], [0.65, depth, yEnd], [0.95, depth + 2, yEnd]]);
    O[8] = wr(8, isPass ? 14 : 6, C - 18); O[9] = wr(9, isPass ? 12 : 6, C + 18); O[10] = wr(10, isPass ? 8 : 5, C - 11);
    // QB
    const qbDrop = KF([[0, -1.8, C], [0.08, -2.2, C], [0.32, -6.5, C], [0.95, -6.5, C]]);
    O[6] = isPass ? qbDrop : KF([[0, -1.8, C], [0.12, -3.2, C], [0.25, -3.4, C - 1], [0.95, -3.4, C - 2.5]]);
    // DEFENSE by call
    const blitz = dc === 'BLITZ', stuff = dc === 'RUN_STUFF', prevent = dc === 'PREVENT', zone = dc === 'ZONE', man = dc === 'MAN';
    for (let i = 0; i < 4; i++) Dd[i] = KF([[0, DS[i][0], DS[i][1]], [0.3, isPass ? -2.2 : 0.2, DS[i][1] * 0.85 + C * 0.15], [0.9, isPass ? -3.5 : 0.4, DS[i][1] * 0.7 + C * 0.3]]);
    for (let i = 4; i < 7; i++) Dd[i] = blitz ? KF([[0, DS[i][0], DS[i][1]], [0.42, -4.5, C + (i - 5) * 1.5]]) : stuff ? KF([[0, DS[i][0], DS[i][1]], [0.35, 1.5, DS[i][1] * 0.6 + C * 0.4]]) : KF([[0, DS[i][0], DS[i][1]], [0.4, zone ? 8 : prevent ? 10 : 6, DS[i][1]]]);
    Dd[7] = man ? KF([[0, DS[7][0], DS[7][1]], [0.35, 9, C - 18.5], [0.65, 15, C - 17.5]]) : KF([[0, DS[7][0], DS[7][1]], [0.4, prevent ? 18 : zone ? 11 : 8, C - 17]]);
    Dd[8] = man ? KF([[0, DS[8][0], DS[8][1]], [0.35, 8, C + 18.5], [0.65, 13, C + 17.5]]) : KF([[0, DS[8][0], DS[8][1]], [0.4, prevent ? 18 : zone ? 11 : 8, C + 17]]);
    Dd[9] = KF([[0, DS[9][0], DS[9][1]], [0.45, prevent ? 26 : 15, C - 8]]); Dd[10] = KF([[0, DS[10][0], DS[10][1]], [0.45, prevent ? 26 : 15, C + 8]]);
    const snapTo = (pf) => (t) => { const q = pf(0.08); return t < 0.08 ? [0.4 + (q[0] - 0.4) * (t / 0.08), C, 0] : null; };
    // OFFENSE by call
    const jit = (rnd(1) - 0.5) * 4;
    if (oc === 'PUNT') {
      const net = (/Punt, (\d+)/.exec(L.text || '') || [0, 40])[1] * 1, land = Math.min(net, toGoal + 8);
      carrier = 7; O[7] = KF([[0, -12, C], [0.95, -12, C]]); O[6] = KF([[0, -1.8, C - 1.5], [0.95, 3, C - 1.5]]);
      Dd[9] = KF([[0, 13, C - 8], [0.45, land, C], [0.95, land, C]]); Dd[10] = KF([[0, 13, C + 8], [0.6, land - 3, C + 3]]);
      for (let i = 0; i < 4; i++) Dd[i] = KF([[0, DS[i][0], DS[i][1]], [0.35, -4, DS[i][1]]]);
      ballFn = (t) => { if (t < 0.16) return [0.4 + (-12 - 0.4) * (t / 0.16), C, 0]; if (t < 0.22) return [-12, C, 0.5]; const u = clamp((t - 0.22) / 0.5, 0, 1); return [-12 + (land + 12) * u, C, Math.sin(Math.PI * u) * 16]; };
      cap1 = 'PUNT'; cap2 = net + ' yards'; tacklers = false; slowAt = 0.7; focusEnd = [land, C];
      return { O, Dd, ballFn, carrier: -1, cap1, cap2, tacklers, slowAt, focusEnd, kind: k };
    }
    if (oc === 'FG') {
      const good = /GOOD!/.test(L.text || ''), post = toGoal + 10, yEnd = good ? C : C + (rnd(2) > 0.5 ? 6 : -6);
      O[6] = KF([[0, -7, C - 0.8], [0.95, -7, C - 0.8]]); O[7] = KF([[0, -9.5, C - 2.5], [0.18, -7.6, C - 1.2], [0.95, -7.2, C - 0.9]]);
      for (let i = 0; i < 4; i++) Dd[i] = KF([[0, DS[i][0], DS[i][1]], [0.3, -2.5, DS[i][1] * 0.8 + C * 0.2]]);
      ballFn = (t) => { if (t < 0.12) return [0.4 + (-7 - 0.4) * (t / 0.12), C - 0.6, 0]; if (t < 0.2) return [-7, C - 0.8, 0]; const u = clamp((t - 0.2) / 0.55, 0, 1); return [-7 + (post + 7) * u, C - 0.8 + (yEnd - C + 0.8) * u, Math.sin(Math.PI * u * 0.85) * 14]; };
      cap1 = good ? "IT'S GOOD!" : 'NO GOOD'; cap2 = (/(\d+)-yard/.exec(L.text || '') || [0, ''])[1] + '-yard field goal'; tacklers = false; slowAt = 0.62; focusEnd = [post, C];
      return { O, Dd, ballFn, carrier: -1, cap1, cap2, tacklers, slowAt, focusEnd, kind: k };
    }
    if (oc === 'RUN_IN' || oc === 'RUN_OUT' || oc === 'SNEAK') {
      if (oc === 'SNEAK') { carrier = 6; O[6] = KF([[0, -1.8, C], [0.1, -1.4, C], [0.5, Math.min(Y, 1), C], [0.85, Y, C + 0.5]]); O[7] = KF([[0, -6.5, C], [0.4, -1, C], [0.9, Y - 1, C - 1]]); }
      else if (oc === 'RUN_IN') { carrier = 7; O[7] = KF([[0, -6.5, C], [0.22, -3.3, C - 0.5], [0.42, 0.5, C + jit * 0.5], [0.88, Y, C + jit]]); }
      else { carrier = 7; O[7] = KF([[0, -6.5, C], [0.24, -4, C + 5], [0.46, -0.5, C + 12], [0.88, Y, C + 14 + jit]]); }
      if (k === 'turnover') { const cp = O[carrier](0.5); cap1 = 'FUMBLE!'; Dd[5] = KF([[0, DS[5][0], DS[5][1]], [0.48, cp[0] + 1, cp[1] + 0.5], [0.6, cp[0] + 0.5, cp[1] + 2], [0.95, cp[0] - 4, cp[1] + 3]]); ballFn = (t) => { const c = O[carrier](Math.min(t, 0.5)); if (t < 0.5) return t < 0.22 && carrier === 7 ? [O[6](t)[0], O[6](t)[1], 0] : [c[0], c[1], 0]; const u = clamp((t - 0.5) / 0.12, 0, 1); if (u < 1) return [c[0] + u * 0.6, c[1] + u * 2, Math.sin(Math.PI * u) * 3]; const d = Dd[5](t); return [d[0], d[1], 0]; }; tacklers = false; catcherIsD = 5; slowAt = 0.5; }
    } else if (isPass) {
      const targetI = oc === 'SHORT' ? 10 : oc === 'DEEP' ? 8 : 7, depth = oc === 'SHORT' ? 7 : oc === 'DEEP' ? 26 : -3;
      catchT = oc === 'SHORT' ? 0.55 : oc === 'DEEP' ? 0.7 : 0.45;
      const throwT = oc === 'SCREEN' ? 0.32 : 0.4, catchDx = k === 'play' || k === 'td' || k === 'downs' ? (oc === 'SCREEN' ? -3 : Math.max(oc === 'DEEP' ? 12 : 3, Math.min(Y, depth + (oc === 'DEEP' ? 6 : 2)))) : depth, ty = oc === 'SHORT' ? C - 7 : oc === 'DEEP' ? C - 13 : C + 8;
      if (oc === 'SCREEN') O[7] = KF([[0, -6.5, C], [0.3, -4.5, C + 6], [catchT, catchDx, ty], [0.9, Y, ty + 6]]);
      else { const t0 = OS[targetI]; O[targetI] = KF([[0, t0[0], t0[1]], [catchT * 0.55, catchDx * 0.55, t0[1]], [catchT, catchDx, ty], [0.9, Math.max(Y, catchDx), ty + 2.5]]); }
      carrier = targetI;
      if (k === 'sack') { cap1 = 'SACKED!'; carrier = 6; const sacker = blitz ? 5 : 1; O[6] = KF([[0, -1.8, C], [0.32, -6.5, C], [0.46, -6.8, C + 0.4], [0.62, Y, C + 1.2]]); Dd[sacker] = KF([[0, DS[sacker][0], DS[sacker][1]], [0.44, -5.8, C + 0.6], [0.62, Y + 0.6, C + 1.6]]); ballFn = (t) => { const q = t < 0.08 ? [0.4 + (-2.2 - 0.4) * (t / 0.08), C] : O[6](t); return [q[0], q[1], 0.6]; }; slowAt = 0.44; }
      else {
        const tp = (t) => O[targetI](t);
        if (k === 'incomplete') { cap1 = 'INCOMPLETE'; tacklers = false; const land = [depth + 1.5, ty + 1]; ballFn = (t) => { if (t < 0.08) return [0.4 + (-2.2 - 0.4) * (t / 0.08), C, 0]; if (t < throwT) { const q = O[6](t); return [q[0], q[1], 1.5]; } const u = clamp((t - throwT) / (catchT - throwT + 0.05), 0, 1), q = O[6](throwT); if (u < 1) return [q[0] + (land[0] - q[0]) * u, q[1] + (land[1] - q[1]) * u, 1.5 + Math.sin(Math.PI * u) * (oc === 'DEEP' ? 11 : 4.5)]; const b = clamp((t - catchT - 0.05) / 0.12, 0, 1); return [land[0] + b * 1.5, land[1] + b * 0.5, Math.sin(Math.PI * b) * 1.2]; }; slowAt = catchT; }
        else if (k === 'turnover') { cap1 = 'INTERCEPTED!'; tacklers = false; const di = oc === 'DEEP' ? 9 : 7; const pick = [depth + 0.5, ty]; Dd[di] = KF([[0, DS[di][0], DS[di][1]], [catchT, pick[0], pick[1]], [0.95, pick[0] - 12, pick[1] + 4]]); catcherIsD = di; ballFn = (t) => { if (t < 0.08) return [0.4 + (-2.2 - 0.4) * (t / 0.08), C, 0]; if (t < throwT) { const q = O[6](t); return [q[0], q[1], 1.5]; } if (t < catchT) { const u = (t - throwT) / (catchT - throwT), q = O[6](throwT); return [q[0] + (pick[0] - q[0]) * u, q[1] + (pick[1] - q[1]) * u, 1.5 + Math.sin(Math.PI * u) * (oc === 'DEEP' ? 11 : 4.5)]; } const d = Dd[di](t); return [d[0], d[1], 0.8]; }; slowAt = catchT; }
        else { ballFn = (t) => { if (t < 0.08) return [0.4 + (-2.2 - 0.4) * (t / 0.08), C, 0]; if (t < throwT) { const q = O[6](t); return [q[0], q[1], 1.5]; } if (t < catchT) { const u = (t - throwT) / (catchT - throwT), q = O[6](throwT), c = tp(catchT); return [q[0] + (c[0] - q[0]) * u, q[1] + (c[1] - q[1]) * u, 1.5 + Math.sin(Math.PI * u) * (oc === 'DEEP' ? 11 : oc === 'SCREEN' ? 1.5 : 4.5)]; } const c = tp(t); return [c[0], c[1], 0.8]; }; slowAt = catchT; }
      }
    }
    if (!ballFn) ballFn = (t) => { if (t < 0.08) return [0.4 + (-2.2 - 0.4) * (t / 0.08), C, 0]; if (carrier === 7 && t < 0.22) { const q = O[6](t); return [q[0], q[1], 0.6]; } const c = O[carrier](t); return [c[0], c[1], 0.7]; };
    if (!cap1) cap1 = k === 'td' ? 'TOUCHDOWN!' : k === 'safety' ? 'SAFETY!' : k === 'downs' ? 'STOPPED!' : /First down/.test(L.text || '') ? 'FIRST DOWN!' : /BIG PLAY/.test(L.text || '') ? 'BIG PLAY!' : Y > 0 ? 'GAIN OF ' + Y : Y < 0 ? 'LOSS OF ' + (-Y) : 'NO GAIN';
    if (k === 'td') { tacklers = 'miss'; slowAt = 0.8; }
    return { O, Dd, ballFn, carrier, cap1, cap2, tacklers, slowAt, focusEnd, kind: k, catcherIsD };
  }

  function frame(sp, t) {
    // positions
    const cp = sp.carrier >= 0 ? sp.O[sp.carrier](t) : null;
    for (let i = 0; i < 11; i++) { const p = sp.O[i](t); place(i, p[0], p[1], i === sp.carrier && t > 0.2); }
    for (let i = 0; i < 11; i++) {
      let p = sp.Dd[i](t);
      if (cp && sp.tacklers && i !== sp.catcherIsD && t > 0.45) { const k = clamp((t - 0.45) / 0.45, 0, 1) * (sp.tacklers === 'miss' ? 0.55 : i < 4 || i === 9 || i === 10 ? 0.75 : 0.95); const ang = i * 0.57, r = 1.6 + (i % 4) * 0.9; const tx = cp[0] + Math.cos(ang) * r, ty = cp[1] + Math.sin(ang) * r; p = [p[0] + (tx - p[0]) * k, p[1] + (ty - p[1]) * k]; }
      place(11 + i, p[0], p[1], i === sp.catcherIsD && t > 0.5);
    }
    const b = sp.ballFn(t), bx = drawBall(b[0], b[1], b[2] || 0);
    // camera: wide at the snap, tight on the ball after, tighter on the freeze
    const focus = sp.focusEnd && t > 0.6 ? [X(sp.focusEnd[0]) * clamp((t - 0.6) / 0.3, 0, 1) + bx * (1 - clamp((t - 0.6) / 0.3, 0, 1)), sp.focusEnd[1]] : [bx, b[1]];
    const w = t < 0.15 ? 80 : t < 0.5 ? 80 - (t - 0.15) / 0.35 * 26 : t < 0.9 ? 54 - (t - 0.5) / 0.4 * 10 : 44;
    camera(focus[0] + (FR.offA ? 4 : -4) * (1 - t), focus[1], w);
  }

  function play(L, fb, offName, defName, done) {
    stop();
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    FR = { offA: L.offense === 'A', los: (L.before || {}).ballOn || 25 }; colourPlayers(L.offense);
    lines(0, (L.before || {}).toGo || 10);
    const sp = buildPlay(L, offName, defName);
    const DUR = 4200, HOLD = 1700; let clock = 0, lastT = performance.now();
    anim = { skip: false };
    tag.setAttribute('opacity', 1);
    const step = (now) => {
      const dt = clamp(now - lastT, 0, 64); lastT = now;
      let p = clock / DUR; // slow motion around the decisive moment
      const slow = Math.abs(p - sp.slowAt) < 0.08 ? 0.35 : 1;
      clock += dt * slow; if (anim.skip || reduce) clock = DUR + HOLD;
      p = clamp(clock / DUR, 0, 1);
      const barH = clock < DUR + HOLD - 300 ? Math.min(6, clock / 40) : Math.max(0, 6 - (clock - (DUR + HOLD - 300)) / 50);
      bars[0].setAttribute('height', barH); bars[1].setAttribute('y', VH - barH); bars[1].setAttribute('height', barH);
      frame(sp, p);
      if (p >= 0.9) { const u = clamp((p - 0.9) / 0.06, 0, 1); cap.setAttribute('opacity', u); capT.textContent = sp.cap1; capS.textContent = sp.cap2.length > 60 ? sp.cap2.slice(0, 58) + '…' : sp.cap2; capT.setAttribute('font-size', (sp.cap1.length > 11 ? 8 : 10) * (1.25 - 0.25 * u)); }
      if (clock < DUR + HOLD) raf = requestAnimationFrame(step);
      else { raf = 0; anim = null; tag.setAttribute('opacity', 0); setTimeout(() => { if (!anim && done) done(); }, 50); }
    };
    raf = requestAnimationFrame(step);
  }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; anim = null; }

  // duel.js calls mount(container, game) after every paint
  function mount(box, g) {
    if (!box || !g || !g.fb) return;
    if (!svg) build();
    if (svg.parentNode !== box) box.appendChild(svg);
    const f = g.fb, A = g.seats[0] || {}, B = g.seats[1] || {};
    setTeams(A.name, B.name);
    const key = g.id + ':' + (f.last ? f.last.n : 0);
    if (anim) return; // a replay is running: leave it
    if (lastSeen !== g.id) { lastSeen = g.id; lastN = f.last ? f.last.n : 0; formation(f); return; } // first look at this game: the field as it is now
    if (f.last && f.last.n !== lastN) { lastN = f.last.n; const on = f.last.offense === 'A' ? A.name : B.name, dn = f.last.offense === 'A' ? B.name : A.name; play(f.last, f, on, dn, () => { const gg = window.__duelG && window.__duelG(); if (gg && gg.fb && gg.id === g.id) formation(gg.fb); }); return; }
    if (!raf) formation(f);
  }
  function replay(g) { if (!svg || !g || !g.fb || !g.fb.last) return; const f = g.fb, A = g.seats[0] || {}, B = g.seats[1] || {}; play(f.last, f, '', '', () => { const gg = window.__duelG && window.__duelG(); if (gg && gg.fb) formation(gg.fb); }); }
  window.OddDuelFx = { mount, replay, busy: () => !!anim, stop };
})();
