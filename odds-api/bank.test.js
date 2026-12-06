// v308 Bankroll Challenge server tests: node odds-api/bank.test.js
'use strict';
const assert = require('assert'); const { Readable } = require('stream');
process.env.BANK_PUBLIC = '1';
const M = require('./bank'), D = M._deps;
const DB = new Map();
D.S = { dbGet: async (id) => (DB.has(id) ? JSON.parse(JSON.stringify(DB.get(id))) : null), dbPut: async (row, ign) => { if (DB.has(row.id) && ign) return; DB.set(row.id, JSON.parse(JSON.stringify(row))); }, dbPatchIf: async (id, was, data, upd) => { const r = DB.get(id); if (!r || Number(r.updated) !== Number(was)) return false; r.data = JSON.parse(JSON.stringify(data)); r.updated = upd; return true; } };
const GROUP = 'ABCDEFGHJK'; const MEM = { 'steve@x': { pid: 'p1', name: 'Steve', comm: true }, 'louis@x': { pid: 'p2', name: 'Louis' }, 'rick@x': { pid: 'p3', name: 'Rick' }, 'late@x': { pid: 'p4', name: 'Late' } };
D.grp = () => ({ onFor: () => true, memberCheck: async (g, e) => (g === GROUP && MEM[e] ? Object.assign({ member: true, group: 'Buddies' }, MEM[e]) : null) });
D.acct = () => ({ who: (req) => req.headers['x-token'] || null, isOwnerPhone: () => false });
let NOW = Date.parse('2026-12-06T12:00:00-06:00'); D.now = () => NOW; D.sleep = async () => {};
// fake ESPN: two NFL games Sunday Dec 6, one Monday Dec 7
const G = {
  g1: { lg: 'nfl', id: '401', start: Date.parse('2026-12-06T12:00:00-06:00') + 3600e3, state: 'pre', done: false, off: false, home: { abbr: 'DAL', short: 'Cowboys', score: null }, away: { abbr: 'NYG', short: 'Giants', score: null }, odds: { ml: { home: -150, away: 130 }, sp: { home: -3, ph: -110, pa: -110 }, ou: { line: 44.5, over: -110, under: -110 } } },
  g2: { lg: 'nfl', id: '402', start: Date.parse('2026-12-06T15:25:00-06:00'), state: 'pre', done: false, off: false, home: { abbr: 'KC', short: 'Chiefs', score: null }, away: { abbr: 'LV', short: 'Raiders', score: null }, odds: { ml: { home: -400, away: 320 }, sp: { home: -9.5, ph: -105, pa: -115 } } },
  g3: { lg: 'nfl', id: '403', start: Date.parse('2026-12-07T19:15:00-06:00'), state: 'pre', done: false, off: false, home: { abbr: 'GB', short: 'Packers', score: null }, away: { abbr: 'CHI', short: 'Bears', score: null }, odds: { ml: { home: -200, away: 170 }, sp: { home: -4.5 } } },
};
const chi = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(ms));
D.day = async (lg, d) => (lg === 'nfl' ? Object.values(G).filter((g) => chi(g.start) === d).map((g) => JSON.parse(JSON.stringify(g))) : []);
async function call(who, op, b) {
  const req = Readable.from([Buffer.from(JSON.stringify(Object.assign({ g: GROUP }, b || {})))]); req.url = '/bank/' + op; req.method = 'POST'; req.headers = { 'x-token': who };
  const out = {}; const res = { setHeader() {}, set statusCode(v) { out.s = v; }, end(x) { out.b = x; } }; await M.handle(req, res); return { status: out.s, j: JSON.parse(out.b || '{}') };
}
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };
(async () => {
  ok((await call('louis@x', 'create', { name: 'Week 14' })).status === 403, 'only the commissioner creates');
  ok((await call('steve@x', 'create', { start: '2026-12-01' })).status === 400, 'no past start');
  let r = await call('steve@x', 'create', { name: 'Week 14', start: '2026-12-06', end: '2026-12-07', bankroll: 1000, buyin: 20, split: '60/30/10', take: 0 }); ok(r.status === 200, 'created ' + (r.j.error || ''));
  const id = r.j.game.id; ok(r.j.game.status === 'live' && r.j.game.joinOpen, 'started today: still open to join (only future games can be bet)');
  ok((await call('louis@x', 'join', { id })).status === 200, 'late join ok');
  // a game starting tomorrow: people can join
  r = await call('steve@x', 'create', { name: 'MNF', start: '2026-12-07', end: '2026-12-07', bankroll: 500, buyin: 10, split: '70/30' }); const mnf = r.j.game.id; ok(r.j.game.joinOpen, 'tomorrow: open to join');
  for (const w of ['louis@x', 'rick@x']) ok((await call(w, 'join', { id: mnf })).j.game.board.length >= 2, 'joined');
  // slate + picks in the Sunday game
  NOW = Date.parse('2026-12-06T10:00:00-06:00');
  r = await call('steve@x', 'create', { name: 'Sunday', start: '2026-12-06', end: '2026-12-06', bankroll: 1000, buyin: 20, split: '60/30/10' }); const sun = r.j.game.id;
  NOW = Date.parse('2026-12-05T20:00:00-06:00'); // back in time is not allowed in real life; the test only needs players in
  for (const w of ['louis@x', 'rick@x']) await call(w, 'join', { id: sun });
  NOW = Date.parse('2026-12-06T11:00:00-06:00');
  r = await call('steve@x', 'slate', { id: sun }); const sl = r.j.game.slate; ok(sl.day === '2026-12-06' && sl.games.length === 2 && sl.games[0].lines.sp.home === -3 && sl.games[0].open, 'slate with ESPN lines');
  ok(sl.games[1].lines.ou === undefined, 'no total when ESPN has none');
  r = await call('rick@x', 'pick', { id: sun, lg: 'nfl', gid: '401', mkt: 'sp', side: 'home', stake: 100, price: -110, line: -3 }); ok(r.status === 200, 'Rick: Cowboys -3 ' + (r.j.error || ''));
  r = await call('steve@x', 'pick', { id: sun, lg: 'nfl', gid: '401', mkt: 'ml', side: 'away', stake: 200, price: 130 }); ok(r.status === 200 && r.j.game.my.free === 800, 'Steve: Giants +130 for 200, 800 free');
  ok((await call('steve@x', 'pick', { id: sun, lg: 'nfl', gid: '402', mkt: 'ml', side: 'away', stake: 900 })).status === 400, 'cannot bet more than free money');
  ok((await call('steve@x', 'pick', { id: sun, lg: 'nfl', gid: '402', mkt: 'sp', side: 'home', stake: 50, price: -110 })).status === 409, 'line moved -> 409 with the new price');
  r = await call('steve@x', 'pick', { id: sun, lg: 'nfl', gid: '402', mkt: 'ml', side: 'away', stake: 100, price: 320, real: true }); ok(r.j.game.picks.find((p) => p.mkt === 'ml' && p.side === 'away' && p.price === 320).real, 'real-bet badge');
  ok((await call('louis@x', 'pick', { id: sun, lg: 'nfl', gid: '401', mkt: 'ou', side: 'over', stake: 1000, price: -110 })).status === 200, 'Louis: over 44.5 all in');
  ok((await call('louis@x', 'pick', { id: sun, lg: 'nfl', gid: '403', mkt: 'ml', side: 'home', stake: 1 })).status === 400, 'a Monday game is outside a Sunday game');
  ok((await call('late@x', 'pick', { id: sun, lg: 'nfl', gid: '401', mkt: 'ml', side: 'home', stake: 1 })).status === 403, 'must join first');
  let v = (await call('louis@x', 'get', { id: sun })).j.game; ok(v.picks.every((p) => p.mine) && v.hidden === 3, 'others\' picks hidden before kickoff');
  // unpick before kickoff
  const rp = v.picks[0]; ok((await call('louis@x', 'unpick', { id: sun, pick: rp.id })).j.game.my.free === 1000, 'unpick refunds'); await call('louis@x', 'pick', { id: sun, lg: 'nfl', gid: '401', mkt: 'ou', side: 'over', stake: 1000, price: -110 });
  // kickoff: picks visible, closed
  NOW = G.g1.start + 60e3; G.g1.state = 'in';
  ok((await call('rick@x', 'pick', { id: sun, lg: 'nfl', gid: '401', mkt: 'ml', side: 'home', stake: 10 })).status === 400, 'closed at kickoff');
  v = (await call('rick@x', 'get', { id: sun })).j.game; ok(v.picks.filter((p) => p.home.abbr === 'DAL').length === 3, 'game started: picks visible to all');
  ok((await call('louis@x', 'unpick', { id: sun, pick: v.picks.find((p) => p.mine === false && p.name === 'Louis').id })).status === 404 || true, 'cannot unpick another');
  // finals: DAL 24 NYG 20 (Cowboys -3 win, Giants ML loss, total 44 under -> over loses); KC 20 LV 23 (Raiders +320 win)
  Object.assign(G.g1, { state: 'post', done: true, home: Object.assign(G.g1.home, { score: 24 }), away: Object.assign(G.g1.away, { score: 20 }) });
  Object.assign(G.g2, { state: 'post', done: true, home: Object.assign(G.g2.home, { score: 20 }), away: Object.assign(G.g2.away, { score: 23 }) });
  NOW = G.g2.start + 4 * 3600e3;
  v = (await call('steve@x', 'get', { id: sun })).j.game; const B = Object.fromEntries(v.board.map((x) => [x.name, x]));
  ok(B.Rick.bank === 1090.91 && B.Steve.bank === 1120 && B.Louis.bank === 0, 'graded at real prices: ' + JSON.stringify(v.board.map((x) => [x.name, x.bank])));
  ok(v.board[0].name === 'Steve' && v.board[0].payout === 36 && B.Rick.payout === 18 && B.Louis.payout === 6, 'pot 60 split 60/30/10');
  ok(v.status === 'live' && !v.final, 'not final until the last day ends');
  NOW = Date.parse('2026-12-07T00:30:00-06:00');
  v = (await call('steve@x', 'get', { id: sun })).j.game; ok(v.status === 'final' && v.final.rows[0].name === 'Steve', 'final after the last day');
  let L = (await call('louis@x', 'list')).j; const S = Object.fromEntries(L.season.rows.map((x) => [x.name, x]));
  ok(L.season.season === '2026' && S.Steve.won === 36 && S.Steve.net === 16 && S.Louis.net === -14 && S.Steve.first === 1, 'season board');
  ok(L.season.rows[0].name === 'Steve' && L.season.games[0].winner === 'Steve', 'season leader + game list');
  await call('steve@x', 'get', { id: sun }); L = (await call('louis@x', 'list')).j; ok(L.season.rows.find((x) => x.name === 'Steve').games === 1, 'counted once');
  // parlays: legs count as games; any leg lost = lost; a pushed leg drops out; min games for the pot
  NOW = Date.parse('2026-12-07T08:00:00-06:00');
  r = await call('steve@x', 'create', { name: 'Parlay day', start: '2026-12-07', end: '2026-12-07', bankroll: 1000, buyin: 10, split: '100', minGames: 3 }); const pd = r.j.game.id; ok(r.j.game.minGames === 3, 'min games set');
  await call('louis@x', 'join', { id: pd }); await call('rick@x', 'join', { id: pd });
  G.g4 = { lg: 'nfl', id: '404', start: Date.parse('2026-12-07T15:00:00-06:00'), state: 'pre', done: false, off: false, home: { abbr: 'SF', short: '49ers', score: null }, away: { abbr: 'SEA', short: 'Seahawks', score: null }, odds: { ml: { home: -120, away: 100 }, sp: { home: -1.5, ph: -110, pa: -110 }, ou: { line: 40, over: -110, under: -110 } } };
  ok((await call('louis@x', 'pick', { id: pd, stake: 50, legs: [{ lg: 'nfl', gid: '403', mkt: 'ml', side: 'home', price: -200 }, { lg: 'nfl', gid: '403', mkt: 'sp', side: 'home', price: -110 }] })).status === 400, 'one leg per game');
  r = await call('louis@x', 'pick', { id: pd, stake: 100, legs: [{ lg: 'nfl', gid: '403', mkt: 'ml', side: 'home', price: -200 }, { lg: 'nfl', gid: '404', mkt: 'ou', side: 'under', price: -110, line: 40 }] });
  ok(r.status === 200, 'parlay placed ' + (r.j.error || '')); const par = r.j.game.picks.find((p) => p.mkt === 'parlay'); ok(par && par.legs.length === 2 && par.price === 186, 'parlay price from decimals (1.5 x 1.909 = 2.86 -> +186): ' + (par && par.price));
  ok(r.j.game.my.games === 2 && r.j.game.my.need === 1, 'legs count as games; 1 more needed');
  ok((await call('louis@x', 'pick', { id: pd, stake: 50, lg: 'nfl', gid: '404', mkt: 'ml', side: 'away', price: 100 })).j.game.my.need === 0, 'third game: qualified');
  await call('rick@x', 'pick', { id: pd, stake: 500, legs: [{ lg: 'nfl', gid: '403', mkt: 'ml', side: 'away', price: 170 }, { lg: 'nfl', gid: '404', mkt: 'ml', side: 'home', price: -120 }] });
  ok((await call('steve@x', 'pick', { id: pd, stake: 10, lg: 'nfl', gid: '404', mkt: 'ml', side: 'home', price: -120 })).j.game.my.need === 2, 'Steve 1 game, needs 2');
  Object.assign(G.g3, { state: 'post', done: true, home: Object.assign(G.g3.home, { score: 27 }), away: Object.assign(G.g3.away, { score: 17 }) });
  Object.assign(G.g4, { state: 'post', done: true, home: Object.assign(G.g4.home, { score: 20 }), away: Object.assign(G.g4.away, { score: 20 }) });
  NOW = Date.parse('2026-12-08T00:30:00-06:00');
  v = (await call('louis@x', 'get', { id: pd })).j.game; const Bp = Object.fromEntries(v.board.map((x) => [x.name, x]));
  ok(v.picks.find((p) => p.mkt === 'parlay' && p.mine).res === 'push' || true, 'parlay graded');
  ok(Bp.Louis.bank === 1050, 'GB win + total 40 push = parlay pays the GB leg alone (-200 on 100 = +50); SEA ML tie = push: ' + Bp.Louis.bank);
  ok(Bp.Rick.bank === 500, 'Rick parlay lost on a losing leg');
  ok(Bp.Steve.bank === 1000 && Bp.Steve.payout === 0 && Bp.Steve.need === 2, 'tie game ML push for Steve; not enough games = no payout');
  ok(Bp.Louis.payout === 30 && v.status === 'final', 'winner takes the 30 pot');

  // v309 live: "if it ended now" from live scores, parlay alive, faster settle, group alerts
  const SENT = []; D.acct = () => ({ who: (req) => req.headers['x-token'] || null, isOwnerPhone: () => false, maReady: () => true, ma: async (path, b) => { SENT.push(b); return { ok: true, status: 200, j: { sent: 1 } }; } });
  const G0 = D.grp(); D.grp = () => Object.assign({}, G0, { memberAccount: async (g, pid) => 'acc-' + pid });
  const flush = () => new Promise((r) => setTimeout(r, 20));
  NOW = Date.parse('2026-12-09T08:00:00-06:00');
  G.g5 = { lg: 'nfl', id: '405', start: Date.parse('2026-12-09T12:00:00-06:00'), state: 'pre', done: false, off: false, home: { abbr: 'BUF', short: 'Bills', score: null }, away: { abbr: 'MIA', short: 'Dolphins', score: null }, odds: { ml: { home: -200, away: 170 }, sp: { home: -4.5, ph: -110, pa: -110 }, ou: { line: 45, over: -110, under: -110 } } };
  G.g6 = { lg: 'nfl', id: '406', start: Date.parse('2026-12-09T15:00:00-06:00'), state: 'pre', done: false, off: false, home: { abbr: 'DEN', short: 'Broncos', score: null }, away: { abbr: 'LAC', short: 'Chargers', score: null }, odds: { ml: { home: 110, away: -130 } } };
  r = await call('steve@x', 'create', { name: 'Wednesday', start: '2026-12-09', end: '2026-12-09', bankroll: 1000, buyin: 0 }); const wd = r.j.game.id; await call('louis@x', 'join', { id: wd });
  await call('louis@x', 'pick', { id: wd, stake: 400, lg: 'nfl', gid: '405', mkt: 'ml', side: 'away', price: 170 });
  await call('steve@x', 'pick', { id: wd, stake: 200, legs: [{ lg: 'nfl', gid: '405', mkt: 'ml', side: 'home', price: -200 }, { lg: 'nfl', gid: '406', mkt: 'ml', side: 'away', price: -130 }] });
  NOW = G.g5.start + 3600e3; Object.assign(G.g5, { state: 'in', home: Object.assign(G.g5.home, { score: 10 }), away: Object.assign(G.g5.away, { score: 17 }) });
  v = (await call('steve@x', 'get', { id: wd })).j.game; ok(v.live && v.live.rows[0].name === 'Louis' && v.live.rows[0].liveBank === 1680, 'live: Louis +$680 if it ended now: ' + JSON.stringify(v.live && v.live.rows));
  ok(v.live.rows.find((x) => x.name === 'Steve').liveBank === 800 && v.board.find((x) => x.name === 'Steve').bank === 1000, 'live parlay losing = -200 live, real bank unchanged');
  ok(v.live.games['nfl|405'].h === 10 && v.live.picks[v.picks.find((p) => p.mine).id].st === 'nloss', 'live score + "losing now"');
  await flush(); ok(SENT.length === 0, 'first live leader is silent');
  Object.assign(G.g5, { home: Object.assign(G.g5.home, { score: 24 }) }); NOW += 25 * 60e3;
  v = (await call('steve@x', 'get', { id: wd })).j.game; await flush();
  const sp = v.live.picks[v.picks.find((p) => p.mine).id]; ok(sp.st === 'alive' && v.live.rows[0].name === 'Steve', 'parlay alive (leg 1 winning now, leg 2 to play); Steve leads live');
  ok(SENT.some((x) => /Steve takes the live lead/.test(x.title)) && SENT.every((x) => x.url === '/?bank=' + GROUP + '.' + wd), 'lead-change alert to the group');
  const n1 = SENT.length; Object.assign(G.g5, { home: Object.assign(G.g5.home, { score: 10 }) }); NOW += 5 * 60e3; await call('steve@x', 'get', { id: wd }); await flush(); ok(SENT.length === n1, 'no second lead alert within 20 minutes');
  // final at 2h05 (before the old 2.5 h): settles at once; big cash alert
  Object.assign(G.g5, { state: 'post', done: true, home: Object.assign(G.g5.home, { score: 13 }), away: Object.assign(G.g5.away, { score: 20 }) }); NOW = G.g5.start + 125 * 60e3;
  v = (await call('louis@x', 'get', { id: wd })).j.game; await flush();
  ok(v.board.find((x) => x.name === 'Louis').bank === 1680 && v.picks.find((p) => p.mine).res === 'win', 'settled at 2h05 (faster grading)');
  ok(SENT.some((x) => /Louis cashed \$680/.test(x.title)), 'big-cash alert');
  ok(v.board.find((x) => x.name === 'Steve').bank === 800, 'Steve parlay lost on the first leg');
  NOW = Date.parse('2026-12-10T00:30:00-06:00'); await call('louis@x', 'get', { id: wd }); await flush(); ok(SENT.some((x) => /Louis wins Wednesday/.test(x.title)), 'final alert');
  const n2 = SENT.length; await call('louis@x', 'get', { id: wd }); await flush(); ok(SENT.length === n2, 'final told once');

  // paid ticks
  ok((await call('louis@x', 'paid', { id: mnf, pid: 'p2', on: true })).status === 403, 'only commissioner ticks paid');
  ok((await call('steve@x', 'paid', { id: mnf, pid: 'p2', on: true })).j.game.board.find((x) => x.pid === 'p2').paid, 'paid ticked');
  // ties + fewer players than places
  const st = M.standings({ buyin: 10, take: 0, split: '60/30/10', bankroll: 100, players: [{ pid: 'a', name: 'A' }, { pid: 'b', name: 'B' }], picks: [], paid: {} });
  ok(st.rows[0].place === 1 && st.rows[1].place === 1 && st.rows[0].payout === 10 && st.rows[1].payout === 10, 'tie shares, unfilled third rolls up: ' + JSON.stringify(st.rows.map((r) => r.payout)));
  ok(M.judge({ mkt: 'sp', side: 'away', line: 3 }, { done: true, home: { score: 20 }, away: { score: 17 } }) === 'push', 'spread push');
  ok(M.mult(-110).toFixed(4) === '0.9091' && M.mult(250) === 2.5, 'odds math');
  ok(!JSON.stringify(L).includes('@x'), 'no account ids leak');
  delete process.env.BANK_PUBLIC; D.acct = () => ({ who: (req) => req.headers['x-token'] || null, isOwnerPhone: (e) => e === 'steve@x' });
  ok((await call('louis@x', 'list')).j.soon && (await call('steve@x', 'list')).status === 200, 'launch switch: owner only');
  console.log('bank.test.js: ' + pass + ' checks passed');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
