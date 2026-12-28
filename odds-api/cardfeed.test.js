'use strict';
const assert = require('assert'); const F = require('./cardfeed'), K = require('./cardfeed-core');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const ev = (id, st, hs, as, o) => ({ id, date: '2026-12-28T01:20Z', status: { period: 2, displayClock: '4:10', type: { state: st, completed: st === 'post', name: st === 'post' ? 'STATUS_FINAL' : 'STATUS_X' } }, competitions: [{ odds: o ? [o] : [], competitors: [
  { homeAway: 'home', score: String(hs), team: { abbreviation: 'DAL', displayName: 'Dallas Cowboys', shortDisplayName: 'Cowboys' }, linescores: [{ value: 7 }, { value: 10 }] },
  { homeAway: 'away', score: String(as), team: { abbreviation: 'PHI', displayName: 'Philadelphia Eagles', shortDisplayName: 'Eagles' }, linescores: [{ displayValue: '3' }, { value: 0 }] }] }] });
(async () => {
  const g = K.shape(ev('401', 'in', 17, 3, { details: 'DAL -6.5', overUnder: 44.5, homeTeamOdds: { moneyLine: -280 }, awayTeamOdds: { moneyLine: 230 } }), 'nfl');
  ok(g.id === '401' && g.state === 'in' && !g.done && g.home.score === 17 && g.away.ls.join() === '3,0' && g.home.ls.join() === '7,10', 'score and periods');
  ok(g.odds.sp.home === -6.5 && g.odds.ou.line === 44.5 && g.odds.ml.home === -280 && g.odds.ml.away === 230, 'lines: home spread, total, moneylines');
  ok(K.shape(ev('402', 'pre', 0, 0, { details: 'PHI -3', overUnder: 41 }), 'nfl').odds.sp.home === 3, 'away favourite = home gets points');
  ok(K.shape(ev('403', 'pre', 0, 0, null), 'nfl').odds === null && K.shape({}, 'nfl') === null && K.shape(ev('1', 'pre', 0, 0), 'xx') === null, 'no line / bad event / unknown league');
  ok(K.shape(ev('404', 'post', 20, 17, null), 'nfl').done === true, 'final');
  let calls = 0, t = 1e12; F._deps.now = () => t; F._deps.fetch = async (u) => { calls++; return { ok: true, json: async () => ({ events: [ev('401', 'in', 17, 3, { details: 'DAL -6.5', overUnder: 44.5 })] }) }; };
  const call = async (url, method) => { let code, body; const res = { writeHead: (c) => { code = c; }, end: (b) => { body = JSON.parse(b); } }; const h = await F.handle({ url, method: method || 'GET' }, res); return { h, code, body }; };
  ok((await call('/other')).h === false, 'not our path');
  const L = await call('/cardfeed'); ok(L.code === 200 && L.body.leagues.length === 6 && L.body.leagues.some((x) => x.lg === 'nhl'), 'all six leagues listed');
  ok((await call('/cardfeed?lg=zz')).code === 400 && (await call('/cardfeed?lg=nba', 'POST')).code === 405, 'bad league / POST refused');
  const a = await call('/cardfeed?lg=nfl&day=2026-12-27'); ok(a.code === 200 && a.body.games.length === 1 && a.body.games[0].odds.sp.home === -6.5 && a.body.fresh && a.body.day === '2026-12-27', 'slate');
  await call('/cardfeed?lg=nfl&day=2026-12-27'); ok(calls === 1, 'cached while fresh'); t += 61e3; await call('/cardfeed?lg=nfl&day=2026-12-27'); ok(calls === 2, 'live game: read again after a minute');
  F._deps.fetch = async () => { throw new Error('down'); }; t += 61e3; const b = await call('/cardfeed?lg=nfl&day=2026-12-27'); ok(b.code === 200 && b.body.games.length === 1 && b.body.fresh === false, 'ESPN down: the last good slate, marked not fresh');
  F._reset(); const z = await call('/cardfeed?lg=nba&day=2026-12-27'); ok(z.code === 502 && z.body.games.length === 0, 'ESPN down and nothing kept: 502');
  console.log('cardfeed: ' + n + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
