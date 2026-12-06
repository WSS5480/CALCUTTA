// Oddable BANKROLL CHALLENGE (v308, Dec 5 2026): a group betting game. Routes POST /bank/<op>.
// Owner (5:52 PM CT): "a betting app game where the group can pick their bets spread or pick using real pay odds. Real pay amounts. Winner makes the
// most money wins the lion's share of the pot. Maybe a second and third payout ... New game adds to all time so over a season they are the grand winner."
// Owner's answers (6:05 PM CT): the commissioner sets the bankroll; a pick can be a bet the player really placed but does not have to be; buy-in paid
// OUTSIDE the app (Oddable shows the pot and who is owed what, like the Calcutta); the commissioner picks the payout split and the game length.
//
// HOW IT WORKS
//   The commissioner makes a game: name, leagues (NFL / college football by default), first and last day (Chicago time), bankroll (play $ per player),
//   buy-in (0 = bragging rights), payout split (winner-takes-all, 70/30, 60/30/10, 50/30/20, 70/20/10), optional commissioner take (0-10%).
//   Members join until the first day starts. Picks: spread, moneyline or total on any game of those leagues in the window, at the REAL sportsbook line and
//   price ESPN shows for that game (ESPN scoreboard odds, the same source odds-api/grade.js reads), locked at the moment of the pick. A pick closes at
//   kickoff. Stake <= the money the player has free (bankroll + settled results - money on open picks). Others' picks stay hidden until their game starts.
//   Results come from ESPN final scores (grade.js day()); a win pays at the price taken (+150 on $100 = +$150), a push / a cancelled game returns the stake.
//   The game is FINAL once its last day is over and every pick is graded (or 48 h after the last day: what is still open is returned). Most money wins:
//   places 1-2-3 get the pot by the split (ties share their places' money). Every final game adds to the group's SEASON board (pot money won and net,
//   bankroll profit, places), so over a season someone is the grand winner.
// NO MONEY MOVES THROUGH ODDABLE: the bankroll is play money; the buy-in and payouts are settled between the members (the commissioner ticks who paid).
// Gate: the Groups switches + signed in + ended account = 403 {expired} + member of the group (as odds-api/duel.js), and the launch switch BANK_PUBLIC
// (unset = the owner and GROUPS_TESTERS only).
// Storage: 'lock:bank:<id>' one row per game, 'lock:bankidx:<group id>' the group's last 30 game ids, 'lock:bankseason:<group id>' the season board.
'use strict';
const crypto = require('crypto');
const D = {
  S: require('./sync'), acct: () => require('./acct'), grp: () => require('./groups'), grade: () => require('./grade'),
  now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  day: (lg, d, ctx) => require('./grade').day(lg, d, ctx || {}), // ESPN games of one league on one day (Chicago date), with odds and scores
};
const ID = /^[A-Z2-9]{10}$/, GID = /^[A-Z2-9]{10}$/, DAY = 864e5;
const LGS = { nfl: 'NFL', ncaaf: 'College football', nba: 'NBA', ncaab: 'College basketball', nhl: 'NHL', mlb: 'MLB' };
const SPLITS = { '100': [100], '70/30': [70, 30], '60/30/10': [60, 30, 10], '50/30/20': [50, 30, 20], '70/20/10': [70, 20, 10] };
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newId = (n) => { const b = crypto.randomBytes(n || 10); let s = ''; for (let i = 0; i < (n || 10); i++) s += ALPH[b[i] % 32]; return s; };
const ROW = (id) => 'lock:bank:' + id, IDX = (g) => 'lock:bankidx:' + g, SEA = (g) => 'lock:bankseason:' + g;
const bad = (status, error) => Object.assign(new Error(error), { status });
const clone = (o) => JSON.parse(JSON.stringify(o));
const r2 = (x) => Math.round(Number(x || 0) * 100) / 100;
const cleanName = (n, max) => String(n == null ? '' : n).replace(/[<>"'`\\\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max || 24);
const chiDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(ms));
const okDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
const addDay = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);
function chiStart(day) { for (const off of ['-05:00', '-06:00']) { const t = Date.parse(day + 'T00:00:00' + off); if (chiDay(t) === day && chiDay(t - 1) !== day) return t; } return Date.parse(day + 'T06:00:00Z'); }
const chiEnd = (day) => chiStart(addDay(day, 1)) - 1;
const seasonOf = (day) => { const y = +day.slice(0, 4), m = +day.slice(5, 7); return String(m <= 2 ? y - 1 : y); }; // football style: Jan / Feb games belong to the season that began the year before
const GRADE_AFTER = 75 * 60e3; // v309: a bet is checked against ESPN from 75 minutes after kickoff and settles the moment ESPN marks the game final (was 2.5 h)
const mult = (price) => (price > 0 ? price / 100 : 100 / -price); // profit per $1 at American odds
const send = (res, code, o) => { res.statusCode = code; res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
const body = (req) => new Promise((ok, no) => { let n = 0; const c = []; req.on('data', (d) => { n += d.length; if (n <= 8000) c.push(d); }); req.on('end', () => { if (n > 8000) return no(bad(413, 'Too big')); try { ok(JSON.parse(Buffer.concat(c).toString() || '{}')); } catch (e) { no(bad(400, 'Bad request')); } }); req.on('error', no); });
const RL = new Map();
function limited(k, n, ms) { const now = D.now(); let x = RL.get(k); if (!x || now - x.t > ms) { x = { t: now, n: 0 }; RL.set(k, x); if (RL.size > 20000) RL.delete(RL.keys().next().value); } return ++x.n > n; }

async function mutate(rowId, init, fn) {
  for (let i = 0; i < 12; i++) {
    if (i) await D.sleep(5 + Math.random() * Math.min(150, 10 * i));
    let row = await D.S.dbGet(rowId);
    if (!row) { if (!init) throw bad(404, 'Game not found'); await D.S.dbPut({ id: rowId, salt: 'x', pinhash: 'x', data: init(), updated: 1 }, true); row = await D.S.dbGet(rowId); if (!row) continue; }
    const data = clone(row.data || {}); const out = await fn(data);
    if (out && out.nochange) return { data, out };
    if (await D.S.dbPatchIf(rowId, row.updated, data, Math.max(D.now(), Number(row.updated || 0) + 1))) return { data, out };
  }
  throw bad(409, 'Busy, try again');
}

// ---------- the slate: games with real lines ----------
// one ESPN game -> what a phone needs (no ids it does not need, no scores before the start)
function lineOf(g) {
  const o = g.odds || {}, L = {};
  if (o.ml && o.ml.home && o.ml.away) L.ml = { home: o.ml.home, away: o.ml.away };
  if (o.sp && o.sp.home != null) L.sp = { home: o.sp.home, away: -o.sp.home, ph: o.sp.ph || -110, pa: o.sp.pa || -110 };
  if (o.ou && o.ou.line) L.ou = { line: o.ou.line, over: o.ou.over || -110, under: o.ou.under || -110 };
  return L;
}
const teamOf = (s) => ({ abbr: s.abbr, name: s.short || s.name || s.abbr });
async function slate(c, day, ctx) {
  const out = [];
  for (const lg of c.leagues) {
    let games = []; try { games = await D.day(lg, day, ctx); } catch (e) { games = []; }
    for (const g of games) { if (g.off) continue; const L = lineOf(g); out.push({ lg, gid: g.id, start: g.start, home: teamOf(g.home), away: teamOf(g.away), lines: L, open: g.start > D.now() && g.state === 'pre' && Object.keys(L).length > 0, state: g.state, score: g.state !== 'pre' ? { home: g.home.score, away: g.away.score } : null, done: !!g.done }); }
  }
  return out.sort((a, b) => a.start - b.start);
}
// the price / line of one bet, read from ESPN now (never from the phone)
function priceOf(L, mkt, side) {
  if (mkt === 'ml' && L.ml && (side === 'home' || side === 'away')) return { price: L.ml[side], line: null };
  if (mkt === 'sp' && L.sp && (side === 'home' || side === 'away')) return { price: side === 'home' ? L.sp.ph : L.sp.pa, line: L.sp[side] };
  if (mkt === 'ou' && L.ou && (side === 'over' || side === 'under')) return { price: L.ou[side], line: L.ou.line };
  return null;
}
// win / loss / push of one pick from a final ESPN game
function judge(p, g) {
  if (!g) return '';
  if (g.off && g.canc) return 'push';
  if (!g.done || g.home.score == null || g.away.score == null) return '';
  const h = g.home.score, a = g.away.score;
  if (p.mkt === 'ml') return h === a ? 'push' : (h > a) === (p.side === 'home') ? 'win' : 'loss';
  if (p.mkt === 'sp') { const m = p.side === 'home' ? h + p.line - a : a + p.line - h; return m === 0 ? 'push' : m > 0 ? 'win' : 'loss'; }
  if (p.mkt === 'ou') { const t = h + a; return t === p.line ? 'push' : (t > p.line) === (p.side === 'over') ? 'win' : 'loss'; }
  return '';
}
const plOf = (p) => (p.res === 'win' ? r2(p.stake * (p.wm != null ? p.wm : mult(p.price))) : p.res === 'loss' ? -p.stake : 0); // wm: a parlay's profit per $1 once its pushed legs are dropped
const decOf = (price) => 1 + mult(price);
const amOf = (dec) => (dec >= 2 ? Math.round((dec - 1) * 100) : Math.round(-100 / (dec - 1)));
const legsOf = (p) => (p.legs && p.legs.length ? p.legs : [p]);
const gamesOf = (p) => legsOf(p).length; // owner (6:19 PM CT): "Can parlay but counts as game count": every leg of a parlay counts as one game bet
function money(c, pid) { // bankroll now for one player
  const P = c.picks.filter((p) => p.pid === pid), settled = P.filter((p) => p.res), open = P.filter((p) => !p.res);
  const pl = r2(settled.reduce((t, p) => t + plOf(p), 0)), atRisk = r2(open.reduce((t, p) => t + p.stake, 0));
  const w = settled.filter((p) => p.res === 'win').length, l = settled.filter((p) => p.res === 'loss').length, pu = settled.filter((p) => p.res === 'push').length;
  const games = P.reduce((t, p) => t + gamesOf(p), 0);
  return { bank: r2(c.bankroll + pl), free: r2(c.bankroll + pl - atRisk), pl, atRisk, w, l, pu, n: P.length, games, need: Math.max(0, (c.minGames || 0) - games) };
}

// grade open picks whose game should be over. Returns true when something changed.
async function grade(c) {
  const now = D.now(), todo = c.picks.filter((p) => !p.res && legsOf(p).some((l) => !l.res && now > l.start + GRADE_AFTER)); if (!todo.length) return false;
  let ch = false; const ctx = { budget: 12 }, cache = new Map();
  const gamesFor = async (lg, d) => { const k = lg + '|' + d; if (!cache.has(k)) { let g = []; for (const dd of [d, addDay(d, 1), addDay(d, -1)]) { try { g = g.concat(await D.day(lg, dd, ctx)); } catch (e) {} } cache.set(k, g); } return cache.get(k); };
  for (const p of todo) {
    for (const l of legsOf(p)) { if (l.res || now <= l.start + GRADE_AFTER) continue; const g = (await gamesFor(l.lg, chiDay(l.start))).find((x) => x.id === l.gid); let res = judge(l, g); if (!res && now > l.start + 4 * DAY) res = 'push'; if (res) { l.res = res; ch = true; } }
    if (!p.legs) { if (p.res) { p.pl = plOf(p); p.at = now; } continue; }
    const L = p.legs; if (L.some((l) => l.res === 'loss')) { p.res = 'loss'; } else if (L.every((l) => l.res)) { const live = L.filter((l) => l.res === 'win'); if (!live.length) p.res = 'push'; else { p.res = 'win'; p.wm = live.reduce((t, l) => t * decOf(l.price), 1) - 1; } }
    if (p.res) { p.pl = plOf(p); p.at = now; ch = true; }
  }
  return ch;
}
// ---------- v309: live "if it ended now" ----------
// For every open pick whose game is on, the result if the game ended this minute (from ESPN's live score). Only finals ever settle anything.
function judgeNow(l, g) { if (!g || g.state !== 'in' || g.home.score == null || g.away.score == null) return ''; return judge(l, Object.assign({}, g, { done: true, off: false })); }
async function liveOf(c) { // -> { picks: {pickId: {st, legs: [...]}}, games: {lg|gid: {h, a, state}} }
  const now = D.now(), open = c.picks.filter((p) => !p.res && legsOf(p).some((l) => !l.res && l.start <= now)); const out = { picks: {}, games: {} }; if (!open.length) return out;
  const ctx = { budget: 6 }, cache = new Map();
  const gamesFor = async (lg, d) => { const k = lg + '|' + d; if (!cache.has(k)) { let g = []; try { g = await D.day(lg, d, ctx); } catch (e) {} cache.set(k, g); } return cache.get(k); };
  for (const p of open) {
    const legs = [];
    for (const l of legsOf(p)) { let st = l.res || '';
      if (!st && l.start <= now) { const g = (await gamesFor(l.lg, chiDay(l.start))).find((x) => x.id === l.gid); if (g) { out.games[l.lg + '|' + l.gid] = { h: g.home.score, a: g.away.score, state: g.state }; st = g.done ? judge(l, g) || '' : judgeNow(l, g); if (st && !g.done) st = 'n' + st; } } // 'nwin' / 'nloss' / 'npush' = as it stands now
      legs.push(st); }
    const base = legs.map((x) => x.replace(/^n/, ''));
    let st = '';
    if (!p.legs) st = legs[0];
    else if (base.includes('loss')) st = legs.some((x) => x === 'loss') ? 'loss' : 'nloss';
    else if (base.every((x) => x)) { const w = base.filter((x) => x === 'win'); st = w.length ? (legs.some((x) => /^n/.test(x)) ? 'nwin' : 'win') : 'npush'; }
    else if (base.some((x) => x)) st = 'alive'; // parlay legs still to play, none losing
    out.picks[p.id] = { st, legs };
  }
  return out;
}
function livePl(c, p, L) { const x = L.picks[p.id]; if (!x || !x.st) return 0; const s = x.st.replace(/^n/, '');
  if (s === 'loss') return -p.stake; if (s !== 'win') return 0;
  if (!p.legs) return r2(p.stake * mult(p.price));
  const wins = p.legs.filter((l, i) => (x.legs[i] || '').replace(/^n/, '') === 'win'); return r2(p.stake * (wins.reduce((t, l) => t * decOf(l.price), 1) - 1)); }
function standings(c) {
  const rows = c.players.map((pl) => Object.assign({ pid: pl.pid, name: pl.name, paid: !!(c.paid || {})[pl.pid] }, money(c, pl.pid)));
  rows.sort((a, b) => b.bank - a.bank || b.w - a.w || a.name.localeCompare(b.name));
  // places with ties: same bankroll = same place
  let place = 0; rows.forEach((r, i) => { if (i === 0 || r.bank !== rows[i - 1].bank) place = i + 1; r.place = place; });
  // pot payouts (ties share the money of the places they cover)
  const pot = r2(c.buyin * c.players.length), take = r2(pot * (c.take || 0) / 100), pool = r2(pot - take), pct = SPLITS[c.split] || [100];
  const money0 = pct.map((x) => r2(pool * x / 100));
  rows.forEach((r) => { r.payout = 0; }); const Q = rows.filter((r) => !r.need); // only players who bet the minimum number of games share the pot
  let qp = 0; Q.forEach((r, i) => { if (i === 0 || r.bank !== Q[i - 1].bank) qp = i + 1; r.qplace = qp; });
  const byPlace = {}; Q.forEach((r) => { (byPlace[r.qplace] = byPlace[r.qplace] || []).push(r); });
  Object.keys(byPlace).forEach((pl) => { const grp = byPlace[pl], first = +pl - 1, cover = money0.slice(first, first + grp.length).reduce((t, x) => t + x, 0); grp.forEach((r) => { r.payout = r2(cover / grp.length); }); });
  // places that nobody fills (fewer players than paid places) roll up to the winner(s)
  const unpaid = r2(money0.slice(Q.length).reduce((t, x) => t + x, 0)); if (unpaid && byPlace[1]) byPlace[1].forEach((r) => { r.payout = r2(r.payout + unpaid / byPlace[1].length); });
  return { rows, pot, take, pool, pct };
}

// ---------- views ----------
function view(c, me, slateArr, L) {
  const now = D.now(), st = standings(c), mine = c.players.some((p) => p.pid === me);
  const startT = chiStart(c.start), endT = chiEnd(c.end);
  const show = (p) => p.pid === me || now >= p.start; // a pick is hidden from the others until its game starts
  return { id: c.id, name: c.name, leagues: c.leagues, leagueNames: c.leagues.map((l) => LGS[l]), start: c.start, end: c.end, bankroll: c.bankroll, buyin: c.buyin, split: c.split, take: c.take || 0,
    status: c.final ? 'final' : now < startT ? 'upcoming' : now <= endT ? 'live' : 'grading', joinOpen: !c.final && now <= endT, minGames: c.minGames || 0, mine, isComm: c.comm === me, me,
    board: st.rows, pot: st.pot, takeAmt: st.take, pool: st.pool, pct: st.pct, my: mine ? money(c, me) : null,
    picks: c.picks.filter(show).map((p) => ({ id: p.id, pid: p.pid, name: (c.players.find((x) => x.pid === p.pid) || {}).name || '', lg: p.lg, start: p.start, home: p.home, away: p.away, mkt: p.mkt, side: p.side, line: p.line, price: p.price, legs: p.legs ? p.legs.map((l) => ({ lg: l.lg, start: l.start, home: l.home, away: l.away, mkt: l.mkt, side: l.side, line: l.line, price: l.price, res: l.res || '' })) : undefined, stake: p.stake, toWin: r2(p.stake * mult(p.price)), real: !!p.real, res: p.res || '', pl: p.res ? plOf(p) : null, mine: p.pid === me })),
    hidden: c.picks.filter((p) => !show(p)).length, final: c.final || null, slate: slateArr || undefined, now, live: liveView(c, me, L, show) };
}
function liveView(c, me, L, show) {
  if (!L || !Object.keys(L.picks).length) return null;
  const rows = c.players.map((pl) => { const m = money(c, pl.pid); const extra = r2(c.picks.filter((p) => p.pid === pl.pid && !p.res).reduce((t, p) => t + livePl(c, p, L), 0)); return { pid: pl.pid, name: pl.name, bank: m.bank, liveBank: r2(m.bank + extra), swing: extra }; });
  rows.sort((a, b) => b.liveBank - a.liveBank || a.name.localeCompare(b.name));
  const picks = {}; c.picks.forEach((p) => { if (L.picks[p.id] && show(p)) picks[p.id] = Object.assign({ pl: livePl(c, p, L) }, L.picks[p.id]); });
  return { rows, picks, games: L.games, leader: rows[0] ? rows[0].pid : null };
}
const summary = (c, me) => { const st = standings(c), now = D.now(), r = st.rows.find((x) => x.pid === me);
  return { id: c.id, name: c.name, start: c.start, end: c.end, status: c.final ? 'final' : now < chiStart(c.start) ? 'upcoming' : now <= chiEnd(c.end) ? 'live' : 'grading', players: c.players.length, mine: !!r, myPlace: r ? r.place : null, myBank: r ? r.bank : null, pot: st.pot, leader: st.rows[0] ? { name: st.rows[0].name, bank: st.rows[0].bank } : null, buyin: c.buyin, joinOpen: !c.final && now <= chiEnd(c.end) }; };

// ---------- v309: group alerts (My Apps /api/v1/push/send, like the bet alerts and Head-to-Head) ----------
// Every player of the game with Oddable alerts on: the live lead changes (at most once every 20 minutes per game), a big win cashes (>= $100 and >= 10% of the
// bankroll), the game is final (who won, who gets paid). BANK_PUSH=0 turns them off; My Apps 404 / 405 / 503 pauses them 10 minutes. Never blocks an answer.
let PUSHDOWN = 0;
async function alert(c, title, text) {
  if (process.env.BANK_PUSH === '0' || (PUSHDOWN && D.now() - PUSHDOWN < 600e3)) return 0;
  let A; try { A = D.acct(); if (typeof A.ma !== 'function' || (A.maReady && !A.maReady())) return 0; } catch (e) { return 0; }
  let n = 0;
  for (const pl of c.players) {
    try { const acct = await D.grp().memberAccount(c.gid, pl.pid); if (!acct) continue;
      const r = await A.ma('/api/v1/push/send', { account: acct, title: String(title).slice(0, 80), body: String(text).replace(/\s+/g, ' ').slice(0, 240), tag: ('bank:' + c.id).slice(0, 64), url: '/?bank=' + c.gid + '.' + c.id });
      if (r && (r.status === 404 || r.status === 405 || r.status === 503)) { PUSHDOWN = D.now(); return n; } if (r && r.ok && r.j && Number(r.j.sent) > 0) n++; } catch (e) { console.error('bank alert:', e.message); }
  }
  return n;
}
const later = (p) => { Promise.resolve(p).catch((e) => console.error('bank alert:', e && e.message)); };
const money$ = (n) => '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const nameOf = (c, pid) => (c.players.find((x) => x.pid === pid) || {}).name || 'Someone';
const pickWords = (p) => (p.legs ? p.legs.length + '-leg parlay' : p.mkt === 'ml' ? (p.side === 'home' ? p.home : p.away).name + ' to win' : p.mkt === 'sp' ? (p.side === 'home' ? p.home : p.away).name + ' ' + (p.line > 0 ? '+' : '') + p.line : (p.side === 'over' ? 'Over ' : 'Under ') + p.line) + ' (' + (p.price > 0 ? '+' : '') + p.price + ')';
// after a write: tell the group about big cashes and a final result, once each (marks kept on the game row)
async function announce(gid, id, c) {
  const big = c.picks.filter((p) => p.res === 'win' && p.pl >= Math.max(100, c.bankroll * 0.1) && !(c.told || {})[p.id]);
  const fin = c.final && !c.toldFinal;
  if (!big.length && !fin) return;
  await mutate(ROW(id), null, (x) => { x.told = x.told || {}; big.forEach((p) => { x.told[p.id] = 1; }); if (fin) x.toldFinal = true; return {}; });
  big.forEach((p) => later(alert(c, '💰 ' + nameOf(c, p.pid) + ' cashed ' + money$(p.pl), pickWords(p) + ' hit in ' + c.name + '. Tap for the board.')));
  if (fin) { const w = c.final.rows.filter((r) => r.place === 1), paid = c.final.rows.filter((r) => r.payout > 0);
    later(alert(c, '🏆 ' + w.map((r) => r.name).join(' & ') + (w.length > 1 ? ' tie for ' : ' wins ') + c.name, 'Final bankroll ' + money$(w[0] ? w[0].bank : 0) + '.' + (paid.length ? ' Payouts: ' + paid.map((r) => r.name + ' ' + money$(r.payout)).join(', ') + '.' : '') + ' Added to the season board.')); }
}
async function leaderCheck(gid, id, c, L) { // the live leader changed and the last lead alert is 20+ minutes old: tell the group
  const lv = liveView(c, '', L, () => true); if (!lv || !lv.rows.length || c.final) return; const top = lv.rows[0], second = lv.rows[1];
  if (second && second.liveBank === top.liveBank) return; if (top.pid === c.liveLeader) return; if (D.now() - (c.leaderAt || 0) < 20 * 60e3) return;
  let ok = false; await mutate(ROW(id), null, (x) => { if (x.liveLeader === top.pid || D.now() - (x.leaderAt || 0) < 20 * 60e3) return { nochange: true }; x.liveLeader = top.pid; x.leaderAt = D.now(); ok = true; return {}; });
  if (ok && c.liveLeader !== undefined) later(alert(c, '👑 ' + top.name + ' takes the live lead', c.name + ': ' + money$(top.liveBank) + ' if it ended now. Tap to watch.'));
}

// ---------- the season board ----------
async function toSeason(c) {
  const st = standings(c), season = seasonOf(c.start);
  await mutate(SEA(c.gid), () => ({ s: {}, done: [] }), (x) => {
    x.s = x.s || {}; x.done = x.done || []; if (x.done.includes(c.id)) return { nochange: true };
    x.done.push(c.id); if (x.done.length > 400) x.done.splice(0, x.done.length - 400);
    const S = (x.s[season] = x.s[season] || { p: {}, games: [] });
    S.games.unshift({ id: c.id, name: c.name, end: c.end, winner: (st.rows.filter((r) => r.place === 1).map((r) => r.name).join(' & ')) || '', pot: st.pot }); S.games = S.games.slice(0, 60);
    st.rows.forEach((r) => { const p = (S.p[r.pid] = Object.assign({ name: r.name, won: 0, net: 0, profit: 0, games: 0, first: 0, second: 0, third: 0, w: 0, l: 0, pu: 0 }, S.p[r.pid] || {}, { name: r.name }));
      p.games++; p.won = r2(p.won + (r.payout || 0)); p.net = r2(p.net + (r.payout || 0) - c.buyin); p.profit = r2(p.profit + r.pl); p.w += r.w; p.l += r.l; p.pu += r.pu;
      if (r.place === 1) p.first++; else if (r.place === 2) p.second++; else if (r.place === 3) p.third++; });
    return {};
  });
}
function seasonView(x, season, me) {
  const S = (x && x.s && x.s[season]) || { p: {}, games: [] };
  const rows = Object.keys(S.p).map((pid) => Object.assign({ pid, me: pid === me }, S.p[pid])).sort((a, b) => b.net - a.net || b.profit - a.profit || b.first - a.first);
  return { season, seasons: Object.keys((x && x.s) || {}).sort().reverse(), rows, games: S.games };
}

// ---------- ops ----------
async function load(id) { if (!ID.test(String(id || ''))) return null; const r = await D.S.dbGet(ROW(id)); return r && r.data && r.data.id ? r : null; }
async function change(gid, id, fn) {
  const { data } = await mutate(ROW(id), null, async (c) => {
    if (!c.id || c.gid !== gid) throw bad(404, 'Game not found');
    const ch = await grade(c); const out = fn ? await fn(c) : null;
    const fin = finalize(c);
    if (!ch && !fin && out && out.nochange) return out; return {};
  });
  try { await announce(gid, id, data); } catch (e) { console.error('bank announce:', e.message); }
  if (data.final && !data.seasoned) { try { await toSeason(data); await mutate(ROW(id), null, (c) => { if (c.seasoned) return { nochange: true }; c.seasoned = true; return {}; }); } catch (e) { console.error('bank season:', e.message); } }
  return data;
}
function finalize(c) { // true when the game just became final
  if (c.final) return false; const now = D.now(), endT = chiEnd(c.end);
  if (now <= endT) return false;
  const open = c.picks.filter((p) => !p.res);
  if (open.length && now < endT + 2 * DAY) return false;
  open.forEach((p) => { p.res = 'push'; p.pl = 0; p.at = now; }); // still open 48 h after the last day: money back
  const st = standings(c); c.final = { at: now, rows: st.rows.map((r) => ({ pid: r.pid, name: r.name, place: r.place, bank: r.bank, pl: r.pl, payout: r.payout || 0 })), pot: st.pot, take: st.take };
  return true;
}

// one bet (or one parlay leg), checked against ESPN now: a league of this game, inside its days, not started, the line and price as ESPN shows them this minute
async function legCheck(c, q, now) {
  const lg = String(q.lg || ''), gameId = String(q.gid || ''), mkt = String(q.mkt || ''), side = String(q.side || '');
  if (!c.leagues.includes(lg)) throw bad(400, 'That league is not in this game');
  let g = null; for (const d of [chiDay(now), addDay(chiDay(now), 1), c.start, ...(q.day && okDay(q.day) ? [q.day] : [])]) { if (g) break; try { g = (await D.day(lg, d, { budget: 4 })).find((x) => x.id === gameId) || null; } catch (e) {} }
  if (!g) throw bad(404, 'Game not found: pull to refresh the slate');
  const gd = chiDay(g.start); if (gd < c.start || gd > c.end) throw bad(400, 'That game is outside this Bankroll Challenge\'s days');
  if (g.start <= now || g.state !== 'pre') throw bad(400, 'That game has started: picks close at kickoff');
  const P = priceOf(lineOf(g), mkt, side); if (!P || !(P.price <= -100 || P.price >= 100)) throw bad(400, 'No line for that bet right now');
  if ((Number(q.price) && Number(q.price) !== P.price) || (q.line != null && P.line != null && Number(q.line) !== P.line)) throw Object.assign(bad(409, 'The line moved on ' + teamOf(g.away).abbr + ' @ ' + teamOf(g.home).abbr + ': it is now ' + (P.line != null ? (P.line > 0 && mkt !== 'ou' ? '+' : '') + P.line + ' ' : '') + (P.price > 0 ? '+' : '') + P.price + '. Check it and place again.'), { moved: Object.assign({ gid: gameId, mkt, side }, P) });
  return { lg, gid: gameId, start: g.start, home: teamOf(g.home), away: teamOf(g.away), mkt, side, line: P.line, price: P.price };
}
async function op(o, b, m, gid) {
  const me = m.pid, myName = cleanName(m.name);
  if (o === 'list') {
    const ix = await D.S.dbGet(IDX(gid)); const ids = (ix && ix.data && ix.data.ids) || [];
    const rows = await Promise.all(ids.slice(0, 20).map((id) => D.S.dbGet(ROW(id)).catch(() => null)));
    const games = rows.filter((r) => r && r.data && r.data.id && !r.data.deleted).map((r) => summary(r.data, me));
    const sx = await D.S.dbGet(SEA(gid)); const ss = (sx && sx.data) || null;
    const season = String(b.season || '') || seasonOf(chiDay(D.now()));
    return { games, comm: !!m.comm, season: seasonView(ss, season, me), leagues: LGS, splits: Object.keys(SPLITS) };
  }
  if (o === 'create') {
    if (!m.comm) throw bad(403, "Only the group's commissioner can start a Bankroll Challenge");
    const name = cleanName(b.name, 30) || 'Bankroll Challenge';
    const leagues = (Array.isArray(b.leagues) ? b.leagues : ['nfl', 'ncaaf']).filter((l) => LGS[l]); if (!leagues.length) throw bad(400, 'Pick at least one league');
    const today = chiDay(D.now()); const start = okDay(b.start) ? b.start : today, end = okDay(b.end) ? b.end : start;
    if (start < today) throw bad(400, 'The first day cannot be in the past'); if (end < start) throw bad(400, 'The last day must be on or after the first day'); if (Date.parse(end) - Date.parse(start) > 200 * DAY) throw bad(400, 'A game can run 200 days at most');
    const bankroll = Math.round(Number(b.bankroll)); if (!(bankroll >= 100 && bankroll <= 1000000)) throw bad(400, 'Bankroll: $100 to $1,000,000');
    const buyin = Math.round(Number(b.buyin) || 0); if (!(buyin >= 0 && buyin <= 10000)) throw bad(400, 'Buy-in: $0 to $10,000');
    const split = SPLITS[String(b.split)] ? String(b.split) : '60/30/10';
    const take = [0, 5, 10].includes(Number(b.take)) ? Number(b.take) : 0;
    const minGames = [0, 3, 5, 10, 15, 20].includes(Number(b.minGames)) ? Number(b.minGames) : 0;
    const id = newId(); const c = { id, gid, name, leagues, start, end, bankroll, buyin, split, take: buyin ? take : 0, minGames, comm: me, created: D.now(), players: [{ pid: me, name: myName, at: D.now() }], picks: [], paid: {} };
    await mutate(ROW(id), () => c, () => ({ nochange: true }));
    await mutate(IDX(gid), () => ({ ids: [] }), (x) => { x.ids = [id].concat((x.ids || []).filter((y) => y !== id)).slice(0, 30); return {}; });
    return { game: view(c, me) };
  }
  if (o === 'season') { const sx = await D.S.dbGet(SEA(gid)); return { season: seasonView((sx && sx.data) || null, String(b.season || seasonOf(chiDay(D.now()))), me) }; }
  const id = String(b.id || ''); if (!ID.test(id)) throw bad(404, 'Game not found');
  if (o === 'get' || o === 'slate') {
    const r = await load(id); if (!r || r.data.gid !== gid) throw bad(404, 'Game not found');
    let c = clone(r.data); const now = D.now();
    if ((await grade(c)) || (!c.final && now > chiEnd(c.end))) c = await change(gid, id, () => ({ nochange: true }));
    let sl;
    if (o === 'slate') { const today = chiDay(now); let d = okDay(b.day) ? b.day : (today < c.start ? c.start : today > c.end ? c.end : today); if (d < c.start) d = c.start; if (d > c.end) d = c.end; let games = await slate(c, d, { budget: 8 });
      if (!okDay(b.day)) for (let k = 0; k < 7 && !games.some((x) => x.open) && d < c.end; k++) { const d2 = addDay(d, 1), g2 = await slate(c, d2, { budget: 8 }); if (g2.some((x) => x.open) || k === 6 || d2 >= c.end) { if (g2.length) { d = d2; games = g2; } break; } d = d2; } // no day asked: the first day that still has games to bet
      sl = { day: d, games }; }
    const L = c.final ? null : await liveOf(c); if (L && Object.keys(L.picks).length) { try { await leaderCheck(gid, id, c, L); } catch (e) {} }
    return { game: view(c, me, sl, L) };
  }
  let out = null;
  const c = await change(gid, id, async (c) => {
    const inIt = c.players.some((p) => p.pid === me), now = D.now();
    if (o === 'join') { if (inIt) return { nochange: true }; if (c.final || now > chiEnd(c.end)) throw bad(400, 'This game is over'); c.players.push({ pid: me, name: myName, at: now }); return {}; }
    if (o === 'paid') { if (c.comm !== me) throw bad(403, 'Only the commissioner marks who paid'); const pid = String(b.pid || ''); if (!c.players.some((p) => p.pid === pid)) throw bad(400, 'Not in this game'); c.paid = c.paid || {}; if (b.on) c.paid[pid] = true; else delete c.paid[pid]; return {}; }
    if (o === 'delete') { if (c.comm !== me) throw bad(403, 'Only the commissioner can delete the game'); if (c.picks.length) throw bad(400, 'Picks were made: the game stays (it ends on its last day)'); c.deleted = true; return {}; }
    if (!inIt) throw bad(403, 'Join the game first');
    if (o === 'pick') {
      if (c.final || now > chiEnd(c.end)) throw bad(400, 'This game is over');
      const stake = r2(b.stake); if (!(stake >= 1)) throw bad(400, 'Bet at least $1');
      const asked = Array.isArray(b.legs) && b.legs.length ? b.legs : [b];
      if (asked.length > 6) throw bad(400, 'A parlay can have 6 legs at most');
      const legs = []; for (const q of asked) legs.push(await legCheck(c, q, now));
      if (new Set(legs.map((l) => l.lg + l.gid)).size !== legs.length) throw bad(400, 'One leg per game in a parlay');
      const mny = money(c, me); if (stake > mny.free) throw bad(400, 'You have $' + mny.free.toLocaleString('en-US') + ' free to bet');
      if (c.picks.filter((p) => p.pid === me).length >= 200) throw bad(400, '200 picks per game at most');
      let pk;
      if (legs.length === 1) pk = Object.assign({ id: newId(8), pid: me, stake, real: !!b.real, at: now }, legs[0]);
      else { const dec = legs.reduce((t, l) => t * decOf(l.price), 1), first = legs.reduce((a, l) => Math.min(a, l.start), Infinity);
        pk = { id: newId(8), pid: me, mkt: 'parlay', lg: legs[0].lg, gid: '', start: first, home: legs[0].home, away: legs[0].away, side: '', line: null, price: amOf(dec), legs, stake, real: !!b.real, at: now }; }
      c.picks.push(pk); out = pk; return {};
    }
    if (o === 'unpick') { const i = c.picks.findIndex((p) => p.id === String(b.pick || '') && p.pid === me); if (i < 0) throw bad(404, 'Pick not found'); if (c.picks[i].start <= now) throw bad(400, 'That game has started: the pick stands'); c.picks.splice(i, 1); return {}; }
    if (o === 'real') { const p = c.picks.find((x) => x.id === String(b.pick || '') && x.pid === me); if (!p) throw bad(404, 'Pick not found'); p.real = !!b.on; return {}; }
    throw bad(404, 'Not found');
  });
  if (o === 'delete') await mutate(IDX(gid), () => ({ ids: [] }), (x) => { x.ids = (x.ids || []).filter((y) => y !== id); return {}; });
  return { game: view(c, me), placed: out ? out.id : undefined };
}

const signedIn = (req) => { try { return D.acct().who(req) || null; } catch (e) { return null; } };
const allowed = (e) => { try { return !!D.grp().onFor(e); } catch (er) { return false; } };
function bankOn(e) { if (process.env.BANK_PUBLIC === '1') return true; if (!e) return false;
  try { if (e === 'owner' || D.acct().isOwnerPhone(e)) return true; const T = String(process.env.GROUPS_TESTERS || '').split(',').map((x) => x.trim().toLowerCase()); return T.includes(require('./limits').keyOf(e)); } catch (er) { return false; } }
async function lapsed(e) { try { const L = require('./local'); return L._lapsed ? await L._lapsed(e) : false; } catch (er) { return false; } }
const OPS = ['list', 'create', 'season', 'get', 'slate', 'join', 'paid', 'delete', 'pick', 'unpick', 'real'];
async function handle(req, res) {
  const path = req.url.split('?')[0]; if (path !== '/bank' && !path.startsWith('/bank/')) return false;
  const o = path.slice(6), e = signedIn(req);
  if (!allowed(e)) { req.resume(); send(res, 403, { error: 'Groups is not open for this account yet.', off: true }); return true; }
  if (!bankOn(e)) { req.resume(); send(res, 403, { error: 'Bankroll Challenge is coming soon.', off: true, soon: true }); return true; }
  if (await lapsed(e)) { req.resume(); send(res, 403, { error: 'Your time has ended. Pay to use Groups again.', expired: true }); return true; }
  if (req.method !== 'POST') { req.resume(); send(res, 405, { error: 'POST only' }); return true; }
  try {
    if (!e) throw bad(401, 'Sign in to use Groups');
    const b = await body(req); if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad(400, 'Bad request');
    const gid = String(b.g || ''); if (!GID.test(gid)) throw bad(404, 'Group not found');
    if (limited('b|' + e, 600, 600e3)) throw bad(429, 'Too many tries. Wait a few minutes.');
    if (!OPS.includes(o)) throw bad(404, 'Not found');
    const m = await D.grp().memberCheck(gid, e); if (!m) throw bad(403, 'Bankroll Challenge games are for members of this group');
    send(res, 200, await op(o, b, m, gid));
  } catch (er) { if (!er.status) console.error('bank:', er.message); const o2 = { error: er.status ? er.message : 'Bankroll Challenge error, try again' }; if (er.moved) o2.moved = er.moved; send(res, er.status || 500, o2); }
  return true;
}

module.exports = { handle, bankOn, judge, mult, standings, money, seasonOf, lineOf, priceOf, _deps: D, _reset: () => RL.clear(), SPLITS, LGS };
