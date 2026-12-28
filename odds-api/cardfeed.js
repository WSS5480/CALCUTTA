'use strict';
// CARD FEED (Dec 27 2026). Owner: "Build me games of poker and a black jack using games and prop bets. Use Oddable to pull lines." / "All game. Not just football."
// A public, read-only slate for the card games on the games server (LONE-STAR-LINKS server/sx-*.js): every game of one league on one day with
// Oddable's line (the same ESPN read grade.js uses, parsed in cardfeed-core.js: spread as the HOME line, total, moneylines), the score, and the score by period.
//   GET /cardfeed                      -> { leagues: [{ lg, name }] }
//   GET /cardfeed?lg=nba&day=2026-12-27 -> { lg, day, at, games: [ { lg, id, start, state: 'pre'|'in'|'post', done, off, period, clock,
//                                             home: { abbr, name, short, score, ls: [per-period points] }, away: {...},
//                                             odds: { sp: { home }, ou: { line }, ml: { home, away } } | null } ] }
// No account data, nothing written. Cached 60 s while a game is on, 10 min otherwise, 12 h once the whole day is final. Spends no Odds API credits.
const K = require('./cardfeed-core'), G = { LG: K.LG, LGS: K.LGS }, shape = K.shape;
const D = { fetch: (...a) => fetch(...a), now: () => Date.now() };
const C = new Map(), FLY = new Map();
const okDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T12:00:00Z'));
const chiDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(ms));
async function day(lg, d) {
  const k = lg + '|' + d, c = C.get(k), now = D.now();
  if (c && now - c.at < c.ttl) return c;
  if (FLY.has(k)) return FLY.get(k);
  const p = (async () => {
    let games = c ? c.games : [], ok = false;
    try { const r = await D.fetch(K.url(lg, d), { signal: AbortSignal.timeout(12000) });
      if (r.ok) { const j = await r.json(); games = (j.events || []).map((e) => shape(e, lg)).filter(Boolean); ok = true; } } catch (e) {}
    const live = games.some((g) => g.state === 'in'), all = ok && games.length > 0 && games.every((g) => g.done || g.off);
    const v = { at: D.now(), ok, games, ttl: !ok ? 30e3 : all ? 12 * 36e5 : live ? 60e3 : games.some((g) => g.state === 'pre' && g.start - D.now() < 30 * 6e4) ? 60e3 : 10 * 6e4 };
    C.set(k, v); if (C.size > 400) C.delete(C.keys().next().value); return v;
  })();
  FLY.set(k, p); try { return await p; } finally { FLY.delete(k); }
}
function send(res, code, body, age) { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': age ? 'public, max-age=' + age : 'no-store' }); res.end(JSON.stringify(body)); }
async function handle(req, res) {
  const u = new URL(req.url, 'http://x'); if (u.pathname !== '/cardfeed') return false;
  if (req.method !== 'GET') { send(res, 405, { error: 'GET only' }); return true; }
  const lg = u.searchParams.get('lg');
  if (!lg) { send(res, 200, { leagues: G.LGS.map((k) => ({ lg: k, name: G.LG[k].name })) }, 3600); return true; }
  if (!G.LG[lg]) { send(res, 400, { error: 'unknown league' }); return true; }
  const d = okDay(u.searchParams.get('day')) ? u.searchParams.get('day') : chiDay(D.now());
  const v = await day(lg, d); send(res, v.ok || v.games.length ? 200 : 502, { lg, day: d, at: v.at, fresh: v.ok, games: v.games }, 30); return true;
}
module.exports = { handle, shape, _deps: D, _reset: () => { C.clear(); FLY.clear(); } };
