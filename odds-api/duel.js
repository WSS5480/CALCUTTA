// Oddable HEAD-TO-HEAD (v305, Dec 5 2026): live 1-on-1 games inside a group, played on each member's own phone. Routes POST /duel/<op>.
//   Football Duel = both sides call a play in secret (offense: run / pass / screen / sneak, punt or field goal on 4th; defense: blitz / zone / man / run stuff /
//                   prevent); the matchup table + some luck (odds-api/duelfb.js) sets the yards. 4 quarters x 8 snaps, drives start at the 40, overtime (up to 16 snaps) = next score wins.
//   Poker         = Texas Hold'em, 2 to 8 seats, PLAY CHIPS ONLY (odds-api/duelpk.js). No money: nothing is bought, held, paid or cashed out.
// Same gate as Pickleball (odds-api/local.js handle()): the Groups switches (groups.js onFor), signed in, "time has ended" = 403 {expired}, the caller is a
// member of the group named in `g` (groups.js memberCheck), and a game belongs to the group it was made in.
// Opponents: a member of the group (they accept), any member ("open"), or the Oddable bot (starts at once). Poker: the host starts it; empty seats can be bots.
// Timers are lazy: every read checks the deadline. A football side that has not called in 25 s gets a random call; a poker player who has not acted in 30 s
// checks, or folds when a check is not allowed. Bots act on the server as soon as it is their turn.
// Storage (Supabase oddable_sync through sync.js, 'lock:' prefix keeps rows out of player lists): 'lock:duel:<id>' one row per game, 'lock:duelidx:<group id>'
// the group's last 40 game ids, 'lock:duelrec:<group id>' the group's records (football W-L-T + Oddable rating (Elo, start 1500), poker games / wins /
// chips won). Writes are conditional on `updated` (dbPatchIf), retried on a clash. Records are written once per game (the record row keeps the game ids it counted).
'use strict';
const crypto = require('crypto');
const FB = require('./duelfb');
const PK = require('./duelpk');

const D = {
  S: require('./sync'),
  acct: () => require('./acct'),
  grp: () => require('./groups'),
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  rng: Math.random,
};
const ID = /^[A-Z2-9]{10}$/, GID = /^[A-Z2-9]{10}$/;
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newId = () => { const b = crypto.randomBytes(10); let s = ''; for (let i = 0; i < 10; i++) s += ALPH[b[i] % 32]; return s; };
const ROW = (id) => 'lock:duel:' + id, IDX = (g) => 'lock:duelidx:' + g, REC = (g) => 'lock:duelrec:' + g;
const FB_SNAP_MS = 25000, PK_ACT_MS = 30000, PK_NEXT_MS = 6000, INVITE_MS = 24 * 3600e3, IDLE_MS = 3 * 24 * 3600e3;
const MSG = {
  OFF: 'Groups is not open for this account yet.', LAPSED: 'Your time has ended. Pay to use Groups again.',
  NOT_MEMBER: 'Head-to-Head games are for members of this group', NOT_FOUND: 'Game not found', NOT_IN: 'You are not in this game',
};
const bad = (status, error) => Object.assign(new Error(error), { status });
const clone = (o) => JSON.parse(JSON.stringify(o));
const cleanName = (n) => String(n == null ? '' : n).replace(/[<>"'`\\\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Player';
const send = (res, code, o) => { res.statusCode = code; res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
const body = (req) => new Promise((ok, no) => { let n = 0; const c = []; req.on('data', (d) => { n += d.length; if (n <= 8000) c.push(d); }); req.on('end', () => { if (n > 8000) return no(bad(413, 'Too big')); try { ok(JSON.parse(Buffer.concat(c).toString() || '{}')); } catch (e) { no(bad(400, 'Bad request')); } }); req.on('error', no); });

// ---------- rate limit (per account) ----------
const RL = new Map();
function limited(k, n, ms) { const now = D.now(); let x = RL.get(k); if (!x || now - x.t > ms) { x = { t: now, n: 0 }; RL.set(k, x); if (RL.size > 20000) RL.delete(RL.keys().next().value); } return ++x.n > n; }

// ---------- storage ----------
async function getRow(id) { const r = await D.S.dbGet(id); return r || null; }
async function mutate(rowId, init, fn) {
  for (let i = 0; i < 12; i++) {
    if (i) await D.sleep(5 + Math.random() * Math.min(150, 10 * i));
    let row = await D.S.dbGet(rowId);
    if (!row) { if (!init) throw bad(404, MSG.NOT_FOUND); await D.S.dbPut({ id: rowId, salt: 'x', pinhash: 'x', data: init(), updated: 1 }, true); row = await D.S.dbGet(rowId); if (!row) continue; }
    const data = clone(row.data || {}); const out = await fn(data);
    if (out && out.nochange) return { data, out };
    if (await D.S.dbPatchIf(rowId, row.updated, data, Math.max(D.now(), Number(row.updated || 0) + 1))) return { data, out };
  }
  throw bad(409, 'Busy, try again');
}

// ---------- phone alerts (v305 invites) ----------
// Through My Apps (/api/v1/push/send, the same route the bet alerts use: odds-api/betwatch.js). Only phones that turned Oddable alerts on get one.
// Never blocks the answer: sent after the write, errors only logged. My Apps saying 404 / 405 / 503 pauses alerts for 10 minutes.
let PUSHDOWN = 0;
const pushTag = (s) => String(s).replace(/[^A-Za-z0-9:_-]/g, '').slice(0, 64);
async function alert(gid, pids, title, body, gameId) {
  if (process.env.DUEL_PUSH === '0' || (PUSHDOWN && D.now() - PUSHDOWN < 600e3)) return 0;
  let A; try { A = D.acct(); if (typeof A.ma !== 'function' || (A.maReady && !A.maReady())) return 0; } catch (e) { return 0; }
  let n = 0;
  for (const pid of pids) {
    if (!pid || /^bot:/.test(pid)) continue;
    try {
      const acct = await D.grp().memberAccount(gid, pid); if (!acct) continue;
      const r = await A.ma('/api/v1/push/send', { account: acct, title: String(title).slice(0, 80), body: String(body).replace(/\s+/g, ' ').slice(0, 240), tag: pushTag('duel:' + gameId), url: '/?duel=' + gid + '.' + gameId });
      if (r && (r.status === 404 || r.status === 405 || r.status === 503)) { PUSHDOWN = D.now(); console.log('duel: My Apps cannot send alerts (HTTP ' + r.status + '); paused 10 minutes'); return n; }
      if (r && r.ok && r.j && Number(r.j.sent) > 0) n++;
    } catch (e) { console.error('duel alert:', e.message); }
  }
  return n;
}
const later = (p) => { Promise.resolve(p).catch((e) => console.error('duel alert:', e && e.message)); };

// ---------- the game ----------
// row data: { id, gid, mode, host, status: waiting|live|over|cancelled, created, touched, seats: [{pid, name, bot, ok}], invite: pid|'open'|null,
//   fb: { g, calls: {A, B}, deadline, hist: {A: [], B: []}, last }   (seat 0 = side A, seat 1 = side B)
//   pk: { t: <table>, deadline, next }, result: { winner: pid|null, tie, text, at }, recorded }
const seatOf = (d, pid) => d.seats.findIndex((s) => s.pid === pid);
const side = (i) => (i === 0 ? 'A' : 'B');
const BOT_NAMES = ['Oddable Bot', 'Bot Benny', 'Bot Rosa', 'Bot Chuy', 'Bot Mae', 'Bot Lalo', 'Bot Dot'];

function pkTable(d) { const t = Object.assign(new PK.Table({ rng: D.rng }), d.pk.t); t.rng = D.rng; return t; }
function pkSave(d, t) { const o = {}; Object.keys(t).forEach((k) => { if (k !== 'rng' && typeof t[k] !== 'function') o[k] = t[k]; }); d.pk.t = clone(o); }

function fbStart(d) {
  d.status = 'live';
  d.fb = { g: FB.newGame(D.rng() < 0.5 ? 'A' : 'B'), calls: { A: null, B: null }, deadline: D.now() + FB_SNAP_MS, hist: { A: [], B: [] }, last: null };
  fbBots(d);
}
// roles this snap: offense side calls an offensive play
const fbRole = (d, sd) => (d.fb.g.offense === sd ? 'off' : 'def');
function fbBots(d) {
  [0, 1].forEach((i) => { const s = d.seats[i], sd = side(i); if (s && s.bot && !d.fb.calls[sd]) { const role = fbRole(d, sd); const oppHist = d.fb.hist[side(1 - i)].filter((h) => h.role !== role).map((h) => h.call).slice(-12); d.fb.calls[sd] = FB.botPick(role, d.fb.g, oppHist); } });
}
function fbLegal(d, sd) { return fbRole(d, sd) === 'off' ? FB.legalOffense(d.fb.g) : Object.keys(FB.DEF_PLAYS); }
function fbRandom(d, sd) { const L = fbLegal(d, sd).filter((k) => k !== 'FG' && k !== 'PUNT'); return d.fb.g.down === 4 && fbRole(d, sd) === 'off' ? 'PUNT' : L[Math.floor(D.rng() * L.length)]; }
function fbSnap(d) { // both calls in: run the play
  const g = d.fb.g, o = g.offense, df = FB.other(o), oc = d.fb.calls[o], dc = d.fb.calls[df];
  const r = FB.resolve(g, oc, dc, D.rng);
  d.fb.hist[o].push({ role: 'off', call: oc }); d.fb.hist[df].push({ role: 'def', call: dc });
  ['A', 'B'].forEach((k) => { if (d.fb.hist[k].length > 40) d.fb.hist[k].splice(0, d.fb.hist[k].length - 40); });
  d.fb.last = r; d.fb.calls = { A: null, B: null }; d.fb.deadline = D.now() + FB_SNAP_MS;
  if (g.over) {
    const w = g.winner; d.status = 'over';
    const name = (sd) => d.seats[sd === 'A' ? 0 : 1].name;
    d.result = { winner: w === 'TIE' ? null : d.seats[w === 'A' ? 0 : 1].pid, tie: w === 'TIE', at: D.now(), text: w === 'TIE' ? 'Tie game ' + g.score.A + '-' + g.score.B : name(w) + ' wins ' + Math.max(g.score.A, g.score.B) + '-' + Math.min(g.score.A, g.score.B) };
  } else fbBots(d);
}
// catch up timers / bots. Returns true when something changed.
function tick(d) {
  const now = D.now(); let ch = false;
  if (d.status === 'waiting' && now - d.created > INVITE_MS) { d.status = 'cancelled'; d.result = { winner: null, text: 'Invite expired', at: now }; return true; }
  if (d.status === 'live' && now - (d.touched || d.created) > IDLE_MS) { d.status = 'cancelled'; d.result = { winner: null, text: 'Abandoned (no play for 3 days)', at: now }; return true; }
  if (d.status !== 'live') return false;
  if (d.mode === 'football') {
    for (let guard = 0; guard < 3 && d.status === 'live'; guard++) {
      fbBots(d);
      if (d.fb.calls.A && d.fb.calls.B) { fbSnap(d); ch = true; continue; }
      if (now > d.fb.deadline) { ['A', 'B'].forEach((sd) => { if (!d.fb.calls[sd]) { d.fb.calls[sd] = fbRandom(d, sd); d.fb.auto = (d.fb.auto || 0) + 1; } }); ch = true; continue; }
      break;
    }
    return ch;
  }
  // poker
  const t = pkTable(d);
  for (let guard = 0; guard < 200; guard++) {
    if (t.inHand()) {
      const s = t.seats[t.toAct]; if (!s) break;
      const isBot = d.seats.find((x) => x.pid === s.id && x.bot);
      if (isBot) { const a = t.botAction(s.id) || { action: 'fold' }; try { t.act(s.id, a.action, a.amount); } catch (e) { t.act(s.id, 'fold'); } ch = true; continue; }
      if (now > (d.pk.deadline || 0)) { const L = t.legal(s.id); t.act(s.id, L && L.canCheck ? 'check' : 'fold'); ch = true; d.pk.deadline = now + PK_ACT_MS; continue; }
      break;
    }
    // between hands: a finished hand stays on screen PK_NEXT_MS, then the next one is dealt
    if (t.street === 'showdown' || t.street === 'waiting') {
      const alive = t.seats.filter((s) => s.chips > 0 && !s.leaving);
      const humans = alive.filter((s) => !d.seats.find((x) => x.pid === s.id && x.bot));
      if (alive.length < 2 || !humans.length || d.pk.endAfter) { pkFinish(d, t); ch = true; break; }
      if (t.street === 'waiting') { t.startHand(); d.pk.deadline = now + PK_ACT_MS; ch = true; continue; }
      if (d.pk.nextFor !== t.handNo) { d.pk.nextFor = t.handNo; d.pk.next = now + PK_NEXT_MS; ch = true; break; }
      if (now >= (d.pk.next || 0)) { t.startHand(); d.pk.deadline = now + PK_ACT_MS; ch = true; continue; }
    }
    break;
  }
  pkSave(d, t);
  return ch;
}
function pkFinish(d, t) {
  d.status = 'over';
  const start = t.startChips || 1000;
  const rows = t.seats.map((s) => ({ pid: s.id, name: s.name, chips: s.chips, net: s.chips - start }));
  // a seat that left keeps the chips it had when it left (stored on the game seat)
  d.seats.forEach((x) => { if (!rows.find((r) => r.pid === x.pid) && x.leftWith != null) rows.push({ pid: x.pid, name: x.name, chips: x.leftWith, net: x.leftWith - start }); });
  rows.sort((a, b) => b.chips - a.chips);
  const top = rows[0], tie = rows[1] && rows[1].chips === top.chips;
  d.result = { winner: tie ? null : top.pid, tie, at: D.now(), board: rows, hands: t.handNo, text: tie ? 'Tie at the top with ' + top.chips + ' chips' : top.name + ' wins with ' + top.chips + ' chips after ' + t.handNo + ' hands' };
}

// ---------- views ----------
function view(d, me) {
  const i = seatOf(d, me);
  const o = { id: d.id, mode: d.mode, status: d.status, host: d.host, me, mine: i >= 0, isHost: d.host === me, invite: d.invite, created: d.created, result: d.result || null,
    seats: d.seats.map((s) => ({ pid: s.pid, name: s.name, bot: !!s.bot, ok: !!s.ok })), now: D.now() };
  if (d.mode === 'football' && d.fb) {
    const g = d.fb.g, sd = i >= 0 && i < 2 ? side(i) : null;
    o.fb = { quarter: g.ot ? 'OT' : g.quarter, playsLeft: g.playsLeft, offense: g.offense, ballOn: g.ballOn, down: g.down, toGo: g.toGo, score: g.score, over: g.over,
      situation: FB.situation(g), deadline: d.fb.deadline, last: d.fb.last, log: g.log.slice(-12).reverse(), mySide: sd,
      myRole: sd ? fbRole(d, sd) : null, called: sd ? !!d.fb.calls[sd] : false, myCall: sd ? d.fb.calls[sd] : null, oppCalled: sd ? !!d.fb.calls[FB.other(sd)] : false,
      choices: sd && !g.over ? fbLegal(d, sd) : [], fg: g.down === 4 ? FB.fgChance(100 - g.ballOn + 17) : null };
  }
  if (d.mode === 'poker' && d.pk && d.pk.t) { const t = pkTable(d); o.pk = t.view(me); o.pk.next = d.pk.next || 0; o.pk.deadline = d.pk.deadline || 0; o.pk.startChips = t.startChips; }
  return o;
}
const summary = (d, me) => ({ id: d.id, mode: d.mode, status: d.status, created: d.created, isHost: d.host === me, mine: seatOf(d, me) >= 0,
  invitedMe: d.status === 'waiting' && (d.invite === me || d.invite === 'open') && seatOf(d, me) < 0,
  seats: d.seats.map((s) => ({ name: s.name, bot: !!s.bot })), result: d.result ? { text: d.result.text, winner: d.result.winner } : null,
  score: d.fb ? d.fb.g.score : null });

// ---------- records ----------
function elo(a, b, sa) { const ea = 1 / (1 + Math.pow(10, (b - a) / 400)); return Math.round(a + 32 * (sa - ea)); }
async function record(d) {
  if (d.status !== 'over' || !d.result) return;
  await mutate(REC(d.gid), () => ({ p: {}, done: [] }), (r) => {
    r.p = r.p || {}; r.done = r.done || [];
    if (r.done.includes(d.id)) return { nochange: true };
    r.done.push(d.id); if (r.done.length > 300) r.done.splice(0, r.done.length - 300);
    const P = (s) => (r.p[s.pid] = Object.assign({ name: s.name, fw: 0, fl: 0, ft: 0, elo: 1500, pg: 0, pw: 0, chips: 0, bw: 0, bl: 0 }, r.p[s.pid] || {}, { name: s.name }));
    if (d.mode === 'football') {
      const [a, b] = d.seats, botGame = a.bot || b.bot;
      [a, b].forEach((s) => { if (s.bot) return; const p = P(s), won = d.result.winner === s.pid, tie = d.result.tie;
        if (botGame) { if (won) p.bw++; else if (!tie) p.bl++; return; }
        if (won) p.fw++; else if (tie) p.ft++; else p.fl++; });
      if (!botGame) { const pa = P(a), pb = P(b), sa = d.result.tie ? 0.5 : d.result.winner === a.pid ? 1 : 0; const na = elo(pa.elo, pb.elo, sa), nb = elo(pb.elo, pa.elo, 1 - sa); pa.elo = na; pb.elo = nb; }
    } else {
      const start = (d.pk && d.pk.t && d.pk.t.startChips) || 1000;
      (d.result.board || []).forEach((row) => { const s = d.seats.find((x) => x.pid === row.pid); if (!s || s.bot) return; const p = P(s); p.pg++; if (d.result.winner === s.pid) p.pw++; p.chips += (row.chips - start); });
    }
    return {};
  });
}

// ---------- ops ----------
async function load(id) { if (!ID.test(String(id || ''))) return null; const r = await getRow(ROW(id)); return r && r.data && r.data.id ? r : null; }
async function idxAdd(gid, id) { await mutate(IDX(gid), () => ({ ids: [] }), (x) => { x.ids = (x.ids || []).filter((y) => y !== id); x.ids.unshift(id); x.ids = x.ids.slice(0, 40); return {}; }); }

// change a game: read, tick, apply fn, write. Records a finished game.
async function change(gid, id, fn) {
  const { data } = await mutate(ROW(id), null, async (d) => { if (!d.id || d.gid !== gid) throw bad(404, MSG.NOT_FOUND); const ch = tick(d); const out = fn ? await fn(d) : null; if (!ch && out && out.nochange) return out; if (!(out && out.nochange)) d.touched = D.now(); return {}; });
  if (data.status === 'over' && !data.recorded) { try { await record(data); await mutate(ROW(id), null, (d) => { if (d.recorded) return { nochange: true }; d.recorded = true; return {}; }); } catch (e) { console.error('duel record:', e.message); } }
  return data;
}

async function op(o, b, m, gid) {
  const me = m.pid, myName = cleanName(m.name);
  if (o === 'list') {
    const ix = await getRow(IDX(gid)); const ids = (ix && ix.data && ix.data.ids) || [];
    const rows = await Promise.all(ids.slice(0, 25).map((id) => getRow(ROW(id)).catch(() => null)));
    const games = []; for (const r of rows) { if (!r || !r.data || !r.data.id) continue; const d = clone(r.data); tick(d); if (d.status === 'cancelled' && !(d.seats.some((s) => s.pid === me))) continue; games.push(summary(d, me)); }
    const rec = await getRow(REC(gid)); const P = (rec && rec.data && rec.data.p) || {};
    const board = Object.keys(P).map((pid) => Object.assign({ me: pid === me }, P[pid])).sort((a, b) => b.elo - a.elo || (b.fw - b.fl) - (a.fw - a.fl));
    return { games, board, me: Object.assign({ fw: 0, fl: 0, ft: 0, elo: 1500, pg: 0, pw: 0, chips: 0, bw: 0, bl: 0 }, P[me] || {}), members: await membersOf(gid, me) };
  }
  if (o === 'create') {
    const mode = b.mode === 'poker' ? 'poker' : b.mode === 'football' ? 'football' : null; if (!mode) throw bad(400, 'Pick Football Duel or Poker');
    const id = newId(), now = D.now();
    const d = { id, gid, mode, host: me, status: 'waiting', created: now, touched: now, seats: [{ pid: me, name: myName, ok: true }], invite: null };
    if (mode === 'football') {
      const opp = String(b.opp || '');
      if (opp === 'bot') { d.seats.push({ pid: 'bot:' + id, name: 'Oddable Bot', bot: true, ok: true }); fbStart(d); }
      else if (opp === 'open') d.invite = 'open';
      else { const mem = (await membersOf(gid, me)).find((x) => x.pid === opp); if (!mem) throw bad(400, 'Pick who to play'); d.invite = opp; d.inviteName = mem.name; }
    } else {
      const bots = Math.max(0, Math.min(7, Math.round(Number(b.bots) || 0)));
      const startChips = [500, 1000, 2000, 5000].includes(Number(b.chips)) ? Number(b.chips) : 1000;
      d.invite = 'open'; d.pkOpts = { bots, startChips, handsPerLevel: [5, 10, 15].includes(Number(b.level)) ? Number(b.level) : 10 };
      for (let k = 0; k < bots; k++) d.seats.push({ pid: 'bot:' + id + k, name: BOT_NAMES[k + 1] || 'Bot ' + (k + 1), bot: true, ok: true });
    }
    await mutate(ROW(id), () => d, () => ({ nochange: true }));
    await idxAdd(gid, id);
    if (!b.quiet && d.status === 'waiting') {
      const what = mode === 'football' ? 'challenged you to a Football Duel' : 'opened a poker table (play chips)';
      const to = d.invite === 'open' ? (await membersOf(gid, me)).map((x) => x.pid) : [d.invite];
      later(alert(gid, to, '🏈🃏 ' + myName + ' ' + what, (d.invite === 'open' ? 'In ' : 'Group: ') + (m.group || 'your group') + '. Tap to play.', id).then((n) => { if (n) console.log('duel: invite alert to ' + n + ' phone(s)'); }));
    }
    return { game: view(d, me) };
  }
  const id = String(b.id || ''); if (!ID.test(id)) throw bad(404, MSG.NOT_FOUND);
  if (o === 'get') {
    const r = await load(id); if (!r || r.data.gid !== gid) throw bad(404, MSG.NOT_FOUND);
    const d = clone(r.data);
    if (tick(d)) return { game: view(await change(gid, id, () => ({ nochange: true })), me) }; // a timer or a bot moved: write it
    return { game: view(d, me) };
  }
  let out = null, joinedNote = null;
  const d = await change(gid, id, (d) => {
    const i = seatOf(d, me);
    if (o === 'join') {
      if (d.status !== 'waiting') throw bad(400, 'This game already started');
      if (i >= 0) return { nochange: true };
      if (d.mode === 'football') { if (d.invite !== 'open' && d.invite !== me) throw bad(403, 'This game is for someone else'); d.seats.push({ pid: me, name: myName, ok: true }); d.invite = null; fbStart(d); joinedNote = { to: d.host, text: myName + ' accepted. Game on!' }; return {}; }
      const humans = d.seats.filter((s) => !s.bot).length; if (d.seats.length >= 8) { const bi = d.seats.findIndex((s) => s.bot); if (bi < 0) throw bad(400, 'The table is full (8 seats)'); d.seats.splice(bi, 1); }
      if (humans >= 8) throw bad(400, 'The table is full (8 seats)');
      d.seats.push({ pid: me, name: myName, ok: true }); joinedNote = { to: d.host, text: myName + ' sat down at your poker table.' }; return {};
    }
    if (o === 'decline') { if (d.status !== 'waiting' || d.invite !== me) throw bad(400, 'Nothing to decline'); d.status = 'cancelled'; d.result = { winner: null, text: myName + ' declined', at: D.now() }; return {}; }
    if (o === 'cancel') { if (d.host !== me) throw bad(403, 'Only the player who made the game can cancel it'); if (d.status !== 'waiting') throw bad(400, 'The game already started: use Resign / Leave'); d.status = 'cancelled'; d.result = { winner: null, text: 'Cancelled', at: D.now() }; return {}; }
    if (o === 'start') { // poker: host starts the table
      if (d.mode !== 'poker') throw bad(400, 'Football starts when your opponent joins');
      if (d.host !== me) throw bad(403, 'Only the host starts the table'); if (d.status !== 'waiting') return { nochange: true };
      if (d.seats.length < 2) throw bad(400, 'Add a bot or wait for someone to sit down');
      const t = new PK.Table({ rng: D.rng, startChips: d.pkOpts.startChips, handsPerLevel: d.pkOpts.handsPerLevel });
      d.seats.forEach((s) => t.sit(s.pid, s.name, !!s.bot)); t.startHand();
      d.pk = { t: null, deadline: D.now() + PK_ACT_MS, next: 0 }; pkSave(d, t); d.status = 'live'; d.invite = null; tick(d); return {};
    }
    if (o === 'addbot') { // poker host, before the start
      if (d.mode !== 'poker' || d.host !== me || d.status !== 'waiting') throw bad(400, 'Bots are added before the table starts');
      if (d.seats.length >= 8) throw bad(400, 'The table is full (8 seats)');
      const k = d.seats.filter((s) => s.bot).length; d.seats.push({ pid: 'bot:' + d.id + 'x' + D.now().toString(36).slice(-4), name: BOT_NAMES[(k % 6) + 1], bot: true, ok: true }); return {};
    }
    if (i < 0) throw bad(403, MSG.NOT_IN);
    if (o === 'call') {
      if (d.mode !== 'football' || d.status !== 'live') throw bad(400, 'No play to call right now');
      const sd = side(i), play = String(b.play || '');
      if (Number(b.n) && Number(b.n) !== d.fb.g.playNo + 1) throw bad(409, 'That snap is over: here is the next one');
      if (d.fb.calls[sd]) return { nochange: true };
      if (!fbLegal(d, sd).includes(play)) throw bad(400, 'Pick one of the plays shown');
      d.fb.calls[sd] = play; tick(d); return {};
    }
    if (o === 'act') {
      if (d.mode !== 'poker' || d.status !== 'live') throw bad(400, 'No hand right now');
      const t = pkTable(d); const L = t.legal(me); if (!L) throw bad(409, 'Not your turn');
      const a = String(b.action || ''); if (!['fold', 'check', 'call', 'raise', 'allin'].includes(a)) throw bad(400, 'Pick fold, check, call or raise');
      t.act(me, a, b.amount); d.pk.deadline = D.now() + PK_ACT_MS; pkSave(d, t); tick(d); return {};
    }
    if (o === 'resign' || o === 'leave') {
      if (d.status === 'waiting') { if (d.host === me) { d.status = 'cancelled'; d.result = { winner: null, text: 'Cancelled', at: D.now() }; } else d.seats.splice(i, 1); return {}; }
      if (d.status !== 'live') return { nochange: true };
      if (d.mode === 'football') { const w = d.seats[1 - i]; d.status = 'over'; d.result = { winner: w.pid, tie: false, at: D.now(), resigned: me, text: myName + ' resigned. ' + w.name + ' wins.' }; return {}; }
      const t = pkTable(d); const s = t.seats.find((x) => x.id === me); d.seats[i].leftWith = s ? s.chips : 0; t.leave(me); pkSave(d, t); tick(d); return {};
    }
    if (o === 'end') { // poker host ends the table after this hand
      if (d.mode !== 'poker' || d.host !== me || d.status !== 'live') throw bad(400, 'Only the host can end a live table');
      d.pk.endAfter = true; const t = pkTable(d); if (!t.inHand()) { pkFinish(d, t); pkSave(d, t); } return {};
    }
    if (o === 'rematch') return { nochange: true };
    throw bad(404, 'Not found');
  });
  if (o === 'rematch') { // a new game with the same people (football: the same two; bot games start at once)
    if (d.status !== 'over' && d.status !== 'cancelled') throw bad(400, 'Finish this game first');
    const other = d.seats.find((s) => s.pid !== me);
    return op('create', d.mode === 'football' ? { mode: 'football', opp: other && other.bot ? 'bot' : other ? other.pid : 'open' } : { mode: 'poker', bots: d.seats.filter((s) => s.bot).length, chips: d.pkOpts && d.pkOpts.startChips }, m, gid);
  }
  if (joinedNote) later(alert(gid, [joinedNote.to], '🏈🃏 Head-to-Head', joinedNote.text + ' Tap to open.', id));
  out = { game: view(d, me) };
  return out;
}

async function membersOf(gid, me) { // names + member ids of the group (never an account id / phone)
  try { const G = D.grp(); if (typeof G.memberList === 'function') return (await G.memberList(gid)).filter((x) => x.pid !== me).map((x) => ({ pid: x.pid, name: cleanName(x.name) })); } catch (e) {}
  return [];
}

const signedIn = (req) => { try { return D.acct().who(req) || null; } catch (e) { return null; } };
const allowed = (e) => { try { return !!D.grp().onFor(e); } catch (er) { return false; } };
// v305 launch switch: Head-to-Head is for the owner and GROUPS_TESTERS only until DUEL_PUBLIC=1 is set on ODDABLE (the way Groups launched).
const PUBLIC = () => process.env.DUEL_PUBLIC === '1';
function duelOn(e) { if (PUBLIC()) return true; if (!e) return false;
  try { if (e === 'owner' || D.acct().isOwnerPhone(e)) return true; const T = String(process.env.GROUPS_TESTERS || '').split(',').map((x) => x.trim().toLowerCase()); return T.includes(require('./limits').keyOf(e)); } catch (er) { return false; } }
async function lapsed(e) { try { const L = require('./local'); return L._lapsed ? await L._lapsed(e) : false; } catch (er) { return false; } }

// v310 invite pop-up: every invite for me across my groups, for the in-app pop-up (pics/index.html inviteCheck). No group in the call: the account's own
// group list (groups.myGroupIds), each checked with memberCheck. Head-to-Head: waiting games where I am invited (by name, or "anyone"). The Betters Club:
// games open to join that I am not in (when its switch is on for me). Names, group names and game ids only.
async function invites(e) {
  const G = D.grp(), ids = typeof G.myGroupIds === 'function' ? await G.myGroupIds(e) : [], out = [], now = D.now();
  let bankOk = false; try { bankOk = require('./bank').bankOn(e); } catch (er) {}
  for (const gid of ids.slice(-30)) {
    let m = null; try { m = await G.memberCheck(gid, e); } catch (er) {} if (!m) continue;
    const ix = await D.S.dbGet(IDX(gid)).catch(() => null);
    for (const id of ((ix && ix.data && ix.data.ids) || []).slice(0, 10)) {
      const r = await D.S.dbGet(ROW(id)).catch(() => null); const d = r && r.data; if (!d || !d.id) continue; const c = clone(d); tick(c);
      if (c.status === 'waiting' && seatOf(c, m.pid) < 0 && (c.invite === m.pid || c.invite === 'open')) out.push({ kind: 'duel', mode: c.mode, gid, group: cleanName(m.group || ''), id: c.id, from: cleanName((c.seats[0] || {}).name), at: c.created, direct: c.invite === m.pid });
    }
    if (bankOk) { try { const bx = await D.S.dbGet('lock:bankidx:' + gid); for (const id of ((bx && bx.data && bx.data.ids) || []).slice(0, 5)) { const r = await D.S.dbGet('lock:bank:' + id); const c = r && r.data; if (!c || !c.id || c.deleted || c.final) continue;
      if (!c.players.some((p) => p.pid === m.pid) && now < Date.parse(c.end + 'T23:59:00-06:00')) out.push({ kind: 'bank', gid, group: cleanName(m.group || ''), id: c.id, name: cleanName(c.name, 30), from: cleanName((c.players[0] || {}).name), buyin: c.buyin, bankroll: c.bankroll, at: c.created }); } } catch (er) {} }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 10);
}

async function handle(req, res) {
  const path = req.url.split('?')[0]; if (path !== '/duel' && !path.startsWith('/duel/')) return false;
  const o = path.slice(6), e = signedIn(req);
  if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', 'content-type, x-token'); res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS'); res.statusCode = 204; res.end(); return true; }
  if (!allowed(e)) { req.resume(); send(res, 403, { error: MSG.OFF, off: true }); return true; }
  if (o === 'invites') { // the pop-up: Head-to-Head invites only when its switch is on for me, Betters Club games only when that one is
    req.resume(); if (!e) { send(res, 401, { error: 'Sign in' }); return true; } if (await lapsed(e)) { send(res, 200, { invites: [] }); return true; }
    if (limited('di|' + e, 120, 600e3)) { send(res, 429, { error: 'Too many tries. Wait a few minutes.' }); return true; }
    try { const L = await invites(e); send(res, 200, { invites: duelOn(e) ? L : L.filter((x) => x.kind !== 'duel') }); } catch (er) { console.error('duel invites:', er.message); send(res, 200, { invites: [] }); } return true; }
  if (!duelOn(e)) { req.resume(); send(res, 403, { error: 'Head-to-Head is coming soon.', off: true, soon: true }); return true; }
  if (await lapsed(e)) { req.resume(); send(res, 403, { error: MSG.LAPSED, expired: true }); return true; }
  if (req.method !== 'POST') { req.resume(); send(res, 405, { error: 'POST only' }); return true; }
  try {
    if (!e) throw bad(401, 'Sign in to use Groups');
    const b = await body(req); if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad(400, 'Bad request');
    const gid = String(b.g || ''); if (!GID.test(gid)) throw bad(404, 'Group not found');
    if (limited('d|' + e, 900, 600e3)) throw bad(429, 'Too many tries. Wait a few minutes.');
    if (!['list', 'create', 'get', 'join', 'decline', 'cancel', 'start', 'addbot', 'call', 'act', 'resign', 'leave', 'end', 'rematch'].includes(o)) throw bad(404, 'Not found');
    const m = await D.grp().memberCheck(gid, e); if (!m) throw bad(403, MSG.NOT_MEMBER);
    send(res, 200, await op(o, b, m, gid));
  } catch (er) { if (!er.status) console.error('duel:', er.message); send(res, er.status || 500, { error: er.status ? er.message : 'Head-to-Head error, try again' }); }
  return true;
}

module.exports = { handle, duelOn, _deps: D, _tick: tick, _view: view, _reset: () => RL.clear(), FB_SNAP_MS, PK_ACT_MS };
