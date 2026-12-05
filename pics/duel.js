// Oddable HEAD-TO-HEAD (v305, Dec 5 2026): Football Duel + Poker (play chips) as a group game. Fetched by pics/groups.js the first time a member taps the
// Head-to-Head card on a group's Games screen (duel.js?v=<GDV>). Draws its own screen (#oduel) exactly over the Groups screen (#ogrp), one z-index above,
// like Pickleball (pics/local.js), so the tab bar stays visible and the floating My Bets banner (z-index 40) never sits on a button.
// Every rule, call, card and score comes from the server (odds-api/duel.js, POST /duel/<op> with the group id `g`); this file only shows them and sends taps.
// No money: poker uses play chips only. Back on the first screen returns to the group's Games screen.
(function () {
  const API = 'https://calcutta-odds.onrender.com/duel/';
  const ls = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const att = (x) => esc(String(x == null ? '' : x).replace(/[^\w:.-]/g, ''));
  const expired = () => window.__oddLock === 'expired';
  let SHR = '', GR = null, stack = [{ t: 'home' }], H = null, G = null, busy = false, err = '', POLL = null, SKEW = 0, ARM = '', LASTKEY = '', TICK = null, RAISE = null;
  const VER = (document.currentScript && /[?&]v=([\w.]+)/.exec(document.currentScript.src || '') || [])[1] || '1';
  let FXL = null; // v307: the field + replay (pics/duelfx.js), fetched once
  function fxLoad() { if (window.OddDuelFx || FXL) return; FXL = 1; const sc = document.createElement('script'); sc.src = 'duelfx.js?v=' + VER; sc.onload = () => paint(); sc.onerror = () => { FXL = null; sc.remove(); }; document.head.appendChild(sc); }
  window.__duelG = () => G;
  const cur = () => stack[stack.length - 1];
  const el = () => document.getElementById('oduel');

  const OFF = { RUN_IN: ['🏃', 'Inside Run'], RUN_OUT: ['↪️', 'Outside Run'], SHORT: ['🎯', 'Short Pass'], DEEP: ['🚀', 'Deep Pass'], SCREEN: ['🧱', 'Screen'], SNEAK: ['💪', 'QB Sneak'], PUNT: ['🦶', 'Punt'], FG: ['🥅', 'Field Goal'] };
  const DEF = { BLITZ: ['⚡', 'Blitz'], ZONE: ['🕸️', 'Zone'], MAN: ['🔒', 'Man'], RUN_STUFF: ['🛑', 'Run Stuff'], PREVENT: ['🛡️', 'Prevent'] };
  const PLAY = Object.assign({}, OFF, DEF);
  const HINT = { RUN_IN: 'Safe yards. Stuffed by Run Stuff.', RUN_OUT: 'Breaks big vs Blitz.', SHORT: 'Beats Run Stuff. Picked off vs Zone.', DEEP: 'Huge vs Man / Run Stuff. Sacked vs Blitz, picked vs Prevent.', SCREEN: 'Punishes the Blitz.', SNEAK: '1–3 yards, almost sure.', PUNT: 'Flip the field.', FG: 'Points if it\'s good.',
    BLITZ: 'Sacks deep passes. Burned by screens.', ZONE: 'Stops short passes and screens.', MAN: 'Solid vs short passes.', RUN_STUFF: 'Shuts down runs. Weak vs passes.', PREVENT: 'Stops the deep ball. Gives up runs.' };

  async function post(op, b) {
    const r = await fetch(API + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': ls('odd-tok') || '' }, body: JSON.stringify(Object.assign({ g: GR ? GR.id : '' }, b || {})) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'Server said ' + r.status), { status: r.status, expired: !!j.expired }); return j;
  }
  function fail(e) { if (e && e.status === 403 && /coming soon/i.test(e.message || '')) { err = 'Head-to-Head is coming soon.'; return; } err = e && e.expired ? 'Your time has ended. Pay now to unlock your groups.' : (e && e.message) || 'Could not reach Oddable. Check your signal.'; }

  // ---------- loading ----------
  async function loadHome(quiet) { try { H = await post('list'); if (!quiet) err = ''; } catch (e) { if (!quiet) fail(e); } if (cur().t === 'home' || cur().t === 'board' || cur().t === 'newfb') paint(); }
  async function loadGame(quiet) { const s = cur(); if (s.t !== 'game') return; try { const j = await post('get', { id: s.id }); setGame(j.game); if (!quiet) err = ''; } catch (e) { if (!quiet || e.status === 404) fail(e); } paint(); }
  function setGame(g) { if (!g) return; SKEW = (g.now || Date.now()) - Date.now(); G = g; }
  async function run(op, b, after) {
    if (busy) return; busy = true; paintBusy(true); err = '';
    try { const j = await post(op, b); if (j.game) setGame(j.game); if (after) after(j); } catch (e) { fail(e); if (cur().t === 'game') loadGame(true); }
    busy = false; paintBusy(false); paint();
  }
  function openGame(id) { SHR = ''; G = null; stack.push({ t: 'game', id }); RAISE = null; paint(); loadGame(); }

  // ---------- small pieces ----------
  const secsLeft = (dl) => Math.max(0, Math.ceil((dl - (Date.now() + SKEW)) / 1000));
  const btn = (a, label, cls, extra) => '<button type="button" class="' + (cls || 'dsec') + '" data-a="' + a + '"' + (extra || '') + '>' + label + '</button>';
  const tile = (n, label, a) => '<button type="button" class="dtile" data-a="' + a + '"><b>' + esc(n) + '</b><span>' + esc(label) + '</span><i>›</i></button>';
  const back = (label) => '<button type="button" class="dback" data-a="back">‹ ' + esc(label || 'Back') + '</button>';
  const head = (title, sub, label) => '<div class="dhead">' + back(label) + '<h1>' + title + '</h1>' + (sub ? '<p class="dsub">' + sub + '</p>' : '') + '</div>';
  const errBox = () => (err ? '<div class="derr" role="alert">' + esc(err) + '</div>' : '');
  const card = (c) => { if (!c || c === '??') return '<span class="dcard dback2"></span>'; const r = c[0] === 'T' ? '10' : c[0], s = { s: '♠', h: '♥', d: '♦', c: '♣' }[c[1]]; return '<span class="dcard' + (c[1] === 'h' || c[1] === 'd' ? ' dred' : '') + '"><b>' + r + '</b><i>' + s + '</i></span>'; };
  const confirmBtn = (a, label, sure, cls) => (ARM === a ? btn(a, esc(sure), 'ddanger dwide') : btn('arm:' + a, esc(label), cls || 'dsec dwide'));

  // ---------- screens ----------
  function home() {
    const sub = esc(GR.name) + ' · play a member live on your own phones';
    if (!H) return head('Head-to-Head', sub, 'Games') + errBox() + '<p class="dmut">Loading…</p>';
    const me = H.me, inv = H.games.filter((g) => g.invitedMe), live = H.games.filter((g) => !g.invitedMe && (g.status === 'live' || (g.status === 'waiting' && (g.mine || g.mode === 'poker')))), done = H.games.filter((g) => g.status === 'over' || (g.status === 'cancelled' && g.mine)).slice(0, 10);
    const row = (g, a) => { const ico = g.mode === 'football' ? '🏈' : '🃏', names = g.seats.map((s) => esc(s.name)).join(g.mode === 'football' ? ' vs ' : ', ');
      const st = g.status === 'live' ? (g.score ? g.score.A + '–' + g.score.B + ' · live' : 'live') : g.status === 'waiting' ? (g.mode === 'poker' ? 'table open · ' + g.seats.length + ' seated' : 'waiting for opponent') : g.result ? esc(g.result.text) : g.status;
      return '<button type="button" class="dcardrow" data-a="' + a + '" data-id="' + att(g.id) + '"><span class="dico">' + ico + '</span><span class="dgrow"><b>' + names + '</b><span class="dmut">' + st + '</span></span><span class="dgo">›</span></button>'; };
    return head('Head-to-Head', sub, 'Games') + errBox()
      + '<div class="dtiles">' + tile(me.fw + '-' + me.fl + (me.ft ? '-' + me.ft : ''), 'Football W-L', 'board') + tile(me.elo, 'Duel rating', 'board') + tile(me.pw + ' / ' + me.pg, 'Poker wins / games', 'board') + tile((me.chips > 0 ? '+' : '') + me.chips, 'Poker chips won', 'board') + '</div>'
      + '<div class="dnew">' + btn('newfb', '<span class="dbig">🏈</span><b>Football Duel</b><span>Call plays in secret. 4 quarters, 10 to 15 minutes.</span>', 'dpick') + btn('newpk', '<span class="dbig">🃏</span><b>Poker</b><span>Texas Hold\'em, 2–8 seats, play chips.</span>', 'dpick') + '</div>'
      + (inv.length ? '<h2 class="dh">Invites for you</h2><div class="dlist">' + inv.map((g) => '<div class="dcardrow dinv"><span class="dico">' + (g.mode === 'football' ? '🏈' : '🃏') + '</span><span class="dgrow"><b>' + esc(g.seats[0].name) + (g.mode === 'football' ? ' wants a Football Duel' : ' opened a poker table') + '</b><span class="dmut">' + g.seats.length + (g.seats.length === 1 ? ' player' : ' seated') + '</span></span><span class="dbtns">' + btn('join', 'Play', 'dpri', ' data-id="' + att(g.id) + '"') + (g.mode === 'football' && !g.isHost ? btn('decline', 'No', 'dsec', ' data-id="' + att(g.id) + '"') : '') + '</span></div>').join('') + '</div>' : '')
      + (live.length ? '<h2 class="dh">Your games</h2><div class="dlist">' + live.map((g) => row(g, 'open')).join('') + '</div>' : '')
      + (done.length ? '<h2 class="dh">Finished</h2><div class="dlist">' + done.map((g) => row(g, 'open')).join('') + '</div>' : '')
      + '<p class="dnote">Bragging rights only: no money, no bets. Poker chips are play chips. Games against the Oddable Bot don\'t change your rating or record.</p>';
  }
  function board() {
    if (!H) return head('Group board', '', 'Head-to-Head') + '<p class="dmut">Loading…</p>';
    const B = H.board.length ? H.board : [];
    return head('Group board', esc(GR.name) + ' · Duel rating starts at 1500 and moves with every Football Duel against a member', 'Head-to-Head') + errBox()
      + (B.length ? '<div class="dlist">' + B.map((p, i) => '<div class="dcardrow' + (p.me ? ' dme' : '') + '"><span class="drank">' + (i + 1) + '</span><span class="dgrow"><b>' + esc(p.name) + (p.me ? ' (you)' : '') + '</b><span class="dmut">Football ' + p.fw + '-' + p.fl + (p.ft ? '-' + p.ft : '') + ' · Poker ' + p.pw + ' of ' + p.pg + ' · chips ' + (p.chips > 0 ? '+' : '') + p.chips + (p.bw + p.bl ? ' · vs Bot ' + p.bw + '-' + p.bl : '') + '</span></span><span class="dnum">' + p.elo + '</span></div>').join('') + '</div>' : '<p class="dmut">No finished games yet. Start one.</p>');
  }
  function newFb() {
    const M = (H && H.members) || [];
    return head('Football Duel', 'Who do you want to play?', 'Head-to-Head') + errBox()
      + '<div class="dlist">' + '<button type="button" class="dcardrow" data-a="mkfb" data-opp="bot"><span class="dico">🤖</span><span class="dgrow"><b>Oddable Bot</b><span class="dmut">Starts now. It learns your tendencies as the game goes.</span></span><span class="dgo">›</span></button>'
      + '<button type="button" class="dcardrow" data-a="mkfb" data-opp="open"><span class="dico">📣</span><span class="dgrow"><b>Anyone in the group</b><span class="dmut">First member to tap Play gets the game.</span></span><span class="dgo">›</span></button>'
      + M.map((m) => '<button type="button" class="dcardrow" data-a="mkfb" data-opp="' + att(m.pid) + '"><span class="dico">👤</span><span class="dgrow"><b>' + esc(m.name) + '</b><span class="dmut">They get an invite on their Head-to-Head screen.</span></span><span class="dgo">›</span></button>').join('') + '</div>'
      + '<h2 class="dh">How it plays</h2><div class="dbox"><p>Each snap, the offense picks a play and the defense picks a call, both in secret. When both are in, the play runs: the matchup decides the yards, with some luck. 25 seconds to call or the app picks for you.</p><p>4 quarters of 8 snaps. On 4th down you can also punt or kick. Tied after 4: overtime, next score wins.</p></div>';
  }
  function newPk() {
    const sel = (id, opts, v) => '<select id="' + id + '">' + opts.map(([k, l]) => '<option value="' + k + '"' + (k == v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
    return head('Poker table', 'Texas Hold\'em · play chips only', 'Head-to-Head') + errBox()
      + '<div class="dbox dform"><label>Starting chips' + sel('pkchips', [[500, '500'], [1000, '1,000'], [2000, '2,000'], [5000, '5,000']], 1000) + '</label>'
      + '<label>Bots at the table' + sel('pkbots', [[0, 'None: members only'], [1, '1 bot'], [2, '2 bots'], [3, '3 bots'], [4, '4 bots'], [5, '5 bots']], 1) + '</label>'
      + '<label>Blinds go up every' + sel('pklevel', [[5, '5 hands (fast)'], [10, '10 hands'], [15, '15 hands (long)']], 10) + '</label>'
      + btn('mkpk', 'Open the table', 'dpri dwide') + '</div>'
      + '<div class="dbox"><p>Any member can sit down until you start (8 seats). Blinds start at 10/20. 30 seconds to act or you check / fold. Last one with chips wins, or you end the table and the biggest stack wins.</p></div>';
  }

  // ---------- v305: Text the challenge (the phone's share sheet: Messages, WhatsApp...; copy where there is none) ----------
  const shareBtn = (g) => btn('share', '💬 Text the challenge', 'dpri dwide') + (SHR ? '<p class="dmut" role="status">' + SHR + '</p>' : '') + '<p class="dnote">They tap the link to open this game in Oddable. Not in ' + esc(GR.name) + ' yet? The text carries the group\'s invite link too: they join, then tap the game link.</p>';
  async function share() {
    const g = G; if (!g) return; const path = '?duel=' + GR.id + '.' + g.id;
    const join = GR.link ? (window.oddShareUrl ? window.oddShareUrl('?join=g.' + GR.link) : new URL('?join=g.' + GR.link, location.href).href) : '';
    const what = g.mode === 'football' ? 'challenged you to a Football Duel 🏈' : 'opened a poker table 🃏 (play chips)';
    const text = (ls('odd-name') || 'A friend') + ' ' + what + ' on Oddable, in "' + GR.name + '".' + (join ? ' Not in the group yet? Join it first: ' + join + ' then tap to play:' : ' Tap to play:');
    let r = ''; try { r = window.oddShare ? await window.oddShare(path, { title: 'Oddable Head-to-Head', text }) : ''; } catch (e) {}
    if (!window.oddShare) { const u = new URL(path, location.href).href; try { if (navigator.share) { await navigator.share({ title: 'Oddable Head-to-Head', text, url: u }); r = 'shared'; } else { await navigator.clipboard.writeText(text + ' ' + u); r = 'copied'; } } catch (e) { r = e && e.name === 'AbortError' ? 'cancel' : 'fail'; } }
    SHR = r === 'shared' ? 'Sent.' : r === 'copied' ? 'Link copied: paste it in a text.' : r === 'fail' ? 'Could not open sharing on this phone.' : ''; paint();
  }

  const sitOf = (b) => { if (!b) return ''; const o = ['', '1st', '2nd', '3rd', '4th'][b.down] || '', y = b.ballOn === 50 ? 'midfield' : b.ballOn < 50 ? 'own ' + b.ballOn : 'opp ' + (100 - b.ballOn); return o + ' & ' + (100 - b.ballOn <= 10 ? 'Goal' : b.toGo) + ' at ' + y; };
  // ---------- football game ----------
  function fbView(g) {
    const f = g.fb, A = g.seats[0], B = g.seats[1] || { name: '…' }, me = f.mySide;
    const nm = (sd) => esc(sd === 'A' ? A.name : B.name);
    const offName = nm(f.offense), my = (sd) => (sd === me ? ' dmine' : '');
    const rp = !!(window.OddDuelFx && window.OddDuelFx.busy()), sc0 = rp && f.log[1] ? f.log[1].score : rp ? { A: 0, B: 0 } : f.score; // during the replay: the score before the play
    const sb = '<div class="dscore"><div class="dteam' + my('A') + (f.offense === 'A' ? ' dball' : '') + '"><span>' + nm('A') + '</span><b>' + sc0.A + '</b></div><div class="dclock"><b>' + (f.quarter === 'OT' ? 'OT' : 'Q' + f.quarter) + '</b><span>' + f.playsLeft + ' snap' + (f.playsLeft === 1 ? '' : 's') + ' left</span></div><div class="dteam' + my('B') + (f.offense === 'B' ? ' dball' : '') + '"><span>' + nm('B') + '</span><b>' + sc0.B + '</b></div></div>';
    const field = '<div id="dfx" class="dfxw">' + (window.OddDuelFx ? '' : '<p class="dmut" style="padding:20px">Loading the field…</p>') + '</div>' + (f.last && !rp ? '<button type="button" class="dreplay" data-a="replay">▶ Watch the replay</button>' : '');
    const sit = '<p class="dsit"><b>' + esc(rp ? sitOf(f.last.before) : f.situation) + '</b> · ' + offName + ' has the ball' + (f.fg != null && f.myRole === 'off' && g.status === 'live' ? ' · field goal ' + Math.round(f.fg * 100) + '%' : '') + '</p>';
    let last = '';
    if (f.last && !rp) { const L = f.last, big = /TOUCHDOWN|INTERCEPTED|FUMBLE|SAFETY|SACKED|GOOD|BIG PLAY/.test(L.text);
      last = '<div class="dlast' + (big ? ' dbigp' : '') + '"><div class="dvs"><span>' + nm(L.offense) + '<b>' + (PLAY[L.offCall] || ['', L.offCall]).join(' ') + '</b></span><em>vs</em><span>' + nm(L.offense === 'A' ? 'B' : 'A') + '<b>' + (PLAY[L.defCall] || ['', L.defCall]).join(' ') + '</b></span></div><p>' + esc(L.text) + '</p></div>'; }
    let act = '';
    if (g.status === 'live' && me) {
      const s = secsLeft(f.deadline), oppN = nm(me === 'A' ? 'B' : 'A');
      if (f.called) act = '<div class="dwait"><b>' + (PLAY[f.myCall] || ['', ''])[0] + ' ' + esc((PLAY[f.myCall] || ['', f.myCall])[1]) + ' locked in.</b><span>' + (f.oppCalled ? 'Running the play…' : 'Waiting for ' + oppN + '… <span class="dtimer" data-dl="' + f.deadline + '">' + s + 's</span>') + '</span></div>';
      else act = '<h2 class="dh">' + (f.myRole === 'off' ? 'Your play (offense)' : 'Your call (defense)') + ' <span class="dtimer" data-dl="' + f.deadline + '">' + s + 's</span>' + (f.oppCalled ? ' <span class="dpill">' + oppN + ' is ready</span>' : '') + '</h2><div class="dplays">'
        + f.choices.map((k) => '<button type="button" class="dplay" data-a="call" data-p="' + att(k) + '"><span class="dbig">' + (PLAY[k] || ['?'])[0] + '</span><b>' + esc((PLAY[k] || ['', k])[1]) + (k === 'FG' && f.fg != null ? ' ' + Math.round(f.fg * 100) + '%' : '') + '</b><span>' + esc(HINT[k] || '') + '</span></button>').join('') + '</div>';
    }
    const over = g.status === 'over' || g.status === 'cancelled' ? '<div class="dover"><b>' + esc(g.result ? g.result.text : 'Game over') + '</b>' + (g.result && me ? '<span>' + (g.result.winner && g.seats[me === 'A' ? 0 : 1].pid === g.result.winner ? '🏆 You win!' : g.result.tie ? 'All square.' : 'Get them next time.') + '</span>' : '') + (g.mine ? btn('rematch', 'Rematch', 'dpri dwide') : '') + '</div>' : '';
    const log = f.log.length ? '<h2 class="dh">Play by play</h2><div class="dlist">' + f.log.map((L) => '<div class="dlog"><span class="dmut">' + (L.quarter === 'OT' ? 'OT' : 'Q' + L.quarter) + ' · ' + esc(nm(L.offense)) + '</span><span>' + esc((PLAY[L.offCall] || ['', L.offCall])[1]) + ' vs ' + esc((PLAY[L.defCall] || ['', L.defCall])[1]) + ': ' + esc(L.text) + '</span></div>').join('') + '</div>' : '';
    const foot = g.status === 'live' && me ? confirmBtn('resign', 'Resign', 'Tap again to resign (counts as a loss)') : '';
    return '<div class="dcols"><div>' + sb + field + sit + last + over + act + '</div><div>' + log + foot + '</div></div>';
  }

  // ---------- poker ----------
  function pkView(g) {
    if (g.status === 'waiting') {
      return '<div class="dbox"><p><b>Table open.</b> Members can tap Play on their Head-to-Head screen to sit down. ' + (g.isHost ? 'Start when everyone is in.' : 'The host starts the table.') + '</p></div>'
        + '<div class="dseats">' + g.seats.map((s) => '<div class="dseat"><b>' + (s.bot ? '🤖 ' : '👤 ') + esc(s.name) + '</b><span class="dmut">' + (s.pid === g.host ? 'host' : s.bot ? 'bot' : 'seated') + '</span></div>').join('') + '</div>'
        + (g.isHost ? '<div class="dbtnrow">' + btn('start', 'Start the table', 'dpri') + (g.seats.length < 8 ? btn('addbot', '+ Add a bot', 'dsec') : '') + '</div>' + shareBtn(g) + confirmBtn('cancel', 'Cancel the table', 'Tap again to cancel') : g.mine ? confirmBtn('leave', 'Leave the table', 'Tap again to leave') : btn('join', 'Sit down', 'dpri dwide', ' data-id="' + att(g.id) + '"'));
    }
    const p = g.pk; if (!p) return '<p class="dmut">Loading…</p>';
    const me = p.seats.find((s) => s.id === g.me);
    const res = p.lastResult && p.street === 'showdown' ? '<div class="dlast dbigp"><p>' + p.lastResult.results.map((r) => esc(r.name) + ' wins ' + r.amount + (r.hand ? ' with ' + esc(r.hand) : '')).join(' · ') + '</p>' + (g.status === 'live' && p.next ? '<span class="dmut">Next hand in <span class="dtimer" data-dl="' + p.next + '">' + secsLeft(p.next) + 's</span></span>' : '') + '</div>' : '';
    const table = '<div class="dtable"><div class="dpot">Pot <b>' + p.pot.toLocaleString() + '</b> · Hand ' + p.handNo + ' · Blinds ' + p.blinds[0] + '/' + p.blinds[1] + '</div><div class="dboard">' + [0, 1, 2, 3, 4].map((i) => (p.board[i] ? card(p.board[i]) : '<span class="dcard dempty"></span>')).join('') + '</div></div>';
    const seats = '<div class="dseats">' + p.seats.map((s) => '<div class="dseat' + (s.toAct ? ' dturn' : '') + (s.folded ? ' dfold' : '') + (me && s.id === me.id ? ' dmine' : '') + '"><div class="dsrow"><b>' + (s.dealer ? '<span class="ddeal">D</span>' : '') + esc(s.name) + '</b><span class="dnum">' + s.chips.toLocaleString() + '</span></div>'
      + '<div class="dsrow"><span class="dhole">' + (s.hole.length ? s.hole.map(card).join('') : '') + '</span><span class="dmut">' + (s.out ? 'out' : s.folded ? 'folded' : s.allIn ? 'ALL IN' : s.toAct ? (me && s.id === me.id ? 'your turn' : 'thinking…') + (s.bet ? ' · bet ' + s.bet : '') : s.bet ? 'bet ' + s.bet : '') + '</span></div>' + (s.handName ? '<div class="dmut">' + esc(s.handName) + '</div>' : '') + '</div>').join('') + '</div>';
    let act = '';
    if (p.legal && g.status === 'live') {
      const L = p.legal, rv = Math.max(L.minRaiseTo, Math.min(L.maxRaiseTo, RAISE == null ? L.minRaiseTo : RAISE));
      const q = (to, label) => (to >= L.minRaiseTo && to <= L.maxRaiseTo ? '<button type="button" class="dchip" data-a="rset" data-v="' + to + '">' + label + '</button>' : '');
      act = '<div class="dact"><div class="dacth"><b>Your turn</b> <span class="dtimer" data-dl="' + p.deadline + '">' + secsLeft(p.deadline) + 's</span>' + (me ? '<span class="dhole dbigh">' + me.hole.map(card).join('') + '</span>' : '') + '</div>'
        + '<div class="dbtnrow">' + btn('pk:fold', 'Fold', 'dsec') + (L.canCheck ? btn('pk:check', 'Check', 'dpri') : btn('pk:call', 'Call ' + L.toCall.toLocaleString(), 'dpri')) + '</div>'
        + (L.canRaise ? '<div class="draise"><input id="draise" type="range" min="' + L.minRaiseTo + '" max="' + L.maxRaiseTo + '" step="' + Math.max(1, Math.round(p.blinds[1] / 2)) + '" value="' + rv + '" aria-label="Raise to"><div class="dbtnrow">' + q(p.currentBet + Math.round(L.pot / 2), '½ pot') + q(p.currentBet + L.pot, 'Pot') + q(L.maxRaiseTo, 'All in') + '</div>' + btn('pk:raise', (L.canCheck && !p.currentBet ? 'Bet ' : 'Raise to ') + '<span id="draisev">' + rv.toLocaleString() + '</span>', 'dpri dwide') + '</div>' : '') + '</div>';
    } else if (g.status === 'live' && me && !me.folded && p.street !== 'showdown') act = '<div class="dwait"><b>Your cards</b><span class="dhole dbigh">' + me.hole.map(card).join('') + '</span><span>' + (p.seats[p.toAct] ? 'Waiting for ' + esc(p.seats[p.toAct].name) + '… <span class="dtimer" data-dl="' + p.deadline + '">' + secsLeft(p.deadline) + 's</span>' : '') + '</span></div>';
    const over = g.status === 'over' && g.result ? '<div class="dover"><b>' + esc(g.result.text) + '</b>' + (g.result.board ? '<div class="dlist">' + g.result.board.map((r, i) => '<div class="dlog"><span>' + (i + 1) + '. ' + esc(r.name) + '</span><span class="dnum">' + r.chips.toLocaleString() + ' (' + (r.net > 0 ? '+' : '') + r.net.toLocaleString() + ')</span></div>').join('') + '</div>' : '') + (g.mine ? btn('rematch', 'New table, same bots', 'dpri dwide') : '') + '</div>' : '';
    const log = p.log && p.log.length ? '<h2 class="dh">This hand</h2><div class="dlist">' + p.log.slice().reverse().map((t) => '<div class="dlog"><span>' + esc(t) + '</span></div>').join('') + '</div>' : '';
    const foot = g.status === 'live' ? (g.isHost ? confirmBtn('end', 'End the table after this hand', 'Tap again: biggest stack wins') : '') + (g.mine ? confirmBtn('leave', 'Leave the table', 'Tap again to leave (your chips stay as they are)') : '') : '';
    return over + res + '<div class="dcols"><div>' + table + act + seats + '</div><div>' + log + foot + '</div></div>';
  }

  function gameV() {
    const g = G;
    if (!g || g.id !== cur().id) return head('Head-to-Head', '', 'Head-to-Head') + errBox() + '<p class="dmut">Loading…</p>';
    const title = g.mode === 'football' ? '🏈 Football Duel' : '🃏 Poker';
    const sub = g.mode === 'football' ? g.seats.map((s) => esc(s.name)).join(' vs ') + (g.seats.length < 2 ? (g.isHost ? ' · waiting for ' + (g.invite === 'open' ? 'anyone in the group' : 'your opponent') : ' · challenged you') : '') : g.seats.length + ' seats · play chips';
    if (g.mode === 'football' && g.status === 'waiting') return head(title, sub, 'Head-to-Head') + errBox() + '<div class="dbox"><p>' + (g.isHost ? 'Invite sent' + (g.invite === 'open' ? ' to everyone in the group' : '') + '. Phones with Oddable alerts on get a ping. The game starts the moment they tap Play.' : 'Tap Play to start.') + '</p></div>' + (g.isHost ? shareBtn(g) + confirmBtn('cancel', 'Cancel the invite', 'Tap again to cancel') : btn('join', 'Play', 'dpri dwide', ' data-id="' + att(g.id) + '"'));
    return head(title, sub, 'Head-to-Head') + errBox() + (g.mode === 'football' ? (g.fb ? fbView(g) : '<div class="dover"><b>' + esc(g.result ? g.result.text : '') + '</b></div>') : pkView(g));
  }

  // ---------- paint / events ----------
  function WATCH() { const t = setInterval(() => { if (!window.OddDuelFx || !window.OddDuelFx.busy()) { clearInterval(t); paint(); } }, 250); }
  function paintBusy(on) { const x = el(); if (x) x.classList.toggle('dbusy', !!on); }
  function paint() {
    const x = el(); if (!x) return; const s = cur();
    if (expired()) { x.firstChild.innerHTML = head('Head-to-Head', '', 'Back to Groups') + '<div class="derr">' + esc(window.ODD_ENDED || 'Your time has ended. Pay now to unlock your picks, bets and groups.') + '</div>'; return; }
    const V = { home, board, newfb: newFb, newpk: newPk, game: gameV }[s.t] || home;
    const html = V(); const key = s.t + '|' + (s.id || '');
    const sy = x.scrollTop, focusRange = document.activeElement && document.activeElement.id === 'draise';
    if (focusRange) return; // never redraw under a finger on the raise slider
    x.firstChild.innerHTML = html; if (key === LASTKEY) x.scrollTop = sy; else x.scrollTop = 0; LASTKEY = key;
    if (s.t === 'game' && G && G.mode === 'football' && G.fb) { fxLoad(); const box = document.getElementById('dfx'); if (box && window.OddDuelFx) { const was = window.OddDuelFx.busy(); window.OddDuelFx.mount(box, G); if (!was && window.OddDuelFx.busy()) { const top = Math.max(0, box.getBoundingClientRect().top - x.getBoundingClientRect().top + x.scrollTop - 150); if (Math.abs(x.scrollTop - top) > 40) { x.scrollTop = top; } setTimeout(paint, 30); WATCH(); } } }
  }
  function click(ev) {
    const b = ev.target.closest('[data-a]'); if (!b || busy) return; const a = b.getAttribute('data-a'), id = b.getAttribute('data-id');
    if (a.startsWith('arm:')) { ARM = a.slice(4); paint(); setTimeout(() => { if (ARM === a.slice(4)) { ARM = ''; paint(); } }, 4000); return; }
    const armed = ARM; ARM = '';
    if (a === 'back') { err = ''; if (stack.length <= 1 || expired()) { shut(); try { if (window.OddGroups && window.OddGroups.refresh) window.OddGroups.refresh(); } catch (x) {} return; } stack.pop(); G = null; paint(); if (cur().t === 'home' || cur().t === 'board') loadHome(); return; }
    if (a === 'board') { stack.push({ t: 'board' }); return paint(); }
    if (a === 'newfb') { stack.push({ t: 'newfb' }); paint(); if (!H) loadHome(); return; }
    if (a === 'newpk') { stack.push({ t: 'newpk' }); return paint(); }
    if (a === 'open') return openGame(id);
    if (a === 'mkfb') return run('create', { mode: 'football', opp: b.getAttribute('data-opp') }, (j) => { stack = [stack[0], { t: 'game', id: j.game.id }]; });
    if (a === 'mkpk') { const v = (i) => (document.getElementById(i) || {}).value; return run('create', { mode: 'poker', chips: +v('pkchips'), bots: +v('pkbots'), level: +v('pklevel') }, (j) => { stack = [stack[0], { t: 'game', id: j.game.id }]; }); }
    if (a === 'join') return run('join', { id }, (j) => { if (cur().t !== 'game') stack.push({ t: 'game', id: j.game.id }); });
    if (a === 'decline') return run('decline', { id }, () => loadHome(true));
    const gid = G && G.id;
    if (a === 'call') return run('call', { id: gid, play: b.getAttribute('data-p'), n: G.fb ? G.fb.log.length && G.fb.last ? G.fb.last.n + 1 : 1 : 0 });
    if (a === 'rset') { RAISE = +b.getAttribute('data-v'); return paint(); }
    if (a.startsWith('pk:')) { const act = a.slice(3), amt = act === 'raise' ? +((document.getElementById('draise') || {}).value || RAISE || 0) : undefined; RAISE = null; return run('act', { id: gid, action: act === 'raise' && G.pk && G.pk.legal && amt >= G.pk.legal.maxRaiseTo ? 'allin' : act, amount: amt }); }
    if (['start', 'addbot'].includes(a)) return run(a, { id: gid });
    if (['resign', 'leave', 'cancel', 'end'].includes(a)) { if (armed !== a) return paint(); return run(a, { id: gid }, () => { if (a === 'cancel' || a === 'leave') { stack = [stack[0]]; loadHome(); } }); }
    if (a === 'replay') { if (window.OddDuelFx && G) { window.OddDuelFx.replay(G); paint(); WATCH(); } return; }
    if (a === 'share') return share();
    if (a === 'rematch') return run('rematch', { id: gid }, (j) => { stack = [stack[0], { t: 'game', id: j.game.id }]; });
  }
  function input(ev) { if (ev.target.id === 'draise') { RAISE = +ev.target.value; const v = document.getElementById('draisev'); if (v) v.textContent = RAISE.toLocaleString(); } }
  function poll() {
    clearInterval(POLL); clearInterval(TICK);
    POLL = setInterval(() => { if (!el()) return shut(); if (document.hidden || busy) return; const s = cur(); if (s.t === 'game') { if (!G || G.status === 'live' || G.status === 'waiting') loadGame(true); } else if (s.t === 'home' && (Date.now() % 10000) < 1600) loadHome(true); }, 1500);
    TICK = setInterval(() => { const x = el(); if (!x) return; x.querySelectorAll('.dtimer[data-dl]').forEach((t) => { t.textContent = secsLeft(+t.getAttribute('data-dl')) + 's'; }); }, 500);
  }

  function css() {
    if (document.getElementById('oduelcss')) return; const R = '#oduel', st = document.createElement('style'); st.id = 'oduelcss';
    st.textContent = R + '{--gp:var(--panel,#13161d);--gp2:var(--panel2,#1b1f29);--gl:var(--line,#272c38);--gi:var(--ink,#eef0f4);--gm:var(--muted,#8b93a3);--gv:var(--blue,#a78bfa);--gg:var(--green,#4fd18b);--gr:var(--red,#ff5a4d);--hg:linear-gradient(135deg,#7c3aed 0%,#4c1d95 55%,#1b1f29 100%);position:fixed;top:0;right:0;left:0;bottom:0;z-index:46;background:var(--bg,#0a0c10);color:var(--gi);overflow:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left}'
      + 'html.cb ' + R + '{--hg:linear-gradient(135deg,#003594 0%,#002b5c 38%,#041e42 74%,#08111f 100%)}'
      + R + ' *{box-sizing:border-box}' + R + ' .din0{max-width:1328px;margin:0 auto;padding:0 16px calc(90px + env(safe-area-inset-bottom))}' + R + '.dbusy button{opacity:.65}'
      + R + ' .dhead{margin:0 -16px 12px;padding:max(10px,env(safe-area-inset-top)) 16px 14px;background:var(--hg);border-radius:0 0 26px 26px;color:#fff}' + R + ' .dhead h1{font-size:26px;margin:6px 0 2px;color:#fff}' + R + ' .dsub{margin:0;color:#e9ddff;font-size:13px}'
      + R + ' .dback{background:none;border:0;color:#fff;font:inherit;font-weight:600;padding:6px 0;cursor:pointer}'
      + R + ' h2.dh{font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--gm);margin:18px 0 8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}'
      + R + ' button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}' + R + ' .dmut{color:var(--gm);font-size:13px}' + R + ' .dnote{color:var(--gm);font-size:12px;margin:18px 0}'
      + R + ' .derr{background:#ff5a4d22;border:1px solid var(--gr);border-radius:12px;padding:10px 12px;margin:0 0 12px}'
      + R + ' .dpri,' + R + ' .dsec,' + R + ' .ddanger{border-radius:12px;padding:12px 16px;font-weight:700;min-height:46px;border:1px solid var(--gv)}' + R + ' .dpri{background:var(--gv);color:#fff}' + R + ' .dsec{background:var(--gp);color:var(--gi);border-color:var(--gl)}' + R + ' .ddanger{background:var(--gr);border-color:var(--gr);color:#fff}' + R + ' .dwide{display:block;width:100%;margin:10px 0}'
      + R + ' .dtiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:4px 0 14px}' + R + ' .dtile{position:relative;text-align:left;background:var(--gp);border:1px solid var(--gl);border-radius:14px;padding:12px 14px}' + R + ' .dtile b{display:block;font-size:22px;font-variant-numeric:tabular-nums}' + R + ' .dtile span{color:var(--gm);font-size:12px}' + R + ' .dtile i{position:absolute;right:12px;top:12px;color:var(--gm);font-style:normal}'
      + R + ' .dnew{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}' + R + ' .dpick{text-align:left;background:var(--gp2);border:1px solid var(--gv);border-radius:16px;padding:14px 16px;display:grid;grid-template-columns:auto 1fr;column-gap:12px;align-items:center}' + R + ' .dpick .dbig{grid-row:span 2;font-size:34px}' + R + ' .dpick b{font-size:17px}' + R + ' .dpick span:last-child{color:var(--gm);font-size:13px}'
      + R + ' .dlist{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:8px}' + R + ' .dcardrow{display:flex;align-items:center;gap:12px;width:100%;text-align:left;background:var(--gp);border:1px solid var(--gl);border-radius:14px;padding:12px 14px;min-height:60px}' + R + ' .dcardrow.dme{border-color:var(--gv)}' + R + ' .dico{font-size:24px;flex:none}' + R + ' .dgrow{flex:1;min-width:0;display:flex;flex-direction:column}' + R + ' .dgrow b{overflow-wrap:anywhere}' + R + ' .dgo{color:var(--gm);font-size:20px}' + R + ' .dbtns{display:flex;gap:6px;flex:none}' + R + ' .dbtns button{min-height:40px;padding:8px 12px}'
      + R + ' .drank{width:28px;height:28px;border-radius:50%;background:var(--gp2);display:grid;place-items:center;font-weight:700;flex:none}' + R + ' .dnum{font-variant-numeric:tabular-nums;font-weight:700;text-align:right;flex:none}'
      + R + ' .dbox{background:var(--gp);border:1px solid var(--gl);border-radius:14px;padding:12px 14px;margin:0 0 12px}' + R + ' .dbox p{margin:0 0 8px}' + R + ' .dbox p:last-child{margin:0}' + R + ' .dform label{display:block;margin:0 0 12px;font-weight:600}' + R + ' .dform select{display:block;width:100%;margin-top:6px;padding:12px;border-radius:10px;background:var(--gp2);color:var(--gi);border:1px solid var(--gl);font:inherit}'
      + R + ' .dcols{display:grid;grid-template-columns:1fr;gap:0 18px}@media(min-width:900px){' + R + ' .dcols{grid-template-columns:minmax(0,3fr) minmax(0,2fr)}}'
      // football
      + R + ' .dscore{display:grid;grid-template-columns:1fr auto 1fr;gap:8px;align-items:stretch;margin:0 0 10px}' + R + ' .dteam{background:var(--gp);border:1px solid var(--gl);border-radius:14px;padding:10px;text-align:center}' + R + ' .dteam span{display:block;font-size:13px;color:var(--gm);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' + R + ' .dteam b{font-size:34px;font-variant-numeric:tabular-nums}' + R + ' .dteam.dmine{border-color:var(--gv)}' + R + ' .dteam.dball span::after{content:" 🏈"}' + R + ' .dclock{display:flex;flex-direction:column;justify-content:center;align-items:center;padding:0 6px}' + R + ' .dclock b{font-size:20px}' + R + ' .dclock span{font-size:12px;color:var(--gm);white-space:nowrap}'
      + R + ' .dfxw{position:relative;width:100%;aspect-ratio:16/9;max-height:440px;border-radius:14px;overflow:hidden;border:2px solid #ffffff44;background:#174d2a;margin:0 0 6px}' + R + ' .dfxsvg{display:block;width:100%;height:100%;cursor:pointer;touch-action:manipulation}' + R + ' .dreplay{background:none;border:0;color:var(--gv);font-weight:700;padding:4px 0;min-height:36px}'
      + R + ' .dsit{margin:6px 0 10px;font-size:14px}' + R + ' .dlast{background:var(--gp2);border:1px solid var(--gl);border-radius:14px;padding:10px 12px;margin:0 0 10px}' + R + ' .dlast.dbigp{border-color:#f5c542}' + R + ' .dlast p{margin:6px 0 0;font-weight:700}' + R + ' .dvs{display:flex;gap:8px;align-items:center;justify-content:space-between;font-size:13px;color:var(--gm)}' + R + ' .dvs span{display:flex;flex-direction:column;min-width:0}' + R + ' .dvs span:last-child{text-align:right}' + R + ' .dvs b{color:var(--gi);font-size:15px}' + R + ' .dvs em{font-style:normal;font-weight:700}'
      + R + ' .dplays{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}' + R + ' .dplay{text-align:left;background:var(--gp);border:1px solid var(--gl);border-radius:14px;padding:10px 12px;min-height:96px;display:flex;flex-direction:column;gap:2px}' + R + ' .dplay:active{border-color:var(--gv);background:var(--gp2)}' + R + ' .dplay .dbig{font-size:26px}' + R + ' .dplay span:last-child{font-size:12px;color:var(--gm)}'
      + R + ' .dtimer{font-variant-numeric:tabular-nums;background:var(--gp2);border-radius:999px;padding:1px 8px;color:var(--gi);font-size:12px}' + R + ' .dpill{background:#4fd18b33;color:var(--gg);border-radius:999px;padding:1px 8px;font-size:12px;text-transform:none;letter-spacing:0}'
      + R + ' .dwait{background:var(--gp2);border:1px dashed var(--gv);border-radius:14px;padding:14px;margin:10px 0;display:flex;flex-direction:column;gap:6px}' + R + ' .dover{background:var(--gp2);border:1px solid #f5c542;border-radius:14px;padding:14px;margin:0 0 12px;display:flex;flex-direction:column;gap:6px}' + R + ' .dover b{font-size:18px}'
      + R + ' .dlog{display:flex;flex-direction:column;gap:2px;background:var(--gp);border:1px solid var(--gl);border-radius:12px;padding:8px 12px;font-size:14px}'
      // poker
      + R + ' .dtable{background:radial-gradient(ellipse at center,#1f6f45 0%,#124a2e 75%);border:3px solid #5b3a1a;border-radius:60px;padding:16px 12px;margin:0 0 12px;text-align:center}' + R + ' .dpot{color:#e8ffe8;font-size:13px;margin:0 0 8px}' + R + ' .dpot b{font-size:18px}' + R + ' .dboard{display:flex;gap:6px;justify-content:center;flex-wrap:wrap}'
      + R + ' .dcard{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;width:42px;height:58px;border-radius:7px;background:#fff;color:#111;font-weight:800;line-height:1;box-shadow:0 1px 3px #0006;vertical-align:middle}' + R + ' .dcard b{font-size:18px}' + R + ' .dcard i{font-style:normal;font-size:18px}' + R + ' .dcard.dred{color:#d01f2f}' + R + ' .dcard.dback2{background:repeating-linear-gradient(45deg,#7c3aed 0 4px,#4c1d95 4px 8px);border:2px solid #fff}' + R + ' .dcard.dempty{background:#ffffff14;box-shadow:none;border:1px dashed #ffffff55}'
      + R + ' .dhole{display:inline-flex;gap:3px}' + R + ' .dseat .dcard{width:28px;height:38px}' + R + ' .dseat .dcard b,' + R + ' .dseat .dcard i{font-size:13px}' + R + ' .dbigh .dcard{width:52px;height:72px}' + R + ' .dbigh .dcard b,' + R + ' .dbigh .dcard i{font-size:22px}'
      + R + ' .dseats{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px;margin:0 0 12px}' + R + ' .dseat{background:var(--gp);border:1px solid var(--gl);border-radius:12px;padding:8px 10px;display:flex;flex-direction:column;gap:4px}' + R + ' .dseat.dturn{border-color:#f5c542;box-shadow:0 0 0 1px #f5c542}' + R + ' .dseat.dfold{opacity:.5}' + R + ' .dseat.dmine{border-color:var(--gv)}' + R + ' .dsrow{display:flex;justify-content:space-between;align-items:center;gap:6px;min-height:20px}' + R + ' .ddeal{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#fff;color:#111;font-size:11px;margin-right:4px}'
      + R + ' .dact{background:var(--gp2);border:1px solid var(--gv);border-radius:16px;padding:12px;margin:0 0 12px}' + R + ' .dacth{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px}' + R + ' .dacth .dhole{margin-left:auto}' + R + ' .dbtnrow{display:flex;gap:8px;flex-wrap:wrap}' + R + ' .dbtnrow>button{flex:1;min-width:100px}' + R + ' .draise{margin-top:10px}' + R + ' .draise input{width:100%;height:36px;accent-color:#a78bfa}' + R + ' .dchip{background:var(--gp);border:1px solid var(--gl);border-radius:999px;padding:8px 10px;min-height:40px;font-weight:600}';
    document.head.appendChild(st);
  }
  function fit() { const x = el(), o = document.getElementById('ogrp'); if (!x) return; x.style.left = o ? o.style.left || '0' : '0'; x.style.bottom = o ? o.style.bottom || '0' : '0'; x.style.zIndex = String(1 + (o ? +getComputedStyle(o).zIndex || 45 : 45)); }
  function mount() { css(); let x = el(); if (x) x.remove(); x = document.createElement('div'); x.id = 'oduel'; x.setAttribute('role', 'dialog'); x.setAttribute('aria-label', 'Head-to-Head'); x.innerHTML = '<div class="din0"></div>'; document.body.appendChild(x); fit(); window.addEventListener('resize', fit); x.addEventListener('click', click); x.addEventListener('input', input); poll(); }
  function shut() { try { if (window.OddDuelFx) window.OddDuelFx.stop(); } catch (e) {} clearInterval(POLL); clearInterval(TICK); window.removeEventListener('resize', fit); const x = el(); if (x) x.remove(); busy = false; }
  window.OddDuel = {
    open: (gr, gameId) => { GR = { id: String(gr.id), name: String(gr.name || ''), link: String(gr.link || '').replace(/[^A-Za-z0-9]/g, '') }; H = null; G = null; err = ''; ARM = ''; SHR = ''; stack = [{ t: 'home' }]; mount(); paint(); loadHome(); if (gameId && /^[A-Z2-9]{10}$/.test(String(gameId))) openGame(String(gameId)); },
    close: shut, fit, isOpen: () => !!el(),
  };
})();
