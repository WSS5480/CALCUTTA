// v303 GAME VIEW (NFL + college; read "## v303" in HANDOFF.md). A tap on a game card (Games view or the Live page, upcoming, live or final) opens a full
// game screen: sticky Back + score strip, header (event note, teams, ranks, records, big scores, clock, ball, timeouts), TV · line · O/U, and four tabs
// GAME · STATS · PLAYS · ODDS. Data: ESPN's public game summary (the same SB + 'summary?event=' call index.html already makes), polled every 15 s only
// while the view is open, the page is visible and the game is live; never two requests at once. Oddable's own look (page colour variables, the card
// theme of the live score card), no images: the field is inline SVG. Picks in the ODDS tab use the card's own code and the card's guest / ended lock.
// The top part (helpers) is pure and is also loaded by node for the unit tests (odds-api/gameview.test.js). Yard lines: `yl` = yards from the HOME goal
// line (0..100), the convention the Field view (fvYL / fvX in index.html) uses: away end zone drawn on the left, home end zone on the right.
(function (root) {
  'use strict';
  const num = (x) => typeof x === 'number' && Number.isFinite(x);
  const toNum = (x) => (x === null || x === undefined || x === '' ? null : num(+x) ? +x : null);
  const ORD = ['', '1st', '2nd', '3rd', '4th'];
  const ordn = (n) => ORD[n] || '';
  const up = (s) => String(s || '').toUpperCase();
  // ---- field position ----
  // pt: an ESPN situation or play point {possessionText "UTAH 37", yardsToEndzone, yardLine}; offHome: true / false / null (who has the ball);
  // teams: {home, away} abbreviations as the app spells them; fix: optional abbreviation mapper (ESPN WSH -> app WAS).
  function spotYL(pt, offHome, teams, fix) {
    if (!pt) return null; const f = fix || ((x) => x);
    const pt1 = String(pt.possessionText || '').trim(), m = /^([A-Za-z&.' -]*?)\s*(\d{1,2})$/.exec(pt1);
    if (m && teams) { const n = +m[2], t = up(f(up(m[1].trim()))); if (n === 50) return 50; if (n >= 0 && n < 50) { if (t && t === up(teams.home)) return n; if (t && t === up(teams.away)) return 100 - n; } }
    if (num(pt.yardsToEndzone) && pt.yardsToEndzone >= 0 && pt.yardsToEndzone <= 100 && (offHome === true || offHome === false)) return offHome ? 100 - pt.yardsToEndzone : pt.yardsToEndzone;
    if (num(pt.yardLine) && pt.yardLine >= 0 && pt.yardLine <= 100) return pt.yardLine;
    return null;
  }
  // "UTAH 37", "50" (midfield)
  function spotText(yl, home, away) { if (!num(yl)) return ''; const y = Math.round(yl); if (y === 50) return '50'; return y < 50 ? home + ' ' + y : away + ' ' + (100 - y); }
  // yards the offense still has to the goal it attacks (home attacks the away goal, so from the home goal line it is 100 - yl)
  const toGoal = (yl, offHome) => (!num(yl) || (offHome !== true && offHome !== false) ? null : offHome ? 100 - yl : yl);
  // "1st & 10 at UTAH 37" / "3rd & Goal at BYU 4"; '' when the down is not known
  function downText(down, dist, yl, offHome, home, away) {
    const d = toNum(down), k = toNum(dist); if (!d || d < 1 || d > 4 || k === null) return '';
    const g = toGoal(yl, offHome), goal = g !== null && k >= g;
    const at = num(yl) ? ' at ' + spotText(yl, home, away) : '';
    return ordn(d) + ' & ' + (goal ? 'Goal' : k) + at;
  }
  // first-down line in the same yards (null when it would be in or past the end zone, i.e. goal to go)
  function firstDownYL(yl, dist, offHome) { const k = toNum(dist); if (!num(yl) || k === null || k <= 0 || (offHome !== true && offHome !== false)) return null; const y = offHome ? yl + k : yl - k; return y > 0 && y < 100 ? y : null; }
  // drawing x in yards: 0-10 away end zone (left), 10-110 the field, 110-120 home end zone (right)
  const fieldX = (yl) => 10 + (100 - yl);
  // 1 = the offense moves to the right on the drawing, -1 = to the left (home attacks the away end zone on the left)
  const dirOf = (offHome) => (offHome === true ? -1 : offHome === false ? 1 : 0);
  // ---- timeouts: a whole number 0..3, or null when not known ----
  function timeouts(n) { const v = toNum(n); if (v === null) return null; return Math.max(0, Math.min(3, Math.round(v))); }
  // v304: timeouts left. ESPN's competitors carry timeoutsUsed (not left): left = 3 - used, only when a real number came and only when no scoreboard "left" number exists. Else null (nothing drawn).
  function timeoutsLeft(left, used) { const l = toNum(left); if (l !== null) return timeouts(l); const u = toNum(used); return u === null ? null : timeouts(3 - u); }
  // v304: current drive vs the team with the ball. ESPN keeps `drives.current` = the previous team's FINISHED drive until the new drive has a play.
  // cur: a drive from drives() (or null); poss: abbreviation of the team with the ball (scoreboard) or ''.
  // active = the drive to show as current; last = a finished / other team's drive to list as "Last drive"; fresh = a new drive of `poss` with no plays yet.
  function driveView(cur, poss) {
    if (!cur) return { active: null, last: null, fresh: false };
    if (cur.result || (poss && cur.team && up(cur.team) !== up(poss))) return { active: null, last: cur, fresh: !!poss };
    return { active: cur, last: null, fresh: false };
  }
  // ---- line score: quarters 1-4, every overtime period added into one OT column, totals ----
  function lsVals(ls) { return (Array.isArray(ls) ? ls : []).map((x) => (x && typeof x === 'object' ? toNum(x.value !== undefined ? x.value : x.displayValue) : toNum(x))); }
  function lineScore(awayLS, homeLS, awayTot, homeTot) {
    const a = lsVals(awayLS), h = lsVals(homeLS), n = Math.max(a.length, h.length); if (!n) return null;
    const q = (arr, i) => (i < arr.length ? arr[i] : null), sum = (arr) => { let s = null; arr.slice(4).forEach((v) => { if (v !== null) s = (s || 0) + v; }); return s; };
    const cols = ['1', '2', '3', '4'], A = [0, 1, 2, 3].map((i) => q(a, i)), H = [0, 1, 2, 3].map((i) => q(h, i));
    if (n > 4) { cols.push('OT'); A.push(sum(a)); H.push(sum(h)); }
    const tot = (arr, t) => { const v = toNum(t); if (v !== null) return v; const k = arr.filter((x) => x !== null); return k.length ? k.reduce((s, x) => s + x, 0) : null; };
    return { cols, a: A, h: H, at: tot(a, awayTot), ht: tot(h, homeTot), ot: n > 4 ? n - 4 : 0 };
  }
  // ---- plays and drives ----
  const clockOf = (p) => { const q = p && p.period && toNum(p.period.number), c = p && p.clock && p.clock.displayValue; return (q ? (q > 4 ? (q === 5 ? 'OT' : (q - 4) + 'OT') : 'Q' + q) : '') + (c ? (q ? ' ' : '') + c : ''); };
  function playOf(p, teams, fix, drvHome) {
    const s = (p && p.start) || {}, f = fix || ((x) => x);
    const tid = s.team && (s.team.abbreviation || s.team.id); let offHome = drvHome === undefined ? null : drvHome;
    const sa = s.team ? (s.team.abbreviation ? f(up(s.team.abbreviation)) : teams && teams.ids && s.team.id !== undefined ? teams.ids[String(s.team.id)] : '') : '';
    if (sa && teams) { const t = up(sa); offHome = t === up(teams.home) ? true : t === up(teams.away) ? false : offHome; }
    const yl = spotYL(s, offHome, teams, fix);
    const dd = downText(s.down, s.distance, yl, offHome, teams ? teams.home : '', teams ? teams.away : '') || String(s.downDistanceText || s.shortDownDistanceText || '');
    return { id: String((p && p.id) || ''), text: String((p && (p.text || p.shortText)) || ''), type: String((p && p.type && p.type.text) || ''), dd, clock: clockOf(p), score: !!(p && p.scoringPlay), as: p ? toNum(p.awayScore) : null, hs: p ? toNum(p.homeScore) : null, yl, tid: tid || '' };
  }
  const NOTPLAY = /^(timeout|end period|end of half|end of game|end of regulation|coin toss|two-minute warning)/i;
  // Every drive once, in game order. ESPN can repeat the current drive as the last 'previous' one: kept once, marked current.
  function drives(sum, teams, fix) {
    const d = (sum && sum.drives) || {}, f = fix || ((x) => x), prev = Array.isArray(d.previous) ? d.previous : [], cur = d.current && typeof d.current === 'object' ? d.current : null;
    const out = [], at = {};
    const mk = (dr, isCur) => {
      if (!dr || typeof dr !== 'object') return;
      const team = dr.team && dr.team.abbreviation ? f(up(dr.team.abbreviation)) : dr.team && teams && teams.ids && dr.team.id !== undefined ? teams.ids[String(dr.team.id)] || '' : '', home = teams && team ? (up(team) === up(teams.home) ? true : up(team) === up(teams.away) ? false : null) : null;
      const id = String(dr.id || (dr.start && JSON.stringify(dr.start)) || out.length);
      const plays = (Array.isArray(dr.plays) ? dr.plays : []).map((p) => playOf(p, teams, fix, home)).filter((p) => p.text && !NOTPLAY.test(p.type));
      const desc = String(dr.description || ''), m = /(\d+)\s*plays?,\s*(-?\d+)\s*yards?(?:,\s*([\d:]+))?/i.exec(desc);
      const o = { id, team, home, result: String(dr.displayResult || dr.result || ''), score: !!dr.isScore, n: toNum(dr.offensivePlays) !== null ? toNum(dr.offensivePlays) : m ? +m[1] : null, yds: toNum(dr.yards) !== null ? toNum(dr.yards) : m ? +m[2] : null, time: String((dr.timeElapsed && dr.timeElapsed.displayValue) || (m && m[3]) || ''), desc, plays, cur: !!isCur };
      if (at[id] !== undefined) { const old = out[at[id]]; out[at[id]] = Object.assign(old, o.plays.length >= old.plays.length ? o : {}, { cur: old.cur || o.cur }); return; }
      at[id] = out.length; out.push(o);
    };
    prev.forEach((x) => mk(x, false)); if (cur) mk(cur, true);
    return out;
  }
  // "2 plays, 12 yds" for the situation row
  function driveLine(dr) { if (!dr) return ''; const b = []; if (dr.n !== null) b.push(dr.n + ' play' + (dr.n === 1 ? '' : 's')); if (dr.yds !== null) b.push(dr.yds + ' yd' + (Math.abs(dr.yds) === 1 ? '' : 's')); if (dr.time) b.push(dr.time); return b.join(', '); }
  // ---- status / clock text: "2nd 5:21", "Halftime", "Final", "Final/OT" ----
  function clockText(st) {
    st = st || {}; const ty = st.type || {}, s = String(ty.shortDetail || ty.detail || '');
    if (ty.state === 'post') { const m = /OT/i.exec(s) && /(\d*OT)/i.exec(s); return m ? 'Final/' + m[1].toUpperCase() : 'Final'; }
    if (ty.state === 'in') { const r = s.replace(/^(\d{1,2}:\d\d) - (.+)$/, '$2 $1'); if (r) return r; const q = toNum(st.period); return (q ? (q > 4 ? 'OT' : ordn(q)) : '') + (st.displayClock ? ' ' + st.displayClock : ''); }
    return s;
  }
  // ---- team stats side by side and the game leaders ----
  function teamStats(sum, teams, fix) {
    const bx = sum && sum.boxscore && Array.isArray(sum.boxscore.teams) ? sum.boxscore.teams : [], f = fix || ((x) => x); if (bx.length < 2) return [];
    const of = (side) => bx.find((t) => t.homeAway === side) || bx.find((t) => t.team && teams && up(f(up(t.team.abbreviation))) === up(side === 'home' ? teams.home : teams.away)) || (side === 'home' ? bx[1] : bx[0]);
    const A = of('away'), H = of('home'); if (!A || !H || A === H) return [];
    const hm = {}; (H.statistics || []).forEach((s) => { if (s && s.name) hm[s.name] = s; });
    return (A.statistics || []).filter((s) => s && s.name && hm[s.name] && s.displayValue !== undefined && hm[s.name].displayValue !== undefined).map((s) => ({ name: s.name, label: String(s.label || s.displayName || s.name), a: String(s.displayValue), h: String(hm[s.name].displayValue) }));
  }
  function leaders(sum, teams, fix) {
    const L = sum && Array.isArray(sum.leaders) ? sum.leaders : [], f = fix || ((x) => x), of = (abbr) => L.find((x) => x && x.team && up(f(up(x.team.abbreviation))) === up(abbr));
    const A = teams && of(teams.away), H = teams && of(teams.home); if (!A && !H) return [];
    const cats = []; [A, H].forEach((t) => ((t && t.leaders) || []).forEach((c) => { if (c && c.name && !cats.some((x) => x.name === c.name)) cats.push({ name: c.name, label: String(c.displayName || c.name) }); }));
    const want = ['passingYards', 'rushingYards', 'receivingYards'], pick = cats.filter((c) => want.includes(c.name)).sort((x, y) => want.indexOf(x.name) - want.indexOf(y.name));
    const one = (t, name) => { const c = t && (t.leaders || []).find((x) => x && x.name === name), p = c && c.leaders && c.leaders[0]; return p ? { who: String((p.athlete && (p.athlete.shortName || p.athlete.displayName)) || ''), val: String(p.displayValue || '') } : null; };
    return (pick.length ? pick : cats.slice(0, 3)).map((c) => ({ name: c.name, label: c.label.replace(/\s*yards$/i, ''), a: one(A, c.name), h: one(H, c.name) })).filter((r) => r.a || r.h);
  }
  const api = { spotYL, spotText, toGoal, downText, firstDownYL, fieldX, dirOf, timeouts, timeoutsLeft, driveView, lineScore, drives, driveLine, playOf, clockText, clockOf, teamStats, leaders };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  if (typeof document === 'undefined') { root.OddGV = api; return; }

  // ======================= browser part =======================
  const G = (n) => { try { return typeof root[n] !== 'undefined' ? root[n] : undefined; } catch (e) { return undefined; } };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hex = (c, d) => (/^#[0-9a-fA-F]{6}$/.test(c || '') ? c : d);
  const POLL = 15000, pollMs = () => (num(root.__gvPollMs) && root.__gvPollMs > 0 ? root.__gvPollMs : POLL); // __gvPollMs: test hook only (Playwright), never set by the app
  let CT = { home: '', away: '' }; // the open game's abbreviations, for the score on scoring plays
  let S = null; // { id, tab, sum, err, busy, at, timer, tick, curAll, open:Set, plays:Set, back }
  // the app's own globals (top-level consts in index.html are reachable by name from this classic script; guarded so the file never throws alone)
  const app = {
    game: (id) => { try { return typeof gameOf === 'function' ? gameOf(id) : null; } catch (e) { return null; } },
    sb: () => { try { return SB; } catch (e) { return ''; } },
    fix: (x) => { try { return ab(x); } catch (e) { return x; } },
    guest: () => { try { return GUEST(); } catch (e) { return !!root.__oddLock; } },
    cfb: () => { try { return !!CFB; } catch (e) { return false; } },
  };
  function css() {
    if (document.getElementById('gvcss')) return; const st = document.createElement('style'); st.id = 'gvcss';
    st.textContent = '#gvpage{position:fixed;inset:0;z-index:330;background:var(--bg,#0b0f17);color:var(--ink)}#gvpage[hidden]{display:none}'
      + '#gvpage .gvw{display:flex;flex-direction:column;height:100%;max-width:820px;margin:0 auto}'
      + '#gvpage .gvtop{display:flex;align-items:center;gap:10px;padding:calc(8px + env(safe-area-inset-top)) 12px 8px;border-bottom:1px solid var(--line);background:var(--bg)}'
      + '#gvpage .gvbk{min-width:44px;min-height:44px;padding:0 14px;border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--ink);font:700 15px system-ui;white-space:nowrap;cursor:pointer;flex:none}'
      + '#gvpage .gvstrip{flex:1;min-width:0;display:flex;flex-wrap:wrap;align-items:baseline;justify-content:flex-end;gap:2px 10px;font:700 15px/1.25 system-ui;font-variant-numeric:tabular-nums}#gvpage .gvstrip small{font:600 12.5px system-ui;color:var(--muted)}#gvpage .gvstrip .gvlv{color:var(--red)}'
      + '#gvpage .gvb{flex:1;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:10px 12px calc(28px + env(safe-area-inset-bottom));line-height:1.35}'
      + '#gvpage .gvhd{margin:0 0 8px}#gvpage .gvnote{text-align:center;font:700 12.5px system-ui;letter-spacing:.03em;color:var(--bc-dim);margin:0 0 4px;overflow-wrap:anywhere}'
      + '#gvpage .gvg{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:6px;text-align:center}'
      + '#gvpage .gvT{min-width:0}#gvpage .gvT img{width:40px;height:40px;object-fit:contain;display:block;margin:0 auto 2px}#gvpage .gvT b{display:block;font-size:19px;font-weight:900;letter-spacing:.02em}#gvpage .gvT b sup{font-size:11px;font-weight:700;color:var(--bc-dim);margin-right:2px;vertical-align:4px}#gvpage .gvT small{display:block;font-size:12.5px;color:var(--bc-dim);overflow-wrap:anywhere}#gvpage .gvbar{display:block;width:26px;height:3px;border-radius:2px;margin:2px auto 3px}'
      + '#gvpage .gvS{font:800 40px/1 system-ui;font-variant-numeric:tabular-nums;padding:0 2px;min-width:1ch}#gvpage .gvto{display:flex;gap:3px;justify-content:center;margin-top:6px}#gvpage .gvto i{display:block;width:9px;height:4px;border-radius:2px;background:var(--bc-text);opacity:.9}#gvpage .gvto i.u{opacity:.22}'
      + '#gvpage .gvC{min-width:0}#gvpage .gvC b{display:block;font-size:15px}#gvpage .gvC small{display:block;color:var(--bc-dim);font-size:12.5px;font-weight:600;overflow-wrap:anywhere}#gvpage .gvdot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#ef4444;margin-right:5px;vertical-align:middle}#gvpage .gvball{font-size:12px;margin-left:3px}'
      + '#gvpage .gvln{text-align:center;color:var(--muted);font-size:13.5px;margin:8px 0 10px;overflow-wrap:anywhere}'
      + '#gvpage .gvtabs{position:sticky;top:-10px;z-index:2;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));background:var(--bg);border-bottom:1px solid var(--line);margin:0 -12px 10px;padding:0 12px}'
      + '#gvpage .gvtab{min-height:46px;border:0;border-bottom:3px solid transparent;background:none;color:var(--muted);font:800 13.5px system-ui;letter-spacing:.06em;cursor:pointer;padding:0 2px}#gvpage .gvtab[aria-selected="true"]{color:var(--ink);border-bottom-color:var(--blue)}#gvpage .gvtab:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}'
      + '#gvpage .gvc{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px;margin:0 0 12px;min-width:0;overflow-wrap:anywhere}#gvpage .gvc>h3{margin:0 0 8px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}'
      + '#gvpage .gvsit{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px}#gvpage .gvsit b{font-size:17px}#gvpage .gvsit span{color:var(--muted);font-size:13.5px}'
      + '#gvpage .gvfld{display:block;width:100%;border-radius:10px;margin:2px 0 6px}#gvpage .gvcap{font-size:12px;color:var(--muted)}'
      + '#gvpage .gvpl{padding:8px 0;border-top:1px solid var(--line);font-size:14px}#gvpage .gvpl:first-child{border-top:0}#gvpage .gvpl .h{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 10px;font-size:12.5px;color:var(--muted);font-weight:700}#gvpage .gvpl .h .n{font-variant-numeric:tabular-nums}#gvpage .gvpl.sc{background:rgba(245,197,66,.13);border-radius:8px;padding-left:8px;padding-right:8px}'
      + '#gvpage .gvpill{display:inline-block;font:800 11px system-ui;padding:1px 7px;border-radius:999px;border:1px solid #c9a227;color:#c9a227;margin-right:6px;letter-spacing:.03em}'
      + '#gvpage .gvbtn{display:block;width:100%;min-height:44px;margin-top:8px;border:1px solid var(--line);border-radius:12px;background:var(--panel2);color:var(--ink);font:700 14px system-ui;cursor:pointer}'
      + '#gvpage table.gvls{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}#gvpage .gvls th,#gvpage .gvls td{padding:7px 4px;border-bottom:1px solid var(--line);text-align:right}#gvpage .gvls th{font-size:12px;color:var(--muted);font-weight:700}#gvpage .gvls .l{text-align:left}#gvpage .gvls tr:last-child td{border-bottom:0}#gvpage .gvls td.t{font-weight:800}'
      + '#gvpage .gvdr{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 10px;width:100%;min-height:44px;padding:8px 2px;border:0;border-top:1px solid var(--line);background:none;color:var(--ink);font:14px system-ui;text-align:left;cursor:pointer}#gvpage .gvdr:first-of-type{border-top:0}#gvpage .gvdr .l{flex:1 1 auto;min-width:0}#gvpage .gvdr .n{margin-left:auto;text-align:right;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}#gvpage .gvdr .r{font-weight:800}#gvpage .gvdr .n::after{content:" ›";color:var(--muted)}#gvpage .gvdr[aria-expanded="true"] .n::after{content:" ▾"}'
      + '#gvpage .gvdx{margin:0 0 8px 8px;padding-left:10px;border-left:3px solid var(--line)}'
      + '#gvpage .gvst{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:0 14px;font-size:14px}#gvpage .gvst [role=row]>*{padding:7px 0;border-bottom:1px solid var(--line)}#gvpage .gvst [role=row]:last-child>*{border-bottom:0}#gvpage .gvst .h{font-size:12px;color:var(--muted);font-weight:700}#gvpage .gvst .n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}#gvpage .gvst .l{text-align:left;min-width:0}'
      + '#gvpage .gvld{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px 12px}#gvpage .gvld>div{min-width:0}#gvpage .gvld small{display:block;color:var(--muted);font-size:12px}#gvpage .gvld b{display:block}'
      + '#gvpage .gvrow{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:2px 10px;padding:7px 0;border-top:1px solid var(--line)}#gvpage .gvrow:first-of-type{border-top:0}#gvpage .gvrow .l{text-align:left;min-width:0}#gvpage .gvrow .n{text-align:right;margin-left:auto;font-variant-numeric:tabular-nums;font-weight:700}'
      + '#gvpage .gvmsg{color:var(--muted);font-size:14px;padding:4px 0}#gvpage .gvact{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}#gvpage .gvact>*{min-height:44px}#gvpage .gvact .nbet{margin-top:0}#gvpage .gvchips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}#gvpage .gvchips .nw{min-height:36px}'
      + '#gvpage .gvwide{display:block}'
      + '@media (min-width:820px){#gvpage .gvwide{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:0 14px;align-items:start}}'
      + '@media (min-width:900px){#gvpage .gvw{max-width:1200px}}@media (min-width:1500px){#gvpage .gvw{max-width:1360px}}';
    document.head.appendChild(st);
  }
  function el() { let o = document.getElementById('gvpage'); if (!o) { css(); o = document.createElement('div'); o.id = 'gvpage'; o.hidden = true; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Game'); o.addEventListener('click', onClick); o.addEventListener('keydown', onKey); document.body.appendChild(o); } return o; }
  // ---- what the view shows: the scoreboard game (always) + the summary (once loaded) ----
  function model() {
    const g = app.game(S.id); if (!g) return null; const j = S.sum, h = j && j.header && j.header.competitions && j.header.competitions[0];
    const cs = (h && h.competitors) || [], cH = cs.find((c) => c.homeAway === 'home'), cA = cs.find((c) => c.homeAway === 'away'), fix = app.fix;
    const teams = { home: g.home.abbr, away: g.away.abbr, ids: {} }; if (cH && cH.team && cH.team.id !== undefined) teams.ids[String(cH.team.id)] = g.home.abbr; if (cA && cA.team && cA.team.id !== undefined) teams.ids[String(cA.team.id)] = g.away.abbr;
    const st = (h && h.status) || null, ty = (st && st.type) || {}, state = ty.state || g.state;
    const live = state === 'in', pre = state === 'pre', post = state === 'post';
    const sc = (c, t) => (c && toNum(c.score) !== null ? toNum(c.score) : t.score);
    const sit = (j && j.situation) || (h && h.situation) || null, gs = g.state === 'in' ? g.sit : null;
    const dl = j ? drives(j, teams, fix) : [], cur = dl.find((d) => d.cur) || null;
    let poss = '';
    if (live) {
      const pid = sit && sit.possession ? String(sit.possession) : ''; if (pid) { if (cH && cH.team && String(cH.team.id) === pid) poss = g.home.abbr; else if (cA && cA.team && String(cA.team.id) === pid) poss = g.away.abbr; }
      if (!poss && cH && cH.possession === true) poss = g.home.abbr; if (!poss && cA && cA.possession === true) poss = g.away.abbr;
      if (!poss && gs && gs.poss) poss = gs.poss; if (!poss && cur && cur.team && !cur.result) poss = cur.team;
    }
    const offHome = poss === g.home.abbr ? true : poss === g.away.abbr ? false : null;
    let yl = null, down = null, dist = null, ddRaw = '';
    if (live) {
      if (sit) { yl = spotYL(sit, offHome, teams, fix); down = toNum(sit.down); dist = toNum(sit.distance); ddRaw = String(sit.downDistanceText || ''); }
      if (yl === null && gs) { yl = spotYL({ yardLine: gs.yl }, offHome, teams, fix); if (down === null) { down = toNum(gs.down); dist = toNum(gs.dist); } if (!ddRaw) ddRaw = String(gs.ptxt || ''); }
    }
    const dd = live ? (downText(down, dist, yl, offHome, g.home.abbr, g.away.abbr) || ddRaw) : '';
    const to = (side) => { const v = sit && sit[side + 'Timeouts'] !== undefined ? sit[side + 'Timeouts'] : gs ? gs[side === 'home' ? 'hto' : 'ato'] : null, c = side === 'home' ? cH : cA; return live ? timeoutsLeft(v, c && c.timeoutsUsed) : null; };
    const note = j && ((j.header && j.header.gameNote) || (h && Array.isArray(h.notes) && h.notes[0] && h.notes[0].headline)) || '';
    const tv = (g.tv && g.tv.length ? g.tv : (h && Array.isArray(h.broadcasts) ? h.broadcasts.map((b) => b && b.media && b.media.shortName).filter(Boolean) : [])).slice(0, 3);
    const vn = j && j.gameInfo && j.gameInfo.venue, venue = vn ? [vn.fullName, vn.address && [vn.address.city, vn.address.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ') : '';
    const ls = h ? lineScore(cA && cA.linescores, cH && cH.linescores, cA && cA.score, cH && cH.score) : null;
    const clock = pre ? new Date(g.start).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : post ? (st ? clockText(st) : 'Final') : st ? clockText(st) : String(g.detail || 'Live').replace(/^(\d{1,2}:\d\d) - (.+)$/, '$2 $1');
    const dv = live ? driveView(cur, poss) : { active: cur, last: null, fresh: false };
    return { g, j, h, teams, live, pre, post, as: sc(cA, g.away), hs: sc(cH, g.home), poss, offHome, yl, down, dist, dd, ato: to('away'), hto: to('home'), note: String(note || ''), tv, venue, ls, clock, dl, cur, active: dv.active, last: dv.last, fresh: dv.fresh };
  }
  // ---- pieces ----
  const lineTxt = (g) => { try { return lineText(g); } catch (e) { return ''; } };
  function strip(M) { const g = M.g; return M.pre ? `<span>${esc(g.away.abbr)} at ${esc(g.home.abbr)}</span><small>${esc(M.clock)}</small>` : `<span>${esc(g.away.abbr)} ${esc(M.as)} – ${esc(M.hs)} ${esc(g.home.abbr)}</span><small${M.live ? ' class="gvlv"' : ''}>${esc(M.clock)}</small>`; }
  function header(M) {
    const g = M.g, bc = (() => { try { return bcCls(); } catch (e) { return 'bc bc-oddable'; } })();
    const tos = (n) => (n === null ? '' : `<div class="gvto" aria-label="${n} timeout${n === 1 ? '' : 's'} left">${[0, 1, 2].map((i) => `<i class="${i < n ? '' : 'u'}"></i>`).join('')}</div>`);
    const team = (t) => `<div class="gvT">${t.logo ? `<img src="${esc(t.logo)}" alt="">` : ''}<b>${t.rank ? `<sup>#${+t.rank}</sup>` : ''}${esc(t.abbr)}${M.poss === t.abbr ? '<span class="gvball" role="img" aria-label="has the ball">🏈</span>' : ''}</b>${hex(t.color, '') ? `<i class="gvbar" style="background:${hex(t.color, '')}"></i>` : ''}<small>${esc(t.name || '')}</small>${t.record ? `<small>${esc(t.record)}</small>` : ''}</div>`;
    const score = (v, n) => `<div><div class="gvS">${M.pre ? '' : esc(v)}</div>${tos(n)}</div>`;
    const mid = M.pre ? `<b>${esc(new Date(g.start).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))}</b><small>${esc(M.clock)}</small>` : `<b>${M.live ? '<i class="gvdot" aria-hidden="true"></i>' : ''}${esc(M.clock)}</b>${M.live ? '<small>Live</small>' : ''}`;
    return `<div class="gvhd scc ${bc}">${M.note ? `<div class="gvnote">${esc(M.note)}</div>` : ''}<div class="gvg">${team(g.away)}${score(M.as, M.ato)}<div class="gvC">${mid}</div>${score(M.hs, M.hto)}${team(g.home)}</div></div>`;
  }
  function lineRow(M) { const g = M.g, b = []; if (M.tv.length) b.push('📺 ' + M.tv.join(', ')); const l = lineTxt(g); if (l) b.push(l); if (num(g.total)) b.push('O/U ' + g.total); return b.length ? `<div class="gvln">${esc(b.join(' · '))}</div>` : ''; }
  function tabs() { const T = [['game', 'GAME'], ['stats', 'STATS'], ['plays', 'PLAYS'], ['odds', 'ODDS']]; return `<div class="gvtabs" role="tablist" aria-label="Game sections">${T.map(([k, l]) => `<button type="button" class="gvtab" role="tab" id="gvt-${k}" aria-controls="gvp" aria-selected="${S.tab === k}" tabindex="${S.tab === k ? 0 : -1}" data-tab="${k}" data-k="tab-${k}">${l}</button>`).join('')}</div>`; }
  function field(M) {
    const g = M.g, ca = hex(g.away.color, '#3b4a6b'), ch = hex(g.home.color, '#5b3a8c'), o = [];
    o.push('<rect x="0" y="0" width="120" height="50" fill="#1e6a3f"/>');
    for (let i = 0; i < 10; i++) if (i % 2) o.push(`<rect x="${10 + i * 10}" y="0" width="10" height="50" fill="#22744a"/>`);
    o.push(`<rect x="0" y="0" width="10" height="50" fill="${ca}"/><rect x="110" y="0" width="10" height="50" fill="${ch}"/>`);
    o.push(`<text transform="rotate(-90 5 25)" x="5" y="25" text-anchor="middle" dominant-baseline="central" font-size="4.6" font-weight="800" fill="#fff">${esc(g.away.abbr)}</text><text transform="rotate(90 115 25)" x="115" y="25" text-anchor="middle" dominant-baseline="central" font-size="4.6" font-weight="800" fill="#fff">${esc(g.home.abbr)}</text>`);
    for (let y = 0; y <= 100; y += 5) o.push(`<line x1="${10 + y}" y1="0" x2="${10 + y}" y2="50" stroke="#fff" stroke-width="${y % 10 ? 0.15 : 0.3}" opacity="${y % 10 ? 0.3 : 0.65}"/>`);
    for (let y = 10; y <= 90; y += 10) { const n = y <= 50 ? y : 100 - y; o.push(`<text x="${10 + y}" y="6" text-anchor="middle" font-size="3.6" font-weight="700" fill="#fff" opacity=".8">${n}</text><text x="${10 + y}" y="47" text-anchor="middle" font-size="3.6" font-weight="700" fill="#fff" opacity=".8">${n}</text>`); }
    if (num(M.yl)) {
      const xb = fieldX(M.yl), fd = firstDownYL(M.yl, M.dist, M.offHome), dr = dirOf(M.offHome);
      if (fd !== null && M.down) o.push(`<line class="gvfd" data-yl="${fd}" x1="${fieldX(fd)}" y1="0" x2="${fieldX(fd)}" y2="50" stroke="#facc15" stroke-width="0.8"/>`);
      o.push(`<line class="gvlos" data-yl="${M.yl}" x1="${xb}" y1="0" x2="${xb}" y2="50" stroke="#7dd3fc" stroke-width="0.8"/>`);
      if (dr) o.push(`<path class="gvdir" data-dir="${dr}" d="M${xb + dr * 3} 25 h${dr * 9} m${-dr * 2.4} -2.2 l${dr * 2.4} 2.2 l${-dr * 2.4} 2.2" fill="none" stroke="#fff" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round"/>`);
      o.push(`<ellipse class="gvball2" data-yl="${M.yl}" cx="${xb}" cy="25" rx="2.6" ry="1.6" fill="#8b4513" stroke="#fff" stroke-width="0.45"/>`);
    }
    const spot = num(M.yl) ? spotText(M.yl, g.home.abbr, g.away.abbr) : '';
    return `<svg class="gvfld" viewBox="0 0 120 50" role="img" aria-label="Field: ${esc(g.away.abbr)} end zone on the left, ${esc(g.home.abbr)} end zone on the right${spot ? ', ball at ' + esc(spot) : ''}${M.poss ? ', ' + esc(M.poss) + ' moving ' + (M.offHome ? 'left' : 'right') : ''}">${o.join('')}</svg>`
      + `<div class="gvcap">Blue line = line of scrimmage, yellow = first down, arrow = where ${M.poss ? esc(M.poss) : 'the offense'} is going. Drawn by Oddable from ESPN's ball spot.</div>`;
  }
  function playHtml(p) { return `<div class="gvpl${p.score ? ' sc' : ''}"><div class="h"><span>${p.score ? '<span class="gvpill">SCORE</span>' : ''}${esc(p.dd || p.type || '')}</span><span class="n">${esc(p.clock)}${p.score && p.as !== null && p.hs !== null ? ' · ' + esc(CT.away) + ' ' + esc(p.as) + '–' + esc(p.hs) + ' ' + esc(CT.home) : ''}</span></div><div>${esc(p.text)}</div></div>`; }
  function driveRow(d, key, lead) {
    const open = S.open.has(key), meta = [d.n !== null ? d.n + ' play' + (d.n === 1 ? '' : 's') : '', d.yds !== null ? d.yds + ' yds' : '', d.time].filter(Boolean).join(' · ');
    const body = open ? `<div class="gvdx" id="gvdx-${esc(key)}">${d.plays.length ? d.plays.map(playHtml).join('') : '<div class="gvmsg">No plays listed for this drive.</div>'}<button type="button" class="gvbtn" data-drv="${esc(key)}" data-k="cl-${esc(key)}">‹ Collapse</button></div>` : '';
    return `<button type="button" class="gvdr" data-drv="${esc(key)}" data-k="dr-${esc(key)}" aria-expanded="${open}" aria-controls="gvdx-${esc(key)}"><span class="l"><b>${lead ? esc(lead) + ' · ' : ''}${esc(d.team || '–')}</b> · <span class="r">${esc(d.result || (d.cur ? 'In progress' : ''))}</span></span><span class="n">${esc(meta)}</span></button>${body}`;
  }
  function lsTable(M) {
    const L = M.ls; if (!L) return ''; const g = M.g, cell = (v) => (v === null ? '' : esc(v));
    return `<section class="gvc"><h3>Line score</h3><table class="gvls"><thead><tr><th class="l" scope="col">Team</th>${L.cols.map((c) => `<th scope="col">${c}</th>`).join('')}<th scope="col">Tot</th></tr></thead><tbody><tr><td class="l">${esc(g.away.abbr)}</td>${L.a.map((v) => `<td>${cell(v)}</td>`).join('')}<td class="t">${cell(L.at)}</td></tr><tr><td class="l">${esc(g.home.abbr)}</td>${L.h.map((v) => `<td>${cell(v)}</td>`).join('')}<td class="t">${cell(L.ht)}</td></tr></tbody></table>${L.ot > 1 ? `<div class="gvcap" style="margin-top:4px">OT = all ${L.ot} overtime periods added together.</div>` : ''}</section>`;
  }
  function failNote() { return S.err ? `<section class="gvc" role="status"><div class="gvmsg">Live detail is not available right now.</div><button type="button" class="gvbtn" data-act="retry" data-k="retry">Retry</button></section>` : ''; }
  function loading() { return !S.sum && !S.err ? '<div class="gvmsg" role="status">Loading game detail…</div>' : ''; }
  function tabGame(M) {
    const g = M.g;
    if (M.pre) return `<section class="gvc"><h3>Kickoff</h3><div class="gvrow"><span class="l">${esc(new Date(g.start).toLocaleString(undefined, { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span></div>${M.venue ? `<div class="gvrow"><span class="l">${esc(M.venue)}</span></div>` : ''}<div class="gvmsg" style="margin-top:6px">Game has not started.</div></section>${S.err ? failNote() : ''}`;
    const left = [], right = [];
    if (M.live && (M.poss || M.dd)) {
      const dl = driveLine(M.active && M.active.team === M.poss ? M.active : null);
      left.push(`<section class="gvc"><div class="gvsit"><b>${M.poss ? '🏈 ' + esc(M.poss) + ' ball' : ''}</b><b>${esc(M.dd)}</b>${dl ? `<span>Drive: ${esc(dl)}</span>` : ''}</div></section>`);
    }
    if (M.live && num(M.yl)) left.push(`<section class="gvc">${field(M)}</section>`);
    if (M.live && (M.fresh || (M.active && !M.active.plays.length))) {
      const t = M.fresh ? M.poss : M.active.team; // v304: the new drive has no play yet (ESPN still sends the finished one as drives.current)
      left.push(`<section class="gvc"><h3>Current drive${t ? ' · ' + esc(t) : ''}</h3><div class="gvmsg">New drive: no plays yet</div>${M.dd ? `<div class="gvrow"><span class="l">Starting spot</span><span class="n">${esc(M.dd)}</span></div>` : ''}</section>`);
    } else if (M.live && M.active && M.active.plays.length) {
      const pl = M.active.plays.slice().reverse(), shown = S.curAll ? pl : pl.slice(0, 3);
      left.push(`<section class="gvc"><h3>Current drive${M.active.team ? ' · ' + esc(M.active.team) : ''}</h3>${shown.map(playHtml).join('')}${pl.length > 3 ? `<button type="button" class="gvbtn" data-act="curall" data-k="curall" aria-expanded="${!!S.curAll}">${S.curAll ? 'Show fewer' : 'Show the whole drive (' + pl.length + ' plays)'}</button>` : ''}</section>`);
    }
    right.push(lsTable(M));
    const scoring = M.dl.filter((d) => d.score);
    if (scoring.length) right.push(`<section class="gvc"><h3>Scoring drives</h3>${scoring.map((d) => driveRow(d, 's' + d.id)).join('')}</section>`);
    else if (S.sum && Array.isArray(S.sum.scoringPlays) && S.sum.scoringPlays.length && !M.dl.length) right.push(`<section class="gvc"><h3>Scoring plays</h3>${S.sum.scoringPlays.map((p) => playHtml(playOf(Object.assign({ scoringPlay: true }, p), M.teams, app.fix))).join('')}</section>`);
    if (M.dl.length) right.push(`<section class="gvc"><h3>All drives</h3>${M.last ? driveRow(M.last, 'l' + M.last.id, 'Last drive') : ''}${M.dl.slice().reverse().filter((d) => d !== M.last).map((d) => driveRow(d, 'a' + d.id)).join('')}</section>`);
    const body = `<div class="gvwide"><div>${left.join('')}</div><div>${right.join('')}</div></div>`;
    return failNote() + loading() + body + (M.post && !left.length && !right.join('') && S.sum ? '<div class="gvmsg">No game detail from ESPN for this game.</div>' : '');
  }
  function tabStats(M) {
    if (M.pre) return '<section class="gvc"><div class="gvmsg">Available at kickoff.</div></section>';
    if (!S.sum) return failNote() + loading();
    const g = M.g, rows = teamStats(S.sum, M.teams, app.fix), L = leaders(S.sum, M.teams, app.fix), o = [];
    if (rows.length) o.push(`<section class="gvc"><h3>Team stats</h3><div class="gvst" role="table" aria-label="Team stats"><div role="row" style="display:contents"><span class="h l" role="columnheader">Stat</span><span class="h n" role="columnheader">${esc(g.away.abbr)}</span><span class="h n" role="columnheader">${esc(g.home.abbr)}</span></div>${rows.map((r) => `<div role="row" style="display:contents"><span class="l" role="cell">${esc(r.label)}</span><span class="n" role="cell">${esc(r.a)}</span><span class="n" role="cell">${esc(r.h)}</span></div>`).join('')}</div></section>`);
    if (L.length) o.push(`<section class="gvc"><h3>Game leaders</h3>${L.map((r) => `<div style="margin:0 0 10px"><b style="display:block;margin-bottom:4px">${esc(r.label)}</b><div class="gvld">${[[g.away.abbr, r.a], [g.home.abbr, r.h]].map(([t, x]) => `<div><small>${esc(t)}</small>${x ? `<b>${esc(x.who)}</b><span>${esc(x.val)}</span>` : '<span class="gvmsg">–</span>'}</div>`).join('')}</div></div>`).join('')}</section>`);
    return failNote() + (o.join('') || '<section class="gvc"><div class="gvmsg">No team stats from ESPN for this game yet.</div></section>');
  }
  function tabPlays(M) {
    if (M.pre) return '<section class="gvc"><div class="gvmsg">Available at kickoff.</div></section>';
    if (!S.sum) return failNote() + loading();
    const D = M.live ? M.dl.slice().reverse() : M.dl;
    if (!D.length) {
      const flat = (Array.isArray(S.sum.plays) ? S.sum.plays : []).map((p) => playOf(p, M.teams, app.fix)).filter((p) => p.text && !NOTPLAY.test(p.type)); const F = M.live ? flat.reverse() : flat;
      return failNote() + `<section class="gvc"><h3>Play by play</h3>${F.length ? F.map(playHtml).join('') : '<div class="gvmsg">No plays from ESPN for this game yet.</div>'}</section>`;
    }
    return failNote() + D.map((d) => { const P = M.live ? d.plays.slice().reverse() : d.plays; const meta = [d.n !== null ? d.n + ' plays' : '', d.yds !== null ? d.yds + ' yds' : '', d.time].filter(Boolean).join(' · '); return `<section class="gvc"><h3>${esc(d.team || 'Drive')}${d.result ? ' · ' + esc(d.result) : d.cur ? ' · In progress' : ''}${meta ? ` <span style="text-transform:none;letter-spacing:0;font-weight:600">(${esc(meta)})</span>` : ''}</h3>${P.length ? P.map(playHtml).join('') : '<div class="gvmsg">No plays listed for this drive.</div>'}</section>`; }).join('');
  }
  function tabOdds(M) {
    const g = M.g, o = [], pc = S.sum && Array.isArray(S.sum.pickcenter) ? S.sum.pickcenter[0] : null, rows = [];
    const l = lineTxt(g); if (l) rows.push(['Spread', l]); else if (g.line === null && !pc) rows.push(['Spread', 'No line posted']);
    if (num(g.total)) rows.push(['Total', 'O/U ' + g.total]);
    const ml = (x) => { const v = toNum(x); return v === null ? '' : (v > 0 ? '+' : '') + v; };
    if (pc && pc.awayTeamOdds && pc.homeTeamOdds && (ml(pc.awayTeamOdds.moneyLine) || ml(pc.homeTeamOdds.moneyLine))) rows.push(['Moneyline', [ml(pc.awayTeamOdds.moneyLine) ? g.away.abbr + ' ' + ml(pc.awayTeamOdds.moneyLine) : '', ml(pc.homeTeamOdds.moneyLine) ? g.home.abbr + ' ' + ml(pc.homeTeamOdds.moneyLine) : ''].filter(Boolean).join(' · ') + (pc.provider && pc.provider.name ? ' (' + pc.provider.name + ')' : '')]);
    if (!l && pc && pc.details) rows.push(['Spread', String(pc.details) + (pc.provider && pc.provider.name ? ' (' + pc.provider.name + ')' : '')]);
    if (!num(g.total) && pc && toNum(pc.overUnder) !== null) rows.push(['Total', 'O/U ' + toNum(pc.overUnder)]);
    o.push(`<section class="gvc"><h3>Lines</h3>${rows.map(([k, v]) => `<div class="gvrow"><span class="l">${esc(k)}</span><span class="n">${esc(v)}</span></div>`).join('')}${g.books ? `<div class="gvrow"><span class="l">Books</span><span class="n">${+g.books.n} books, consensus line</span></div>` : ''}</section>`);
    if (app.guest()) {
      const line = g.state === 'post' ? "Sign up free to see how Oddable's pick did on this game" : "Sign up free to see Oddable's pick for this game";
      o.push(`<section class="gvc"><h3>Oddable's pick</h3>${typeof gk === 'function' ? gk(line, 'gv:' + g.id, { one: 1 }) : ''}</section>`);
    } else {
      try {
        const p = pred(g), bits = []; if (p.mh !== undefined && p.mh !== null) bits.push('Model ' + byText(g, p.mh));
        const chip = root.OddEdge && root.OddEdge.chip ? root.OddEdge.chip(g) : '';
        o.push(`<section class="gvc"><h3>Oddable's pick</h3><div class="nbr"><i style="width:${p.pa * 100}%;background:#7c6ad8"></i><i style="width:${p.ph * 100}%;background:#4fd18b"></i></div><div class="npr"><span>${esc(g.away.abbr)} ${pct(p.pa)}</span><span>${pct(p.ph)} ${esc(g.home.abbr)}</span></div>${takeHtml(g, p)}${bits.length ? `<div class="gvrow"><span class="l">${esc(bits.join(' · '))}</span></div>` : ''}${chip ? `<div class="gvchips">${chip}</div>` : ''}</section>`);
      } catch (e) {}
      let mine = false, pinned = false; try { mine = betGids().has(String(g.id)); pinned = PIN.includes(g.id); } catch (e) {}
      o.push(`<div class="gvact">${mine ? '<button type="button" class="nw on" disabled>📌 My bet</button>' : `<button type="button" class="nw${pinned ? ' on' : ''}" data-act="watch" data-k="watch" aria-pressed="${pinned}">${pinned ? '📌 Watching' : '📍 Watch'}</button>`}</div>${g.state === 'post' ? '' : '<button type="button" class="nbet" data-act="bet" data-k="bet">＋ Add bet</button>'}`);
    }
    return o.join('');
  }
  // ---- paint, keeping the scroll and the focused control ----
  function paint() {
    if (!S) return; const o = el(), M = model(); if (!M) { close(true); return; } CT = { home: M.g.home.abbr, away: M.g.away.abbr };
    const panel = S.tab === 'stats' ? tabStats(M) : S.tab === 'plays' ? tabPlays(M) : S.tab === 'odds' ? tabOdds(M) : tabGame(M);
    const html = `<div class="gvw"><div class="gvtop"><button type="button" class="gvbk" data-act="close" data-k="back">‹ Back</button><div class="gvstrip" aria-live="off">${strip(M)}</div></div><div class="gvb">${header(M)}${lineRow(M)}${tabs()}<div id="gvp" role="tabpanel" aria-labelledby="gvt-${S.tab}">${panel}</div></div></div>`;
    if (html === S.last) return; S.last = html;
    const b0 = o.querySelector('.gvb'), y = b0 ? b0.scrollTop : 0, a = document.activeElement, fk = a && o.contains(a) && a.getAttribute ? a.getAttribute('data-k') : null;
    o.innerHTML = html; o.setAttribute('aria-label', M.g.away.abbr + ' at ' + M.g.home.abbr);
    const b1 = o.querySelector('.gvb'); if (b1) b1.scrollTop = y;
    if (fk) { const f = o.querySelector('[data-k="' + fk + '"]'); if (f) try { f.focus({ preventScroll: true }); } catch (e) {} }
  }
  // ---- data: one request at a time, 15 s apart while live and visible ----
  function stopTimer() { if (S) { clearTimeout(S.timer); S.timer = null; } }
  function isLive() { const M = S && model(); return !!(M && M.live); }
  function sched() { stopTimer(); if (!S || document.hidden) return; const M = model(); if (!M) return; if (M.live) S.timer = setTimeout(load, pollMs()); else if (M.pre) S.timer = setTimeout(() => { if (S && !S.busy) { const g = app.game(S.id); if (g && g.state === 'in') load(); else sched(); } }, pollMs()); /* before kickoff: no request, only a look at the scoreboard the app already keeps */ }
  async function load() {
    if (!S || S.busy) return; stopTimer(); const id = S.id, me = S; me.busy = true; me.reqs = (me.reqs || 0) + 1;
    let j = null, err = false;
    try { const r = await fetch(app.sb() + 'summary?event=' + encodeURIComponent(id), { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); j = await r.json(); if (!j || typeof j !== 'object') throw new Error('bad'); } catch (e) { err = true; }
    if (S !== me) return; // closed or another game opened meanwhile
    me.busy = false; if (err) me.err = true; else { me.sum = j; me.err = false; me.at = Date.now(); }
    paint(); sched();
  }
  // ---- open / close ----
  function open(id, tab) {
    id = String(id || ''); const g = app.game(id); if (!g) return false;
    if (S && S.id === id) { if (tab) setTab(tab); return true; }
    const had = !!S; if (S) stopTimer();
    S = { id, tab: ['game', 'stats', 'plays', 'odds'].includes(tab) ? tab : 'game', sum: null, err: false, busy: false, open: new Set(), curAll: false, last: '', ret: document.activeElement, reqs: 0 };
    const o = el(); o.hidden = false; paint();
    if (!had) { try { history.pushState(Object.assign({}, history.state || {}, { oddgv: id }), ''); } catch (e) {} }
    try { o.querySelector('.gvbk').focus({ preventScroll: true }); } catch (e) {}
    load(); return true;
  }
  function close(noHist) {
    if (!S) return; const ret = S.ret, id = S.id; stopTimer(); S = null;
    const o = document.getElementById('gvpage'); if (o) { o.hidden = true; o.innerHTML = ''; }
    if (!noHist) { try { if (history.state && history.state.oddgv) { history.back(); } } catch (e) {} }
    try { const c = document.querySelector('[data-gv="' + String(id).replace(/[^\w-]/g, '') + '"]'); const t = ret && document.contains(ret) ? ret : c; if (t && t.focus) t.focus({ preventScroll: true }); } catch (e) {}
  }
  function setTab(k) { if (!S || !['game', 'stats', 'plays', 'odds'].includes(k)) return; S.tab = k; paint(); try { const b = el().querySelector('.gvb'), t = el().querySelector('.gvtabs'); if (b && t && b.scrollTop > t.offsetTop) b.scrollTop = t.offsetTop; } catch (e) {} }
  window.addEventListener('popstate', () => { if (S && !(history.state && history.state.oddgv)) close(true); });
  document.addEventListener('visibilitychange', () => { if (!S) return; if (document.hidden) stopTimer(); else if (isLive() && !S.busy) load(); else sched(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S) { const ed = document.getElementById('edgepage'); if (ed && !ed.hidden) return; /* the Edge view on top closes first */ e.preventDefault(); close(); } });
  // a locked card inside the view opens the sign-up / pay sheet (gate.js, z 200): close the view first so the sheet is on top. Registered before gate.js.
  document.addEventListener('click', (e) => { if (!S) return; const t = e.target && e.target.closest ? e.target.closest('#gvpage [data-gt]') : null; if (t) close(); }, true);
  function onClick(e) {
    const t = e.target && e.target.closest ? e.target : null; if (!t || !S) return;
    const tb = t.closest('[data-tab]'); if (tb) { setTab(tb.getAttribute('data-tab')); try { el().querySelector('[data-tab="' + S.tab + '"]').focus({ preventScroll: true }); } catch (x) {} return; }
    const dv = t.closest('[data-drv]'); if (dv) { const k = dv.getAttribute('data-drv'); if (S.open.has(k)) S.open.delete(k); else S.open.add(k); const was = dv.classList.contains('gvbtn'); paint(); if (was) { try { const r = el().querySelector('[data-k="dr-' + k + '"]'); if (r) { r.focus({ preventScroll: true }); r.scrollIntoView({ block: 'nearest' }); } } catch (x) {} } return; }
    const a = t.closest('[data-act]'); if (!a) return; const act = a.getAttribute('data-act'), id = S.id;
    if (act === 'close') close();
    else if (act === 'retry') { S.err = false; S.last = ''; paint(); load(); }
    else if (act === 'curall') { S.curAll = !S.curAll; paint(); }
    else if (act === 'watch') { try { pinToggle(id); } catch (x) {} S.last = ''; paint(); }
    else if (act === 'bet') { close(); setTimeout(() => { try { betFromGame(id); } catch (x) {} }, 0); }
  }
  function onKey(e) {
    const t = e.target; if (!t || !t.getAttribute || t.getAttribute('role') !== 'tab') return;
    const K = ['game', 'stats', 'plays', 'odds'], i = K.indexOf(S.tab); let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % 4; else if (e.key === 'ArrowLeft') n = (i + 3) % 4; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = 3; if (n < 0) return;
    e.preventDefault(); setTab(K[n]); try { el().querySelector('[data-tab="' + K[n] + '"]').focus({ preventScroll: true }); } catch (x) {}
  }
  // ---- which tap opens the view: a tap on a game card's own surface (Games view #nb, Live page #livepage), never on its buttons, chips, links, team names or locked cards ----
  const CTRL = 'button,a,input,select,textarea,summary,details,label,[onclick],[data-team],[role="button"],[data-gt],.glk';
  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target : null; if (!t || e.defaultPrevented) return; const c = t.closest('[data-gv]'); if (!c || !c.closest('#nb,#livepage')) return;
    const hit = t.closest(CTRL); if (hit && hit !== c && c.contains(hit)) return;
    try { const s = window.getSelection && window.getSelection(); if (s && String(s).length > 2 && c.contains(s.anchorNode)) return; } catch (x) {}
    open(c.getAttribute('data-gv'));
  });
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute && e.target.hasAttribute('data-gv') && e.target.closest('#nb,#livepage')) { e.preventDefault(); open(e.target.getAttribute('data-gv')); } });
  root.OddGV = Object.assign(api, { open, close, paint: () => { if (S) { S.last = ''; paint(); } }, isOpen: () => !!S, _state: () => S, POLL });
})(typeof window !== 'undefined' ? window : globalThis);
