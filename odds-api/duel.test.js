// v305 Head-to-Head server tests: node odds-api/duel.test.js
'use strict';
const assert = require('assert');
const { Readable } = require('stream');
process.env.DUEL_PUBLIC = '1';
const M = require('./duel'), D = M._deps, FB = require('./duelfb'), PK = require('./duelpk');

// ---- fakes: storage, groups, accounts, clock ----
const DB = new Map();
D.S = {
  dbGet: async (id) => (DB.has(id) ? JSON.parse(JSON.stringify(DB.get(id))) : null),
  dbPut: async (row, ign) => { if (DB.has(row.id) && ign) return; DB.set(row.id, JSON.parse(JSON.stringify(row))); },
  dbPatchIf: async (id, was, data, upd) => { const r = DB.get(id); if (!r || Number(r.updated) !== Number(was)) return false; r.data = JSON.parse(JSON.stringify(data)); r.updated = upd; return true; },
};
const GROUP = 'ABCDEFGHJK', OTHER = 'ZZZZZZZZZZ';
const MEM = { 'steve@x': { pid: 'p1', name: 'Steve' }, 'louis@x': { pid: 'p2', name: 'Louis' }, 'rick@x': { pid: 'p3', name: 'Rick' } };
let ON = true;
D.grp = () => ({ onFor: () => ON, memberCheck: async (g, e) => (g === GROUP && MEM[e] ? Object.assign({ member: true, comm: e === 'steve@x' }, MEM[e]) : null), memberList: async (g) => (g === GROUP ? Object.values(MEM) : []) });
D.acct = () => ({ who: (req) => req.headers['x-token'] || null });
let NOW = 1765000000000; D.now = () => NOW; D.sleep = async () => {};
let seed = 7; D.rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

async function call(who, op, b, method) {
  const req = Readable.from([Buffer.from(JSON.stringify(Object.assign({ g: GROUP }, b || {})))]);
  req.url = '/duel/' + op; req.method = method || 'POST'; req.headers = { 'x-token': who };
  let out = { status: 0, body: '' }; const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, set statusCode(v) { out.status = v; }, end(s) { out.body = s; } };
  const handled = await M.handle(req, res); assert.ok(handled);
  return { status: out.status, j: JSON.parse(out.body || '{}') };
}
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };

(async () => {
  // gate
  ON = false; ok((await call('steve@x', 'list')).j.off, 'groups off -> off'); ON = true;
  ok((await call(null, 'list')).status === 401, 'signed out -> 401');
  ok((await call('stranger@x', 'list')).status === 403, 'not a member -> 403');
  ok((await call('steve@x', 'list', { g: OTHER })).status === 403, 'other group -> 403');
  ok((await call('steve@x', 'list', {}, 'GET')).status === 405, 'GET -> 405');
  ok((await call('steve@x', 'nope')).status === 404, 'unknown op -> 404');

  delete process.env.DUEL_PUBLIC; D.acct = () => ({ who: (req) => req.headers['x-token'] || null, isOwnerPhone: (e) => e === 'steve@x' });
  ok((await call('louis@x', 'list')).j.soon, 'not public: members see coming soon');
  ok((await call('steve@x', 'list')).status === 200, 'not public: the owner plays');
  process.env.DUEL_PUBLIC = '1';

  // football vs bot: play to the end by calling every snap
  let r = await call('steve@x', 'create', { mode: 'football', opp: 'bot' });
  ok(r.status === 200 && r.j.game.status === 'live', 'bot game starts at once');
  const gid1 = r.j.game.id;
  let snaps = 0;
  while (r.j.game.status === 'live' && snaps < 200) {
    const f = r.j.game.fb; ok(f.choices.length >= 5, 'choices shown');
    if (f.myRole === 'off') ok(f.choices.includes('RUN_IN') && (f.down === 4) === f.choices.includes('PUNT'), 'punt / FG only on 4th');
    else ok(f.choices.includes('BLITZ') && !f.choices.includes('RUN_IN'), 'defense calls');
    const pick = f.choices[snaps % f.choices.length];
    r = await call('steve@x', 'call', { id: gid1, play: pick });
    ok(r.status === 200, 'call ok ' + JSON.stringify(r.j.error || ''));
    snaps++;
  }
  ok(r.j.game.status === 'over' && r.j.game.result && r.j.game.result.text, 'bot game finishes: ' + (r.j.game.result || {}).text);
  ok(snaps >= 32 && snaps <= 48, '4 x 8 snaps (+ OT up to 16): ' + snaps);
  let L = await call('steve@x', 'list');
  ok(L.j.games.length === 1 && L.j.games[0].status === 'over', 'listed');
  ok(L.j.me.bw + L.j.me.bl >= 0 && L.j.me.fw === 0 && L.j.me.elo === 1500, 'bot games do not move the rating or W-L');
  ok(L.j.members.length === 2 && !L.j.members.some((m) => m.pid === 'p1'), 'members exclude me');
  ok(!JSON.stringify(L.j).includes('@x'), 'no account ids leak');

  // football: invite Louis, Rick cannot join, Louis joins, both call, stale snap refused
  r = await call('steve@x', 'create', { mode: 'football', opp: 'p2' }); const gid2 = r.j.game.id;
  ok(r.j.game.status === 'waiting', 'invite waits');
  ok((await call('louis@x', 'list')).j.games.find((g) => g.id === gid2).invitedMe, 'Louis sees the invite');
  ok((await call('rick@x', 'join', { id: gid2 })).status === 403, 'Rick cannot take Louis\'s invite');
  ok((await call('steve@x', 'call', { id: gid2, play: 'RUN_IN' })).status === 400, 'no calls before the start');
  r = await call('louis@x', 'join', { id: gid2 }); ok(r.j.game.status === 'live', 'Louis joins: live');
  let s1 = (await call('steve@x', 'get', { id: gid2 })).j.game.fb, s2 = (await call('louis@x', 'get', { id: gid2 })).j.game.fb;
  ok(s1.mySide === 'A' && s2.mySide === 'B' && s1.myRole !== s2.myRole, 'one offense, one defense');
  const offWho = s1.myRole === 'off' ? 'steve@x' : 'louis@x', defWho = offWho === 'steve@x' ? 'louis@x' : 'steve@x';
  r = await call(offWho, 'call', { id: gid2, play: 'DEEP', n: 1 }); ok(r.j.game.fb.called && !r.j.game.fb.oppCalled, 'offense called, waiting');
  ok(r.j.game.fb.myCall === 'DEEP', 'my call shown to me');
  const peek = (await call(defWho, 'get', { id: gid2 })).j.game.fb; ok(peek.oppCalled && peek.myCall === null && !JSON.stringify(peek).includes('"DEEP"'), 'defense cannot see the call');
  r = await call(defWho, 'call', { id: gid2, play: 'PREVENT', n: 1 }); ok(r.j.game.fb.last && r.j.game.fb.last.offCall === 'DEEP' && r.j.game.fb.last.defCall === 'PREVENT', 'snap revealed');
  ok((await call(offWho, 'call', { id: gid2, play: 'RUN_IN', n: 1 })).status === 409, 'stale snap refused');
  // timer: nobody calls for 26 s -> random calls run the snap
  const before = (await call('steve@x', 'get', { id: gid2 })).j.game.fb.log.length;
  NOW += 26000; r = await call('steve@x', 'get', { id: gid2 }); ok(r.j.game.fb.log.length === before + 1, 'timer ran one snap');
  // resign
  r = await call('louis@x', 'resign', { id: gid2 }); ok(r.j.game.status === 'over' && r.j.game.result.winner === 'p1', 'resign -> other wins');
  L = await call('steve@x', 'list'); const me = L.j.me, lou = L.j.board.find((x) => x.name === 'Louis');
  ok(me.fw === 1 && lou.fl === 1 && me.elo > 1500 && lou.elo < 1500, 'records + rating: ' + me.elo + '/' + lou.elo);
  await call('steve@x', 'get', { id: gid2 }); L = await call('steve@x', 'list'); ok(L.j.me.fw === 1, 'counted once');

  // decline / cancel
  r = await call('steve@x', 'create', { mode: 'football', opp: 'p3' }); r = await call('rick@x', 'decline', { id: r.j.game.id }); ok(r.j.game.status === 'cancelled', 'decline');
  r = await call('steve@x', 'create', { mode: 'football', opp: 'open' }); const gid3 = r.j.game.id;
  ok((await call('louis@x', 'cancel', { id: gid3 })).status === 403, 'only host cancels');
  r = await call('rick@x', 'join', { id: gid3 }); ok(r.j.game.status === 'live', 'open game: anyone joins');

  // poker: host + 3 bots, Louis sits, start, play with timers to the end
  r = await call('steve@x', 'create', { mode: 'poker', bots: 3, chips: 500, level: 5 }); const pid = r.j.game.id;
  ok(r.j.game.seats.length === 4 && r.j.game.status === 'waiting', 'table with bots');
  ok((await call('louis@x', 'start', { id: pid })).status === 403, 'only host starts');
  r = await call('louis@x', 'join', { id: pid }); ok(r.j.game.seats.length === 5, 'Louis sits');
  r = await call('steve@x', 'start', { id: pid }); ok(r.j.game.status === 'live' && r.j.game.pk.handNo >= 1, 'dealt');
  const v = r.j.game.pk; const mine = v.seats.find((s) => s.id === 'p1'), his = v.seats.find((s) => s.id === 'p2');
  ok(mine.hole.length === 2 && mine.hole[0] !== '??' && his.hole[0] === '??', 'only my hole cards');
  let acts = 0;
  for (let i = 0; i < 4000 && r.j.game.status === 'live'; i++) {
    const p = r.j.game.pk; const turn = p.seats[p.toAct];
    if (turn && (turn.id === 'p1' || turn.id === 'p2') && p.street !== 'showdown') {
      const who = turn.id === 'p1' ? 'steve@x' : 'louis@x'; const lg = (await call(who, 'get', { id: pid })).j.game.pk.legal; ok(lg, 'legal for the player to act');
      const a = acts % 7 === 0 ? { action: 'allin' } : lg.canCheck ? { action: 'check' } : { action: 'call' };
      r = await call(who, 'act', Object.assign({ id: pid }, a)); ok(r.status === 200, 'act ' + (r.j.error || '')); acts++;
    } else { NOW += 7000; r = await call('steve@x', 'get', { id: pid }); }
  }
  ok(r.j.game.status === 'over' && r.j.game.result.board.length >= 2, 'poker finishes: ' + r.j.game.result.text);
  const tot = r.j.game.result.board.reduce((t, x) => t + x.chips, 0); ok(tot === 500 * 5, 'chips conserved: ' + tot);
  L = await call('steve@x', 'list'); ok(L.j.me.pg === 1, 'poker game counted');

  // poker: not your turn, leave, host ends
  r = await call('steve@x', 'create', { mode: 'poker', bots: 1 }); const p2 = r.j.game.id; await call('louis@x', 'join', { id: p2 });
  r = await call('steve@x', 'start', { id: p2 });
  const turnId = r.j.game.pk.seats[r.j.game.pk.toAct].id; const notMe = turnId === 'p1' ? 'louis@x' : 'steve@x';
  ok((await call(notMe, 'act', { id: p2, action: 'call' })).status === 409, 'not your turn');
  r = await call('louis@x', 'leave', { id: p2 }); ok(r.status === 200, 'leave mid-hand');
  r = await call('steve@x', 'end', { id: p2 }); NOW += 7000; r = await call('steve@x', 'get', { id: p2 });
  for (let i = 0; i < 50 && r.j.game.status === 'live'; i++) { const p = r.j.game.pk; if (p.legal) r = await call('steve@x', 'act', { id: p2, action: 'fold' }); else { NOW += 31000; r = await call('steve@x', 'get', { id: p2 }); } }
  ok(r.j.game.status === 'over', 'host ended the table');

  // v305 invite alerts (through My Apps /api/v1/push/send): who gets one, the tag and the link; nothing for bot games; account ids never reach a phone
  const SENT = []; const ACC = { p1: 'acc1@phone.oddable', p2: 'acc2@phone.oddable', p3: null };
  D.acct = () => ({ who: (req) => req.headers['x-token'] || null, isOwnerPhone: () => false, maReady: () => true, ma: async (path, b) => { SENT.push(Object.assign({ path }, b)); return { ok: true, status: 200, j: { ok: true, sent: 1 } }; } });
  const G0 = D.grp(); D.grp = () => Object.assign({}, G0, { memberAccount: async (g, pid) => (g === GROUP ? ACC[pid] || null : null) });
  const flush = () => new Promise((r) => setTimeout(r, 20));
  r = await call('steve@x', 'create', { mode: 'football', opp: 'p2' }); await flush(); const ia = r.j.game.id;
  ok(SENT.length === 1 && SENT[0].path === '/api/v1/push/send' && SENT[0].account === 'acc2@phone.oddable', 'invite alert to Louis only');
  ok(SENT[0].url === '/?duel=' + GROUP + '.' + ia && /^duel:/.test(SENT[0].tag) && /Steve challenged you/.test(SENT[0].title) && SENT[0].title.length <= 80, 'alert link, tag, words');
  ok(!JSON.stringify(r.j).includes('phone.oddable'), 'no account id in the answer');
  SENT.length = 0; await call('louis@x', 'join', { id: ia }); await flush(); ok(SENT.length === 1 && SENT[0].account === 'acc1@phone.oddable' && /accepted/.test(SENT[0].body), 'host told the game is on');
  SENT.length = 0; await call('steve@x', 'create', { mode: 'football', opp: 'open' }); await flush(); ok(SENT.length === 1 && SENT[0].account === 'acc2@phone.oddable', 'open game: every member with a phone account (Rick has none)');
  SENT.length = 0; await call('steve@x', 'create', { mode: 'football', opp: 'bot' }); await flush(); ok(SENT.length === 0, 'bot game: no alert');
  SENT.length = 0; await call('louis@x', 'create', { mode: 'poker', bots: 1 }); await flush(); ok(SENT.length === 1 && SENT[0].account === 'acc1@phone.oddable' && /poker table/.test(SENT[0].title), 'poker table alert');
  D.acct = () => ({ who: (req) => req.headers['x-token'] || null, isOwnerPhone: () => false, maReady: () => true, ma: async () => ({ ok: false, status: 503, j: {} }) });
  r = await call('steve@x', 'create', { mode: 'football', opp: 'p2' }); await flush(); ok(r.status === 200, 'My Apps down: the invite still works');
  D.acct = () => ({ who: (req) => req.headers['x-token'] || null, isOwnerPhone: () => false, maReady: () => true, ma: async (path, b) => { SENT.push(b); return { ok: true, status: 200, j: { sent: 1 } }; } });
  SENT.length = 0; await call('steve@x', 'create', { mode: 'football', opp: 'p2' }); await flush(); ok(SENT.length === 0, 'paused 10 minutes after a 503');
  NOW += 601e3; await call('steve@x', 'create', { mode: 'football', opp: 'p2' }); await flush(); ok(SENT.length === 1, 'alerts back after the pause');

  // v310 invite pop-up: invites across my groups (GET-free, account level)
  D.grp = ((G1) => () => Object.assign({}, G1(), { myGroupIds: async () => [GROUP] }))(D.grp);
  const inv = async (who) => { const req = Readable.from([]); req.url = '/duel/invites'; req.method = 'POST'; req.headers = { 'x-token': who }; let out = {}; const res = { setHeader() {}, set statusCode(v) { out.s = v; }, end(x) { out.b = x; } }; await M.handle(req, res); return { status: out.s, j: JSON.parse(out.b || '{}') }; };
  r = await call('steve@x', 'create', { mode: 'football', opp: 'p3' }); const ivId = r.j.game.id;
  let iv = await inv('rick@x'); ok(iv.status === 200 && iv.j.invites.some((x) => x.id === ivId && x.kind === 'duel' && x.direct && x.from === 'Steve'), 'Rick sees Steve\'s invite in the pop-up list');
  ok(!(await inv('louis@x')).j.invites.some((x) => x.id === ivId), 'Louis does not see an invite meant for Rick');
  ok(!JSON.stringify(iv.j).includes('@x'), 'no account ids in the pop-up list');
  await call('rick@x', 'join', { id: ivId }); ok(!(await inv('rick@x')).j.invites.some((x) => x.id === ivId), 'gone once joined');

  // engines
  const t = new PK.Table({ startChips: 100 }); t.sit('a', 'A'); t.sit('b', 'B'); t.startHand();
  ok(PK.best7(['As', 'Ks', 'Qs', 'Js', 'Ts', '2d', '3c']).name === 'Straight Flush', 'royal');
  ok(PK.best7(['Ah', '2d', '3c', '4s', '5h', '9d', 'Kc']).score[1] === 5, 'wheel straight');
  ok(PK.cmp(PK.best7(['Ah', 'Ad', 'Kc', 'Ks', '2h', '3d', '7c']).score, PK.best7(['Qh', 'Qd', 'Jc', 'Js', '2h', '3d', '7c']).score) > 0, 'two pair order');
  const g = FB.newGame('A'); g.ballOn = 98; g.down = 1; g.toGo = 2; FB.resolve(g, 'SNEAK', 'PREVENT', () => 0.5); ok(g.score.A === 7 || g.ballOn < 100, 'goal line');
  ok(FB.fgChance(30) > FB.fgChance(55), 'fg distance');

  console.log('duel.test.js: ' + pass + ' checks passed');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
