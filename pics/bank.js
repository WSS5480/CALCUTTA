// Oddable BANKROLL CHALLENGE (v308, Dec 5 2026): the phone screens of the group betting game. Fetched by pics/groups.js the first time a member taps the
// The Betters Club card on a group's Games screen (bank.js?v=<GDV>). Draws #obank exactly over the Groups screen, like Head-to-Head (pics/duel.js).
// Everything comes from the server (odds-api/bank.js, POST /bank/<op> with the group id `g`): the slate, the lines and prices (ESPN, real sportsbook odds),
// the results, the standings, the pot and the season board. This file only shows them and sends taps. No money moves through Oddable: the bankroll is
// play money, the buy-in and payouts are settled between the members.
(function () {
  const API = 'https://calcutta-odds.onrender.com/bank/';
  const ls = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const att = (x) => esc(String(x == null ? '' : x).replace(/[^\w:./-]/g, ''));
  const expired = () => window.__oddLock === 'expired';
  const usd = (n, sign) => { const v = Math.round((Number(n) || 0) * 100) / 100, a = Math.abs(v); return (v < 0 ? '-' : sign && v > 0 ? '+' : '') + '$' + a.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(a) ? 0 : 2, maximumFractionDigits: 2 }); };
  const odds = (p) => (p > 0 ? '+' + p : String(p));
  const ln = (x) => (x > 0 ? '+' + x : x === 0 ? 'PK' : String(x));
  const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const mult = (p) => (p > 0 ? p / 100 : 100 / -p);
  const fmtDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const fmtT = (ms) => new Date(ms).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const chiDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(ms));
  const addDay = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  let GR = null, stack = [{ t: 'home' }], H = null, C = null, busy = false, err = '', note = '', POLL = null, SLIP = null, LASTKEY = '';
  const cur = () => stack[stack.length - 1];
  const el = () => document.getElementById('obank');

  async function post(op, b) {
    const r = await fetch(API + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': ls('odd-tok') || '' }, body: JSON.stringify(Object.assign({ g: GR ? GR.id : '' }, b || {})) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'Server said ' + r.status), { status: r.status, expired: !!j.expired, moved: j.moved }); return j;
  }
  const fail = (e) => { err = e && e.expired ? 'Your time has ended. Pay now to unlock your groups.' : (e && e.message) || 'Could not reach Oddable. Check your signal.'; };
  async function loadHome(quiet, season) { try { H = await post('list', season ? { season } : {}); if (!quiet) err = ''; } catch (e) { if (!quiet) fail(e); } paint(); }
  async function loadGame(quiet) { const s = cur(); if (s.t !== 'game') return; try { const j = await post(s.tab === 'board' ? 'slate' : 'get', { id: s.id, day: s.day }); C = j.game; if (C.slate) s.day = C.slate.day; if (!quiet) err = ''; } catch (e) { if (!quiet || e.status === 404) fail(e); } paint(); }
  async function run(op, b, after) { if (busy) return; busy = true; paintBusy(true); err = ''; note = '';
    try { const j = await post(op, b); if (j.game) { const keep = C && C.slate; C = j.game; if (!C.slate && keep) C.slate = keep; } if (after) await after(j); } catch (e) { if (e.moved && SLIP) { const l = SLIP.legs.find((x) => x.gid === e.moved.gid && x.mkt === e.moved.mkt && x.side === e.moved.side); if (l) { l.price = e.moved.price; l.line = e.moved.line; } } fail(e); }
    busy = false; paintBusy(false); paint(); }
  function openGame(id, tab) { C = null; SLIP = null; stack.push({ t: 'game', id, tab: tab || '' }); paint(); loadGame(); }

  // ---------- pieces ----------
  const btn = (a, label, cls, extra) => '<button type="button" class="' + (cls || 'bsec') + '" data-a="' + a + '"' + (extra || '') + '>' + label + '</button>';
  const tile = (n, label, a, cls) => '<button type="button" class="btile' + (cls ? ' ' + cls : '') + '" data-a="' + a + '"><b>' + n + '</b><span>' + esc(label) + '</span><i>›</i></button>';
  const head = (title, sub, label) => '<div class="bhead"><button type="button" class="bback" data-a="back">‹ ' + esc(label || 'Back') + '</button><h1>' + title + '</h1>' + (sub ? '<p class="bsub">' + sub + '</p>' : '') + '</div>';
  const errBox = () => (err ? '<div class="berr" role="alert">' + esc(err) + '</div>' : '') + (note ? '<div class="bok" role="status">' + esc(note) + '</div>' : '');
  const STN = { upcoming: 'Starts soon', live: 'Live', grading: 'Grading', final: 'Final' };
  const legTxt = (l) => l.mkt === 'ml' ? esc((l.side === 'home' ? l.home : l.away).name) + ' to win' : l.mkt === 'sp' ? esc((l.side === 'home' ? l.home : l.away).name) + ' ' + ln(l.line) : (l.side === 'over' ? 'Over ' : 'Under ') + l.line + ' · ' + esc(l.away.abbr) + ' @ ' + esc(l.home.abbr);
  const pickTxt = (p) => p.mkt === 'parlay' ? p.legs.length + '-leg parlay' : p.mkt === 'ml' ? esc((p.side === 'home' ? p.home : p.away).name) + ' to win' : p.mkt === 'sp' ? esc((p.side === 'home' ? p.home : p.away).name) + ' ' + ln(p.line) : (p.side === 'over' ? 'Over ' : 'Under ') + p.line + ' · ' + esc(p.away.abbr) + ' @ ' + esc(p.home.abbr);

  // ---------- home ----------
  function home() {
    const sub = esc(GR.name) + ' · bet the real lines with a bankroll, most money wins the pot';
    if (!H) return head('💰 The Betters Club', sub, 'Games') + errBox() + '<p class="bmut">Loading…</p>';
    const S = H.season, me = S.rows.find((r) => r.me), rank = me ? S.rows.indexOf(me) + 1 : 0;
    const live = H.games.filter((g) => g.status !== 'final'), done = H.games.filter((g) => g.status === 'final');
    const row = (g) => '<button type="button" class="brow" data-a="open" data-id="' + att(g.id) + '"><span class="bgrow"><b>' + esc(g.name) + '</b><span class="bmut">' + esc(fmtDay(g.start)) + (g.end !== g.start ? ' to ' + esc(fmtDay(g.end)) : '') + ' · ' + g.players + ' in · ' + (g.pot ? 'pot ' + usd(g.pot) : 'no buy-in') + '</span><span class="bmut">' + (g.leader ? (g.status === 'final' ? '🏆 ' : 'Leader: ') + esc(g.leader.name) + ' ' + usd(g.leader.bank) : '') + (g.mine ? ' · you: ' + ord(g.myPlace) + ', ' + usd(g.myBank) : '') + '</span></span><span class="bbadge' + (g.status === 'live' ? ' blive' : '') + '">' + (g.joinOpen && !g.mine ? 'Join' : STN[g.status]) + '</span></button>';
    return head('💰 The Betters Club', sub, 'Games') + errBox()
      + '<h2 class="bh">' + esc(S.season) + ' season</h2><div class="btiles">' + tile(me ? usd(me.net, true) : '$0', 'My season money', 'season') + tile(rank ? ord(rank) + ' of ' + S.rows.length : '–', 'Season rank', 'season') + tile(me ? me.first : 0, 'Games won', 'season') + tile(me ? usd(me.profit, true) : '$0', 'Bankroll profit', 'season') + '</div>'
      + (H.comm ? btn('new', '＋ New Betters Club game', 'bpri bwide') : '')
      + (live.length ? '<h2 class="bh">Open games</h2><div class="blist">' + live.map(row).join('') + '</div>' : '<div class="bbox"><p>' + (H.comm ? 'No game yet. Start one: pick the days, the bankroll and the buy-in.' : 'No game yet. The commissioner starts one.') + '</p></div>')
      + (done.length ? '<h2 class="bh">Final</h2><div class="blist">' + done.map(row).join('') + '</div>' : '')
      + '<a class="bhow" href="betters-club-video.html?v=313" target="_blank" rel="noopener">▶ Watch: how The Betters Club works (2 min)</a>'
      + '<p class="bnote">Play-money bankroll at real sportsbook odds (ESPN lines). Buy-ins and payouts are settled between members, not through Oddable.</p>';
  }
  function season() {
    if (!H) return head('Season board', '', 'The Betters Club') + '<p class="bmut">Loading…</p>';
    const S = H.season, sel = S.seasons.length > 1 ? '<select class="bsel" data-c="season">' + S.seasons.map((x) => '<option' + (x === S.season ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>' : '';
    return head(esc(S.season) + ' season board', 'Every final game adds up. Ranked by pot money won minus buy-ins, then bankroll profit.', 'The Betters Club') + errBox() + sel
      + (S.rows.length ? '<div class="blist">' + S.rows.map((p, i) => '<div class="brow' + (p.me ? ' bme' : '') + '"><span class="brank">' + (i + 1) + '</span><span class="bgrow"><b>' + esc(p.name) + (i === 0 ? ' 👑' : '') + '</b><span class="bmut">' + p.games + ' game' + (p.games === 1 ? '' : 's') + ' · 🥇' + p.first + ' 🥈' + p.second + ' 🥉' + p.third + ' · ' + p.w + '-' + p.l + (p.pu ? '-' + p.pu : '') + '</span><span class="bmut">Won ' + usd(p.won) + ' · bankroll ' + usd(p.profit, true) + '</span></span><span class="bnum' + (p.net > 0 ? ' bgrn' : p.net < 0 ? ' bred' : '') + '">' + usd(p.net, true) + '</span></div>').join('') + '</div>' : '<p class="bmut">No final games this season yet.</p>')
      + (S.games.length ? '<h2 class="bh">Games this season</h2><div class="blist">' + S.games.map((g) => '<button type="button" class="brow" data-a="open" data-id="' + att(g.id) + '"><span class="bgrow"><b>' + esc(g.name) + '</b><span class="bmut">🏆 ' + esc(g.winner) + (g.pot ? ' · pot ' + usd(g.pot) : '') + ' · ' + esc(fmtDay(g.end)) + '</span></span><span class="bgo">›</span></button>').join('') + '</div>' : '');
  }
  function create() {
    const today = chiDay(Date.now()), dow = new Date(today + 'T12:00:00Z').getUTCDay(), sat = addDay(today, (6 - dow + 7) % 7), mon = addDay(sat, 2);
    const sel = (id, opts, v) => '<select id="' + id + '" class="bsel">' + opts.map(([k, l]) => '<option value="' + esc(k) + '"' + (String(k) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
    const L = H ? H.leagues : { nfl: 'NFL', ncaaf: 'College football' };
    return head('New Betters Club game', esc(GR.name), 'The Betters Club') + errBox()
      + '<div class="bbox bform"><label>Name<input id="bname" class="bin" maxlength="30" value="' + esc(fmtDay(sat).replace(/,.*/, '') ? 'Week of ' + fmtDay(sat) : 'The Betters Club') + '"></label>'
      + '<div class="blab">Leagues</div><div class="bchecks">' + Object.keys(L).map((k) => '<label class="bchk"><input type="checkbox" data-lg="' + k + '"' + (k === 'nfl' || k === 'ncaaf' ? ' checked' : '') + '> ' + esc(L[k]) + '</label>').join('') + '</div>'
      + '<div class="blab">Days</div><div class="bbtnrow">' + btn('days:' + today + ':' + today, 'Today', 'bchip') + btn('days:' + sat + ':' + mon, 'This weekend (Sat–Mon)', 'bchip') + btn('days:' + today + ':' + addDay(today, 6), 'Next 7 days', 'bchip') + '</div>'
      + '<div class="b2"><label>First day<input id="bstart" type="date" class="bin" value="' + sat + '" min="' + today + '"></label><label>Last day<input id="bend" type="date" class="bin" value="' + mon + '" min="' + today + '"></label></div>'
      + '<div class="b2"><label>Bankroll (play $)' + sel('bbank', [[500, '$500'], [1000, '$1,000'], [5000, '$5,000'], [10000, '$10,000']], 1000) + '</label><label>Buy-in (real $, paid outside)' + sel('bbuy', [[0, 'None: bragging rights'], [10, '$10'], [20, '$20'], [25, '$25'], [50, '$50'], [100, '$100']], 20) + '</label></div>'
      + '<div class="b2"><label>Payout' + sel('bsplit', [['100', 'Winner takes all'], ['70/30', '70 / 30'], ['60/30/10', '60 / 30 / 10'], ['50/30/20', '50 / 30 / 20'], ['70/20/10', '70 / 20 / 10']], '60/30/10') + '</label><label>Commissioner take' + sel('btake', [[0, 'None'], [5, '5%'], [10, '10%']], 0) + '</label></div>'
      + '<label>Games each player must bet to win money (parlay legs count)' + sel('bmin', [[0, 'No minimum'], [3, '3 games'], [5, '5 games'], [10, '10 games'], [15, '15 games'], [20, '20 games']], 0) + '</label>'
      + btn('mk', 'Start the game', 'bpri bwide') + '<p class="bnote">Members can join any time until the game ends. Picks close at each game\'s kickoff. The game is final once the last day is over and every pick is graded.</p></div>';
  }

  // ---------- one game ----------
  function boardV(c) {
    const S = c.slate; if (!S) return '<p class="bmut">Loading the games…</p>';
    const days = []; for (let d = c.start; d <= c.end && days.length < 60; d = addDay(d, 1)) days.push(d);
    const daySel = days.length > 1 ? '<select class="bsel" data-c="day">' + days.map((d) => '<option value="' + d + '"' + (d === S.day ? ' selected' : '') + '>' + esc(fmtDay(d)) + '</option>').join('') + '</select>' : '<p class="bmut">' + esc(fmtDay(S.day)) + '</p>';
    if (!S.games.length) return daySel + '<div class="bbox"><p>No games with lines on this day.</p></div>';
    const sel = (g, mkt, side) => !!(SLIP && SLIP.legs.some((l) => l.gid === g.gid && l.mkt === mkt && l.side === side));
    const ob = (g, mkt, side, top, bot) => '<button type="button" class="bodd' + (sel(g, mkt, side) ? ' bon' : '') + '" data-a="slip" data-k="' + att([g.lg, g.gid, mkt, side].join(':')) + '"' + (g.open ? '' : ' disabled') + '><span>' + top + '</span><b>' + bot + '</b></button>';
    const card = (g) => { const L = g.lines, row = (label, a, b) => '<div class="bmkt"><span class="bml">' + label + '</span>' + a + b + '</div>';
      return '<div class="bgame"><div class="bgh"><span><b>' + esc(g.away.name) + '</b> @ <b>' + esc(g.home.name) + '</b></span><span class="bmut">' + (g.score ? g.away.abbr + ' ' + g.score.away + ' – ' + g.home.abbr + ' ' + g.score.home + (g.done ? ' F' : ' live') : esc(fmtT(g.start))) + '</span></div>'
        + (L.sp ? row('Spread', ob(g, 'sp', 'away', esc(g.away.abbr) + ' ' + ln(L.sp.away), odds(L.sp.pa)), ob(g, 'sp', 'home', esc(g.home.abbr) + ' ' + ln(L.sp.home), odds(L.sp.ph))) : '')
        + (L.ml ? row('To win', ob(g, 'ml', 'away', esc(g.away.abbr), odds(L.ml.away)), ob(g, 'ml', 'home', esc(g.home.abbr), odds(L.ml.home))) : '')
        + (L.ou ? row('Total', ob(g, 'ou', 'over', 'Over ' + L.ou.line, odds(L.ou.over)), ob(g, 'ou', 'under', 'Under ' + L.ou.line, odds(L.ou.under))) : '')
        + (!g.open ? '<p class="bmut bclosed">' + (g.state === 'pre' ? 'No line yet' : 'Picks closed at kickoff') + '</p>' : '') + '</div>'; };
    return daySel + (SLIP && SLIP.legs.length ? slipV(c) : '<p class="bnote">Tap a line to bet it. Tap lines in other games too to build a parlay (every leg counts as a game).</p>') + '<div class="bgames">' + S.games.map(card).join('') + '</div>';
  }
  const decOf = (p) => 1 + mult(p);
  const slipPrice = () => { const L = SLIP.legs; if (L.length === 1) return L[0].price; const d = L.reduce((t, l) => t * decOf(l.price), 1); return d >= 2 ? Math.round((d - 1) * 100) : Math.round(-100 / (d - 1)); };
  function keepSlip() { if (!SLIP) return; const i = document.getElementById('bstake'), r = document.getElementById('breal'); if (i && i.value !== '') SLIP.stake = +i.value || SLIP.stake; if (r) SLIP.real = !!r.checked; } // v313: what was typed survives a repaint
  function slipV(c) {
    const s = SLIP, free = c.my ? c.my.free : 0, st = Number(s.stake) || 0, pr = slipPrice(), win = st > 0 ? Math.round(st * mult(pr) * 100) / 100 : 0, par = s.legs.length > 1;
    const chip = (v, l) => (v >= 1 && v <= free ? '<button type="button" class="bchip" data-a="stake" data-v="' + v + '">' + l + '</button>' : '');
    if (s.min) return '<div class="bslip bmin"><div class="bsrow"><b>' + (par ? 'Parlay · ' + s.legs.length + ' legs' : 'Bet slip · 1 pick') + '</b><span class="bnum">' + odds(pr) + '</span></div>'
      + '<p class="bnote">' + (s.legs.length < 6 ? 'Now tap a line in another game below to add it to the parlay.' : '6 legs is the most.') + '</p>'
      + '<div class="bbtnrow">' + btn('cancelslip', 'Clear', 'bsec') + btn('openslip', par ? 'Open parlay to bet' : 'Open slip to bet', 'bpri') + '</div></div>'; // v313: small slip so the board stays in view while legs are added
    return '<div class="bslip"><div class="bsrow"><b>' + (par ? 'Parlay · ' + s.legs.length + ' legs (' + s.legs.length + ' games)' : 'Bet slip') + '</b><span class="bnum">' + odds(pr) + '</span></div>'
      + s.legs.map((l, i) => '<div class="bleg"><span>' + esc(l.label) + ' <b>' + odds(l.price) + '</b></span><button type="button" class="bx" data-a="rmleg" data-i="' + i + '" aria-label="Remove">✕</button></div>').join('')
      + (par ? '<p class="bnote">Every leg must win. A pushed leg drops out and the rest still pay.</p>' : '')
      + (s.legs.length < 6 ? btn('minslip', '＋ Add another game (parlay)', 'bsec bwide') : '')
      + '<label class="blab">Bet (you have ' + usd(free) + ' free)<input id="bstake" class="bin" inputmode="decimal" value="' + (st || '') + '" placeholder="$"></label>'
      + '<div class="bbtnrow">' + chip(25, '$25') + chip(50, '$50') + chip(100, '$100') + chip(Math.floor(free * 0.1), '10%') + chip(Math.floor(free * 0.25), '25%') + chip(Math.floor(free * 100) / 100, 'All') + '</div>'
      + '<p class="bwin">To win <b id="bwinv">' + usd(win) + '</b> · paid at ' + odds(pr) + '</p>'
      + '<label class="bchk"><input type="checkbox" id="breal"' + (s.real ? ' checked' : '') + '> I placed this bet for real too</label>'
      + '<div class="bbtnrow">' + btn('cancelslip', 'Clear', 'bsec') + btn('place', par ? 'Place parlay' : 'Place bet', 'bpri') + '</div></div>';
  }
  function leaderV(c) {
    const inMoney = (r) => r.payout > 0, LV = c.live, lv = (pid) => LV && LV.rows.find((x) => x.pid === pid);
    const board = LV ? LV.rows.map((x) => c.board.find((r) => r.pid === x.pid)).filter(Boolean) : c.board;
    const liveHead = LV ? '<div class="blive"><span class="bdot"></span><b>Live</b> · ordered by bankroll if it ended now · real money moves only at finals</div>' : '';
    return '<div class="btiles">' + tile(usd(c.pot), c.buyin ? c.board.length + ' × ' + usd(c.buyin) + ' buy-in' : 'No buy-in', 'tab:leader') + tile(c.pct.join(' / '), 'Payout split', 'tab:rules') + '</div>'
      + liveHead + '<div class="blist">' + board.map((r, i) => '<div class="brow' + (r.pid === c.me ? ' bme' : '') + '"><span class="brank">' + (LV ? i + 1 : r.place) + '</span><span class="bgrow"><b>' + esc(r.name) + (r.place === 1 && c.status === 'final' ? ' 🏆' : '') + '</b><span class="bmut">' + r.w + '-' + r.l + (r.pu ? '-' + r.pu : '') + ' · ' + r.games + ' game' + (r.games === 1 ? '' : 's') + ' · ' + usd(r.pl, true) + (r.atRisk ? ' · ' + usd(r.atRisk) + ' riding' : '') + '</span>' + (r.need ? '<span class="bmut bred">Needs ' + r.need + ' more game' + (r.need === 1 ? '' : 's') + ' to win money</span>' : '')
        + (c.buyin ? '<span class="bmut">' + (inMoney(r) ? (c.status === 'final' ? 'Wins ' : 'Would win ') + '<b class="bgrn">' + usd(r.payout) + '</b> · ' : '') + (c.isComm ? '<button type="button" class="bpaid' + (r.paid ? ' bon' : '') + '" data-a="paid" data-pid="' + att(r.pid) + '">' + (r.paid ? '✓ Paid' : 'Mark paid') + '</button>' : r.paid ? '✓ paid' : 'buy-in not marked paid') + '</span>' : '') + '</span><span class="bnum">' + (lv(r.pid) && lv(r.pid).swing ? '<span class="bnowv ' + (lv(r.pid).swing > 0 ? 'bgrn' : 'bred') + '">' + usd(lv(r.pid).liveBank) + ' ' + (lv(r.pid).swing > 0 ? '▲' : '▼') + '</span><span class="bmut">' + usd(r.bank) + ' settled</span>' : usd(r.bank)) + '</span></div>').join('') + '</div>'
      + (c.takeAmt ? '<p class="bnote">Commissioner take: ' + usd(c.takeAmt) + ' (' + c.take + '%). Paid out: ' + usd(c.pool) + '.</p>' : '');
  }
  function picksV(c, mine) {
    const P = c.picks.filter((p) => (mine ? p.mine : true)).sort((a, b) => b.start - a.start);
    const B = { win: ['bgrn', 'WON'], loss: ['bred', 'LOST'], push: ['', 'PUSH'], '': ['', 'OPEN'] }, NB = { nwin: ['bgrn', 'WINNING'], nloss: ['bred', 'LOSING'], npush: ['', 'ON THE NUMBER'], alive: ['bgrn', 'ALIVE'], win: ['bgrn', 'WINNING'], loss: ['bred', 'LOSING'] };
    const lp = (p) => (c.live && c.live.picks[p.id]) || null, gs = (l) => (c.live && c.live.games[l.lg + '|' + l.gid]) || null, sc = (l) => { const g = gs(l); return g && g.h != null ? ' · ' + esc(l.away.abbr) + ' ' + g.a + ' – ' + esc(l.home.abbr) + ' ' + g.h + (g.state === 'in' ? ' live' : '') : ''; };
    return (P.length ? '<div class="blist">' + P.map((p) => '<div class="brow"><span class="bgrow"><b>' + pickTxt(p) + ' <span class="bmut">' + odds(p.price) + '</span>' + (p.real ? ' <span class="breal">real bet</span>' : '') + '</b><span class="bmut">' + (mine ? '' : esc(p.name) + ' · ') + (p.legs ? p.legs.map((l, i) => { const st = l.res || (lp(p) ? lp(p).legs[i] : ''); return (st === 'win' ? '✅ ' : st === 'loss' ? '❌ ' : st === 'push' ? '➖ ' : st === 'nwin' ? '🟢 ' : st === 'nloss' ? '🔴 ' : st === 'npush' ? '🟡 ' : '') + legTxt(l) + ' ' + odds(l.price) + sc(l); }).join('<br>') : esc(p.away.abbr) + ' @ ' + esc(p.home.abbr) + sc(p)) + ' · ' + esc(fmtT(p.start)) + '</span><span class="bmut">' + usd(p.stake) + ' to win ' + usd(p.toWin) + (p.res ? ' · ' + usd(p.pl, true) : '') + '</span>'
      + (p.mine && !p.res && p.start > Date.now() ? '<span class="bbtnrow">' + btn('unpick', 'Take it back', 'bchip', ' data-p="' + att(p.id) + '"') + '</span>' : '') + '</span>' + (!p.res && lp(p) && NB[lp(p).st] ? '<span class="bbadge blivb ' + NB[lp(p).st][0] + '">' + NB[lp(p).st][1] + (lp(p).pl ? '<br>' + usd(lp(p).pl, true) : '') + '</span>' : '<span class="bbadge ' + B[p.res][0] + '">' + B[p.res][1] + '</span>') + '</div>').join('') + '</div>' : '<p class="bmut">' + (mine ? 'No picks yet. Go to Bet the board.' : 'No picks to show yet.') + '</p>')
      + (!mine && c.hidden ? '<p class="bnote">' + c.hidden + ' pick' + (c.hidden === 1 ? ' is' : 's are') + ' hidden until their game starts.</p>' : '');
  }
  function rulesV(c) {
    return '<div class="bbox"><p><b>' + esc(c.leagueNames.join(', ')) + '</b> · ' + esc(fmtDay(c.start)) + (c.end !== c.start ? ' to ' + esc(fmtDay(c.end)) : '') + '</p>'
      + '<p>Everyone starts with <b>' + usd(c.bankroll) + '</b> of play money. Bet any spread, winner or total at the real sportsbook line and price (from ESPN), locked the moment you bet. Parlays of 2 to 6 legs (one per game) pay at the combined odds; every leg counts as a game. Picks close at kickoff; you can take a pick back before then.' + (c.minGames ? ' Bet at least <b>' + c.minGames + ' games</b> to win money.' : '') + '</p>'
      + '<p>A win pays at the price you took (+150 on $100 = +$150; -110 on $110 = +$100). A push or a cancelled game gives the money back. Others see your picks once their game starts.</p>'
      + '<p>Most money when the last day is over wins. ' + (c.buyin ? 'Buy-in ' + usd(c.buyin) + ' each, settled between members (not through Oddable). Pot paid ' + c.pct.join(' / ') + (c.take ? ' after a ' + c.take + '% commissioner take' : '') + '; ties share their places.' : 'No buy-in: bragging rights and the season board.') + '</p>'
      + '<p>Every final game adds to the group\'s season board.</p></div>';
  }
  function gameV() {
    const s = cur(), c = C; if (!c || c.id !== s.id) return head('💰 The Betters Club', '', 'The Betters Club') + errBox() + '<p class="bmut">Loading…</p>';
    const tab = s.tab || (c.mine && (c.status === 'live' || c.status === 'upcoming') ? 'board' : 'leader'); if (!s.tab) { s.tab = tab; if (tab === 'board' && !c.slate) setTimeout(() => loadGame(true), 0); }
    const my = c.my, place = my ? (c.board.find((r) => r.pid === c.me) || {}).place : 0;
    const mylv = c.live && c.live.rows.find((x) => x.pid === c.me), lvRank = mylv ? c.live.rows.indexOf(mylv) + 1 : 0;
    const top = '<div class="btiles">' + (my ? tile(usd(my.bank), usd(my.free) + ' free · ' + usd(my.atRisk) + ' riding' + (mylv && mylv.swing ? ' · live ' + usd(mylv.liveBank) : ''), 'tab:mine') + tile(ord(lvRank || place) + ' of ' + c.board.length, lvRank ? 'My place, live' : 'My place', 'tab:leader') + tile(my.w + '-' + my.l + (my.pu ? '-' + my.pu : ''), 'My record', 'tab:mine') : '') + tile(usd(c.pot), c.buyin ? 'Pot' : 'No buy-in', 'tab:leader') + '</div>';
    const join = !c.mine ? (c.joinOpen ? '<div class="bbox"><p>Start with ' + usd(c.bankroll) + ' of play money.' + (c.buyin ? ' Buy-in ' + usd(c.buyin) + ', paid to the commissioner outside the app.' : '') + '</p>' + btn('join', 'Join this game', 'bpri bwide') + '</div>' : '<div class="bbox"><p>This game is over.</p></div>') : '';
    const tabs = [['board', 'Bet the board'], ['leader', 'Leaderboard'], ['mine', 'My picks'], ['all', 'Everyone\'s picks'], ['rules', 'Rules']].filter((t) => t[0] !== 'board' || (c.mine && c.status !== 'final' && c.status !== 'grading')).filter((t) => t[0] !== 'mine' || c.mine);
    const tsel = '<select class="bsel btabs" data-c="tab" aria-label="Show">' + tabs.map(([k, l]) => '<option value="' + k + '"' + (k === tab ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
    const body = tab === 'board' ? boardV(c) : tab === 'mine' ? picksV(c, true) : tab === 'all' ? picksV(c, false) : tab === 'rules' ? rulesV(c) : leaderV(c);
    const fin = c.status === 'final' && c.final ? '<div class="bfinal"><b>Final: 🏆 ' + esc(c.final.rows.filter((r) => r.place === 1).map((r) => r.name).join(' & ')) + '</b><span>' + c.final.rows.filter((r) => r.payout > 0).map((r) => esc(r.name) + ' ' + usd(r.payout)).join(' · ') + '</span></div>' : '';
    const del = c.isComm && !c.picks.length && !c.hidden && c.status !== 'final' ? btn('delete', 'Delete this game', 'bsec bwide') : '';
    const how = '<a class="bhow" href="betters-club-video.html?v=313" target="_blank" rel="noopener">▶ Watch: how The Betters Club works</a>';
    return head('💰 ' + esc(c.name), STN[c.status] + ' · ' + esc(fmtDay(c.start)) + (c.end !== c.start ? ' to ' + esc(fmtDay(c.end)) : '') + ' · ' + c.board.length + ' in', 'The Betters Club') + errBox() + fin + join + top + tsel + body + how + del;
  }

  // ---------- paint / events ----------
  function paintBusy(on) { const x = el(); if (x) x.classList.toggle('bbusy', !!on); }
  function paint() {
    const x = el(); if (!x) return; const s = cur();
    if (expired()) { x.firstChild.innerHTML = head('💰 The Betters Club', '', 'Back to Groups') + '<div class="berr">' + esc(window.ODD_ENDED || 'Your time has ended. Pay now to unlock your picks, bets and groups.') + '</div>'; return; }
    const a = document.activeElement; if (a && x.contains(a) && /INPUT|SELECT/.test(a.tagName) && s.t !== 'create') return; // never redraw under a finger typing a bet
    const keep = s.t === 'create' ? readForm() : null;
    const html = ({ home, season, create, game: gameV }[s.t] || home)(); const key = s.t + '|' + (s.id || '') + '|' + (s.tab || ''), sy = x.scrollTop;
    x.firstChild.innerHTML = html; if (keep) writeForm(keep); x.scrollTop = key === LASTKEY ? sy : 0; LASTKEY = key;
  }
  function readForm() { const x = el(); if (!x || !x.querySelector('#bname')) return null; const o = {}; x.querySelectorAll('input,select').forEach((f) => { o[f.id || f.getAttribute('data-lg')] = f.type === 'checkbox' ? f.checked : f.value; }); return o; }
  function writeForm(o) { const x = el(); x.querySelectorAll('input,select').forEach((f) => { const k = f.id || f.getAttribute('data-lg'); if (k in o) { if (f.type === 'checkbox') f.checked = o[k]; else f.value = o[k]; } }); }
  function click(ev) {
    const b = ev.target.closest('[data-a]'); if (!b || busy || b.disabled) return; const a = b.getAttribute('data-a'), id = b.getAttribute('data-id'), s = cur();
    if (a !== 'stake' && document.activeElement && document.activeElement !== b && document.activeElement.blur && el().contains(document.activeElement)) { try { if (SLIP && document.activeElement.id === 'bstake') SLIP.stake = document.activeElement.value; document.activeElement.blur(); } catch (e) {} } // a tap ends typing, so the screen can redraw
    if (a === 'back') { err = ''; note = ''; SLIP = null; if (stack.length <= 1 || expired()) { shut(); try { if (window.OddGroups && window.OddGroups.refresh) window.OddGroups.refresh(); } catch (x) {} return; } stack.pop(); C = null; paint(); if (cur().t !== 'game') loadHome(true); else loadGame(); return; }
    if (a === 'season') { stack.push({ t: 'season' }); return paint(); }
    if (a === 'new') { stack.push({ t: 'create' }); return paint(); }
    if (a === 'open') return openGame(id);
    if (a.startsWith('days:')) { const [, d1, d2] = a.split(':'); const f1 = document.getElementById('bstart'), f2 = document.getElementById('bend'); if (f1) f1.value = d1; if (f2) f2.value = d2; return; }
    if (a === 'mk') { const v = (i) => (document.getElementById(i) || {}).value; const lgs = [...el().querySelectorAll('[data-lg]')].filter((x) => x.checked).map((x) => x.getAttribute('data-lg'));
      return run('create', { name: v('bname'), leagues: lgs, start: v('bstart'), end: v('bend'), bankroll: +v('bbank'), buyin: +v('bbuy'), split: v('bsplit'), take: +v('btake'), minGames: +v('bmin') }, (j) => { stack = [stack[0], { t: 'game', id: j.game.id, tab: '' }]; C = j.game; H = null; }); }
    if (a === 'join') return run('join', { id: C.id }, () => { s.tab = ''; note = 'You\'re in. Good luck!'; loadGame(true); });
    if (a.startsWith('tab:')) { s.tab = a.slice(4); SLIP = null; paint(); if (s.tab === 'board') loadGame(true); return; }
    if (a === 'slip') { keepSlip(); const [lg, gid, mkt, side] = b.getAttribute('data-k').split(':'), g = C.slate.games.find((x) => x.gid === gid); if (!g) return; const L = g.lines;
      const price = mkt === 'ml' ? L.ml[side] : mkt === 'sp' ? (side === 'home' ? L.sp.ph : L.sp.pa) : L.ou[side], line = mkt === 'sp' ? L.sp[side] : mkt === 'ou' ? L.ou.line : null;
      const label = mkt === 'ml' ? g[side].name + ' to win' : mkt === 'sp' ? g[side].name + ' ' + ln(line) : (side === 'over' ? 'Over ' : 'Under ') + line + ' (' + g.away.abbr + ' @ ' + g.home.abbr + ')';
      SLIP = SLIP || { legs: [], stake: '', real: false }; const i = SLIP.legs.findIndex((l) => l.gid === gid);
      if (i >= 0 && SLIP.legs[i].mkt === mkt && SLIP.legs[i].side === side) SLIP.legs.splice(i, 1); // tap again = off
      else { const leg = { lg, gid, mkt, side, price, line, label, day: C.slate.day }; if (i >= 0) SLIP.legs[i] = leg; else if (SLIP.legs.length < 6) SLIP.legs.push(leg); else { err = 'A parlay can have 6 legs at most.'; } }
      if (!SLIP.legs.length) SLIP = null; else err = ''; return paint(); }
    if (a === 'rmleg') { SLIP.legs.splice(+b.getAttribute('data-i'), 1); if (!SLIP.legs.length) SLIP = null; return paint(); }
    if (a === 'stake') { SLIP.stake = +b.getAttribute('data-v'); try { document.activeElement.blur(); } catch (e) {} return paint(); }
    if (a === 'minslip' || a === 'openslip') { if (!SLIP) return; keepSlip(); SLIP.min = a === 'minslip'; return paint(); } // v313
    if (a === 'cancelslip') { SLIP = null; return paint(); }
    if (a === 'place') { const st = +((document.getElementById('bstake') || {}).value || SLIP.stake), real = !!(document.getElementById('breal') || {}).checked; SLIP.stake = st; SLIP.real = real;
      const pr = slipPrice(), what = SLIP.legs.length > 1 ? SLIP.legs.length + '-leg parlay' : SLIP.legs[0].label;
      return run('pick', { id: C.id, stake: st, real, legs: SLIP.legs.map((l) => ({ lg: l.lg, gid: l.gid, mkt: l.mkt, side: l.side, price: l.price, line: l.line, day: l.day })) }, () => { note = 'Bet placed: ' + what + ' ' + odds(pr) + ', ' + usd(st) + ' to win ' + usd(st * mult(pr)) + '.'; SLIP = null; }); }
    if (a === 'unpick') return run('unpick', { id: C.id, pick: b.getAttribute('data-p') }, () => { note = 'Pick taken back. The money is free again.'; });
    if (a === 'paid') { const r = C.board.find((x) => x.pid === b.getAttribute('data-pid')); return run('paid', { id: C.id, pid: r.pid, on: !r.paid }); }
    if (a === 'delete') { if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to delete'; b.className = 'bdanger bwide'; return; } return run('delete', { id: C.id }, () => { stack = [stack[0]]; C = null; loadHome(); }); }
  }
  function change(ev) { const f = ev.target, c = f.getAttribute('data-c'), s = cur(); if (!c) return;
    if (c === 'tab') { s.tab = f.value; SLIP = null; f.blur(); paint(); if (s.tab === 'board') loadGame(true); }
    if (c === 'day') { s.day = f.value; SLIP = null; f.blur(); C.slate = null; paint(); loadGame(true); }
    if (c === 'season') { f.blur(); loadHome(false, f.value); } }
  function input(ev) { if (ev.target.id === 'bstake' && SLIP) { SLIP.stake = ev.target.value; const v = document.getElementById('bwinv'), st = Number(ev.target.value) || 0; if (v) v.textContent = usd(st * mult(slipPrice())); } }
  function poll() { clearInterval(POLL); let n = 0; POLL = setInterval(() => { if (!el()) return shut(); n++; if (document.hidden || busy || SLIP) return; const s = cur(); if (s.t === 'game' && C && C.status !== 'final' && (C.live || n % 3 === 0)) loadGame(true); }, 10000); } // live games: every 10 s, else every 30 s

  function css() {
    if (document.getElementById('obankcss')) return; const R = '#obank', st = document.createElement('style'); st.id = 'obankcss';
    st.textContent = R + '{--gp:var(--panel,#13161d);--gp2:var(--panel2,#1b1f29);--gl:var(--line,#272c38);--gi:var(--ink,#eef0f4);--gm:var(--muted,#8b93a3);--gv:#8b5cf6;--gg:var(--green,#4fd18b);--gr:var(--red,#ff5a4d);--hg:linear-gradient(135deg,#7c3aed 0%,#4c1d95 55%,#1b1f29 100%);position:fixed;top:0;right:0;left:0;bottom:0;z-index:46;background:var(--bg,#0a0c10);color:var(--gi);overflow:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left}'
      + 'html.cb ' + R + '{--hg:linear-gradient(135deg,#003594 0%,#002b5c 38%,#041e42 74%,#08111f 100%)}' + R + ' *{box-sizing:border-box}' + R + ' .bin0{max-width:1328px;margin:0 auto;padding:0 16px calc(90px + env(safe-area-inset-bottom))}' + R + '.bbusy button{opacity:.65}'
      + R + ' .bhead{margin:0 -16px 12px;padding:max(10px,env(safe-area-inset-top)) 16px 14px;background:var(--hg);border-radius:0 0 26px 26px;color:#fff}' + R + ' .bhead h1{font-size:25px;margin:6px 0 2px;color:#fff;overflow-wrap:anywhere}' + R + ' .bsub{margin:0;color:#e9ddff;font-size:13px}' + R + ' .bback{background:none;border:0;color:#fff;font:inherit;font-weight:600;padding:6px 0;cursor:pointer}'
      + R + ' h2.bh{font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--gm);margin:18px 0 8px}' + R + ' button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}' + R + ' .bmut{color:var(--gm);font-size:13px}' + R + ' .bnote{color:var(--gm);font-size:12px;margin:14px 0}'
      + R + ' .berr{background:#ff5a4d22;border:1px solid var(--gr);border-radius:12px;padding:10px 12px;margin:0 0 12px}' + R + ' .bok{background:#4fd18b1f;border:1px solid var(--gg);border-radius:12px;padding:10px 12px;margin:0 0 12px}'
      + R + ' .bpri,' + R + ' .bsec,' + R + ' .bdanger{border-radius:12px;padding:12px 16px;font-weight:700;min-height:46px;border:1px solid var(--gv)}' + R + ' .bpri{background:var(--gv);color:#fff}' + R + ' .bsec{background:var(--gp);border-color:var(--gl)}' + R + ' .bdanger{background:var(--gr);border-color:var(--gr);color:#fff}' + R + ' .bwide{display:block;width:100%;margin:10px 0}'
      + R + ' .btiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:4px 0 12px}' + R + ' .btile{position:relative;text-align:left;background:var(--gp);border:1px solid var(--gl);border-radius:14px;padding:12px 14px}' + R + ' .btile b{display:block;font-size:21px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}' + R + ' .btile span{color:var(--gm);font-size:12px}' + R + ' .btile i{position:absolute;right:12px;top:12px;color:var(--gm);font-style:normal}'
      + R + ' .blist{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:8px}' + R + ' .brow{display:flex;align-items:center;gap:12px;width:100%;text-align:left;background:var(--gp);border:1px solid var(--gl);border-radius:14px;padding:12px 14px;min-height:60px}' + R + ' .brow.bme{border-color:var(--gv)}' + R + ' .bgrow{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}' + R + ' .bgrow b{overflow-wrap:anywhere}' + R + ' .bgo{color:var(--gm);font-size:20px}'
      + R + ' .brank{width:28px;height:28px;border-radius:50%;background:var(--gp2);display:grid;place-items:center;font-weight:700;flex:none}' + R + ' .bnum{font-variant-numeric:tabular-nums;font-weight:800;text-align:right;flex:none}' + R + ' .bgrn{color:var(--gg)}' + R + ' .bred{color:var(--gr)}'
      + R + ' .bbadge{flex:none;font-size:12px;font-weight:700;padding:3px 9px;border-radius:999px;border:1px solid var(--gl);white-space:nowrap}' + R + ' .bbadge.blive{border-color:var(--gg);color:var(--gg)}' + R + ' .bbadge.bgrn{border-color:var(--gg)}' + R + ' .bbadge.bred{border-color:var(--gr)}'
      + R + ' .bbox{background:var(--gp);border:1px solid var(--gl);border-radius:14px;padding:12px 14px;margin:0 0 12px}' + R + ' .bbox p{margin:0 0 8px}' + R + ' .bbox p:last-child{margin:0}' + R + ' .bform label,' + R + ' .blab{display:block;margin:0 0 12px;font-weight:600}'
      + R + ' .bin,' + R + ' .bsel{display:block;width:100%;margin-top:6px;padding:12px;border-radius:10px;background:var(--gp2);color:var(--gi);border:1px solid var(--gl);font:inherit;min-height:46px}' + R + ' .btabs{margin:0 0 12px;font-weight:700}' + R + ' .b2{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media(max-width:420px){' + R + ' .b2{grid-template-columns:1fr}}'
      + R + ' .bchecks{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px}' + R + ' .bchk{display:flex;align-items:center;gap:8px;background:var(--gp2);border:1px solid var(--gl);border-radius:10px;padding:10px 12px;font-weight:600;min-height:44px}' + R + ' .bchk input{width:20px;height:20px;accent-color:#a78bfa}'
      + R + ' .bbtnrow{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0}' + R + ' .bbtnrow>button{flex:1;min-width:84px}' + R + ' .bchip{background:var(--gp2);border:1px solid var(--gl);border-radius:999px;padding:8px 12px;min-height:40px;font-weight:700}'
      + R + ' .bgames{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:10px;align-items:start}' + R + ' .bgame{background:var(--gp);border:1px solid var(--gl);border-radius:16px;padding:12px}' + R + ' .bgh{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 8px}'
      + R + ' .bmkt{display:grid;grid-template-columns:62px 1fr 1fr;gap:6px;align-items:center;margin:0 0 6px}' + R + ' .bml{font-size:12px;color:var(--gm);font-weight:700}' + R + ' .bodd{display:flex;flex-direction:column;align-items:center;background:var(--gp2);border:1px solid var(--gl);border-radius:10px;padding:6px 4px;min-height:48px}' + R + ' .bodd span{font-size:12px;color:var(--gm)}' + R + ' .bodd b{font-variant-numeric:tabular-nums}' + R + ' .bodd.bon{border-color:var(--gv);background:#7c3aed33}' + R + ' .bodd:disabled{opacity:.45}' + R + ' .bclosed{margin:4px 0 0}'
      + R + ' .bleg{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--gl)}' + R + ' .bx{background:none;border:0;color:var(--gm);font-size:18px;min-width:40px;min-height:40px}' + R + ' .bslip{position:sticky;top:6px;z-index:2;max-height:calc(100vh - 150px);overflow:auto;box-shadow:0 8px 24px #0008;margin:0 0 12px;background:var(--gp2);border:1px solid var(--gv);border-radius:14px;padding:12px}' + R + ' .bsrow{display:flex;justify-content:space-between;gap:8px;margin:0 0 8px}' + R + ' .bwin{margin:8px 0;font-size:15px}' + R + ' .bwin b{color:var(--gg)}'
      + R + ' .bpaid{background:var(--gp2);border:1px solid var(--gl);border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700}' + R + ' .bpaid.bon{border-color:var(--gg);color:var(--gg)}' + R + ' .breal{font-size:11px;font-weight:700;color:#facc15;border:1px solid #facc1588;border-radius:999px;padding:1px 6px}'
      + R + ' .blive{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px;color:var(--gm);margin:0 0 8px}' + R + ' .bdot{width:9px;height:9px;border-radius:50%;background:#ef4444;box-shadow:0 0 0 0 #ef444488;animation:bpulse 1.6s infinite}@keyframes bpulse{0%{box-shadow:0 0 0 0 #ef444488}100%{box-shadow:0 0 0 10px #ef444400}}' + R + ' .bnowv{display:block;font-size:16px}' + R + ' .bnum .bmut{display:block;font-weight:500;font-size:11px}' + R + ' .blivb{text-align:center;line-height:1.2}' + R + ' .bhow{display:block;text-align:center;margin:14px 0;padding:12px;border:1px dashed var(--gv);border-radius:12px;color:var(--gv);font-weight:700;text-decoration:none}' + R + ' .bfinal{background:var(--gp2);border:1px solid #f5c542;border-radius:14px;padding:12px 14px;margin:0 0 12px;display:flex;flex-direction:column;gap:4px}' + R + ' .bfinal b{font-size:18px}';
    document.head.appendChild(st);
  }
  function fit() { const x = el(), o = document.getElementById('ogrp'); if (!x) return; x.style.left = o ? o.style.left || '0' : '0'; x.style.bottom = o ? o.style.bottom || '0' : '0'; x.style.zIndex = String(1 + (o ? +getComputedStyle(o).zIndex || 45 : 45)); }
  function mount() { css(); let x = el(); if (x) x.remove(); x = document.createElement('div'); x.id = 'obank'; x.setAttribute('role', 'dialog'); x.setAttribute('aria-label', 'The Betters Club'); x.innerHTML = '<div class="bin0"></div>'; document.body.appendChild(x); fit(); window.addEventListener('resize', fit); x.addEventListener('click', click); x.addEventListener('change', change); x.addEventListener('input', input); poll(); }
  function shut() { clearInterval(POLL); window.removeEventListener('resize', fit); const x = el(); if (x) x.remove(); busy = false; }
  window.OddBank = { open: (gr, gameId) => { GR = { id: String(gr.id), name: String(gr.name || '') }; H = null; C = null; SLIP = null; err = ''; note = ''; stack = [{ t: 'home' }]; mount(); paint(); loadHome(); if (gameId && /^[A-Z2-9]{10}$/.test(String(gameId))) openGame(String(gameId), 'leader'); }, close: shut, fit, isOpen: () => !!el() };
})();
