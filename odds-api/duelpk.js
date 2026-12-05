// Texas Hold'em engine (play chips only), 2-8 seats, side pots, blinds that rise.
'use strict';

const RANKS = '23456789TJQKA';
const SUITS = 'shdc';
const HAND_NAMES = ['High Card', 'Pair', 'Two Pair', 'Three of a Kind', 'Straight', 'Flush', 'Full House', 'Four of a Kind', 'Straight Flush'];

function newDeck(rng = Math.random) {
  const d = [];
  for (const r of RANKS) for (const s of SUITS) d.push(r + s);
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
const rv = c => RANKS.indexOf(c[0]) + 2;

// score 5 cards -> array, compare lexicographically
function score5(cards) {
  const vals = cards.map(rv).sort((a, b) => b - a);
  const suits = cards.map(c => c[1]);
  const flush = suits.every(s => s === suits[0]);
  const uniq = [...new Set(vals)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (vals[0] - vals[4] === 4) straightHigh = vals[0];
    else if (vals.join() === '14,5,4,3,2') straightHigh = 5;
  }
  const cnt = {}; vals.forEach(v => { cnt[v] = (cnt[v] || 0) + 1; });
  const groups = Object.entries(cnt).map(([v, c]) => [c, +v]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const byGroup = groups.map(g => g[1]);
  if (straightHigh && flush) return [8, straightHigh];
  if (groups[0][0] === 4) return [7, ...byGroup];
  if (groups[0][0] === 3 && groups[1][0] === 2) return [6, ...byGroup];
  if (flush) return [5, ...vals];
  if (straightHigh) return [4, straightHigh];
  if (groups[0][0] === 3) return [3, ...byGroup];
  if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...byGroup];
  if (groups[0][0] === 2) return [1, ...byGroup];
  return [0, ...vals];
}
function cmp(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}
function best7(cards) {
  let best = null, bestCards = null;
  const n = cards.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++)
    for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
      const h = [cards[a], cards[b], cards[c], cards[d], cards[e]];
      const s = score5(h);
      if (!best || cmp(s, best) > 0) { best = s; bestCards = h; }
    }
  return { score: best, cards: bestCards, name: HAND_NAMES[best[0]] };
}

class Table {
  constructor(opts = {}) {
    this.maxSeats = Math.min(8, Math.max(2, opts.maxSeats || 8));
    this.startChips = opts.startChips || 1000;
    this.blindLevels = [[10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400]];
    this.handsPerLevel = opts.handsPerLevel || 10;
    this.level = 0;
    this.seats = [];
    this.dealer = -1;
    this.handNo = 0;
    this.street = 'waiting';
    this.board = [];
    this.log = [];
    this.rng = opts.rng || Math.random;
    this.lastResult = null;
  }
  get blinds() { return this.blindLevels[Math.min(this.level, this.blindLevels.length - 1)]; }

  sit(id, name, isBot = false) {
    if (this.seats.find(s => s.id === id)) return this.seats.find(s => s.id === id);
    if (this.seats.length >= this.maxSeats) throw new Error('Table is full');
    const s = { id, name, isBot, chips: this.startChips, hole: [], folded: true, allIn: false, bet: 0, total: 0, acted: false, out: false, won: 0 };
    this.seats.push(s);
    return s;
  }
  leave(id) {
    const i = this.seats.findIndex(s => s.id === id);
    if (i < 0) return;
    const s = this.seats[i];
    if (this.inHand() && !s.folded) {
      s.leaving = true;
      if (this.seats[this.toAct] === s) { this.act(id, 'fold'); return; }
      s.folded = true;
      if (this.activeCount() === 1) this.finish();
      else if (this.roundDone()) this.advanceStreet();
      return;
    }
    if (this.inHand()) { s.leaving = true; return; }
    this.seats.splice(i, 1);
    if (this.dealer >= i) this.dealer--;
    if (this.toAct !== undefined && this.toAct >= i) this.toAct--;
  }
  inHand() { return ['preflop', 'flop', 'turn', 'river'].includes(this.street); }
  playersWithChips() { return this.seats.filter(s => s.chips > 0 && !s.leaving); }
  nextIdx(i, pred) {
    const n = this.seats.length;
    for (let k = 1; k <= n; k++) { const j = (i + k + n) % n; if (pred(this.seats[j], j)) return j; }
    return -1;
  }
  canStart() { return !this.inHand() && this.playersWithChips().length >= 2; }

  startHand() {
    // remove leavers / busted bots
    this.seats = this.seats.filter(s => !s.leaving);
    this.seats.forEach(s => { s.out = s.chips <= 0; });
    if (this.playersWithChips().length < 2) { this.street = 'waiting'; return false; }
    this.handNo++;
    if (this.handNo > 1 && (this.handNo - 1) % this.handsPerLevel === 0) this.level++;
    this.deck = newDeck(this.rng);
    this.board = [];
    this.lastResult = null;
    this.seats.forEach(s => { s.hole = []; s.folded = s.out; s.allIn = false; s.bet = 0; s.total = 0; s.acted = false; s.won = 0; s.shown = null; });
    const live = (s) => !s.out;
    this.dealer = this.nextIdx(this.dealer, live);
    const headsUp = this.seats.filter(live).length === 2;
    const sbI = headsUp ? this.dealer : this.nextIdx(this.dealer, live);
    const bbI = this.nextIdx(sbI, live);
    this.seats.forEach(s => { if (live(s)) s.hole = [this.deck.pop(), this.deck.pop()]; });
    const [sb, bb] = this.blinds;
    this.post(sbI, sb); this.post(bbI, bb);
    this.currentBet = bb; this.minRaise = bb;
    this.street = 'preflop';
    this.sbI = sbI; this.bbI = bbI;
    this.toAct = this.nextIdx(bbI, s => !s.folded && !s.allIn);
    this.log = [`Hand #${this.handNo} — blinds ${sb}/${bb}`];
    this.actionDeadline = Date.now() + 30000;
    if (this.toAct < 0 || this.roundDone()) this.advanceStreet();
    return true;
  }
  post(i, amt) {
    const s = this.seats[i];
    const a = Math.min(amt, s.chips);
    s.chips -= a; s.bet += a; s.total += a;
    if (s.chips === 0) s.allIn = true;
  }
  pot() { return this.seats.reduce((t, s) => t + s.total, 0); }
  activeCount() { return this.seats.filter(s => !s.folded).length; }

  legal(id) {
    if (!this.inHand()) return null;
    const s = this.seats[this.toAct];
    if (!s || s.id !== id) return null;
    const toCall = Math.min(this.currentBet - s.bet, s.chips);
    const minTo = Math.min(this.currentBet + this.minRaise, s.bet + s.chips);
    return {
      toCall, canCheck: toCall === 0, canRaise: s.chips > toCall,
      minRaiseTo: minTo, maxRaiseTo: s.bet + s.chips, pot: this.pot(),
    };
  }

  act(id, action, amount) {
    const L = this.legal(id);
    if (!L) throw new Error('Not your turn');
    const s = this.seats[this.toAct];
    if (action === 'check' && !L.canCheck) action = 'call';
    if (action === 'fold') { s.folded = true; this.log.push(`${s.name} folds`); }
    else if (action === 'check') { this.log.push(`${s.name} checks`); }
    else if (action === 'call') { this.post(this.toAct, L.toCall); this.log.push(`${s.name} calls ${L.toCall}${s.allIn ? ' (all-in)' : ''}`); }
    else if (action === 'raise' || action === 'allin') {
      let to = action === 'allin' ? L.maxRaiseTo : Math.floor(Number(amount) || 0);
      to = Math.max(L.minRaiseTo, Math.min(to, L.maxRaiseTo));
      if (to <= this.currentBet) { this.post(this.toAct, L.toCall); this.log.push(`${s.name} calls ${L.toCall} (all-in)`); }
      else {
        const raiseBy = to - this.currentBet;
        const full = raiseBy >= this.minRaise;
        this.post(this.toAct, to - s.bet);
        if (full) { this.minRaise = raiseBy; this.seats.forEach(o => { if (o !== s) o.acted = false; }); }
        else this.seats.forEach(o => { if (o !== s && o.bet < to) o.acted = false; });
        this.currentBet = to;
        this.log.push(`${s.name} ${s.allIn ? 'goes all-in' : 'raises'} to ${to}`);
      }
    } else throw new Error('Bad action');
    s.acted = true;
    this.afterAction();
  }

  roundDone() {
    return this.seats.every(s => s.folded || s.allIn || (s.acted && s.bet === this.currentBet));
  }

  afterAction() {
    if (this.activeCount() === 1) return this.finish();
    if (this.roundDone()) return this.advanceStreet();
    this.toAct = this.nextIdx(this.toAct, s => !s.folded && !s.allIn);
    this.actionDeadline = Date.now() + 30000;
  }

  advanceStreet() {
    this.seats.forEach(s => { s.bet = 0; s.acted = false; });
    this.currentBet = 0; this.minRaise = this.blinds[1];
    const canAct = this.seats.filter(s => !s.folded && !s.allIn).length;
    const next = { preflop: 'flop', flop: 'turn', turn: 'river', river: 'showdown' }[this.street];
    if (next === 'flop') { this.deck.pop(); this.board.push(this.deck.pop(), this.deck.pop(), this.deck.pop()); }
    else if (next === 'turn' || next === 'river') { this.deck.pop(); this.board.push(this.deck.pop()); }
    this.street = next;
    if (next === 'showdown') return this.finish();
    this.log.push(`${next.toUpperCase()}: ${this.board.join(' ')}`);
    if (canAct <= 1) return this.advanceStreet(); // run it out
    this.toAct = this.nextIdx(this.dealer, s => !s.folded && !s.allIn);
    this.actionDeadline = Date.now() + 30000;
  }

  finish() {
    const contenders = this.seats.filter(s => !s.folded);
    const results = [];
    if (contenders.length === 1) {
      const w = contenders[0]; const p = this.pot();
      w.chips += p; w.won = p;
      results.push({ id: w.id, name: w.name, amount: p, hand: null });
      this.log.push(`${w.name} wins ${p}`);
    } else {
      while (this.board.length < 5) this.board.push(this.deck.pop());
      contenders.forEach(s => { s.best = best7([...s.hole, ...this.board]); s.shown = s.hole; });
      // side pots
      const levels = [...new Set(this.seats.filter(s => s.total > 0).map(s => s.total))].sort((a, b) => a - b);
      let prev = 0;
      for (const lv of levels) {
        const contributors = this.seats.filter(s => s.total >= lv);
        const potAmt = contributors.length * (lv - prev) + this.seats.filter(s => s.total > prev && s.total < lv).reduce((t, s) => t + (s.total - prev), 0);
        const eligible = contributors.filter(s => !s.folded);
        prev = lv;
        if (!potAmt) continue;
        if (!eligible.length) { // everyone eligible folded: give to best remaining contender
          const w = contenders.slice().sort((a, b) => cmp(b.best.score, a.best.score))[0];
          w.chips += potAmt; w.won += potAmt; continue;
        }
        let top = [];
        for (const s of eligible) {
          if (!top.length || cmp(s.best.score, top[0].best.score) > 0) top = [s];
          else if (cmp(s.best.score, top[0].best.score) === 0) top.push(s);
        }
        const share = Math.floor(potAmt / top.length);
        let rem = potAmt - share * top.length;
        top.forEach(w => { w.chips += share + (rem-- > 0 ? 1 : 0); w.won += share; });
      }
      contenders.forEach(s => { if (s.won) { results.push({ id: s.id, name: s.name, amount: s.won, hand: s.best.name }); this.log.push(`${s.name} wins ${s.won} with ${s.best.name}`); } });
    }
    this.street = 'showdown';
    this.toAct = -1;
    this.lastResult = { results, board: [...this.board], at: Date.now() };
    return results;
  }

  // public view for one viewer
  view(viewerId) {
    const L = this.legal(viewerId);
    return {
      street: this.street, board: this.board, pot: this.pot(), handNo: this.handNo,
      blinds: this.blinds, currentBet: this.currentBet || 0, dealer: this.dealer,
      toAct: this.toAct, deadline: this.actionDeadline, log: this.log.slice(-8),
      lastResult: this.lastResult, maxSeats: this.maxSeats,
      seats: this.seats.map((s, i) => ({
        id: s.id, name: s.name, chips: s.chips, bet: s.bet, folded: s.folded, allIn: s.allIn, isBot: s.isBot, out: s.out,
        dealer: i === this.dealer, toAct: i === this.toAct,
        hole: s.id === viewerId ? s.hole : (s.shown && this.street === 'showdown' ? s.shown : (s.hole.length ? ['??', '??'] : [])),
        handName: s.best && this.street === 'showdown' && s.shown ? s.best.name : null,
      })),
      legal: L,
    };
  }

  // simple bot: preflop by hand strength, postflop by made hand
  botAction(id) {
    const L = this.legal(id); if (!L) return null;
    const s = this.seats[this.toAct];
    let strength;
    if (this.board.length === 0) {
      const [a, b] = s.hole.map(rv).sort((x, y) => y - x);
      const pair = a === b, suited = s.hole[0][1] === s.hole[1][1];
      strength = (a + b) / 28 + (pair ? 0.35 : 0) + (suited ? 0.06 : 0) + (a - b <= 2 ? 0.04 : 0) - 0.35;
    } else {
      const bst = best7([...s.hole, ...this.board]);
      strength = bst.score[0] / 4 + (bst.score[1] || 0) / 60 - 0.1;
    }
    strength += (this.rng() - 0.5) * 0.25;
    const potOdds = L.toCall / (L.pot + L.toCall || 1);
    if (strength > 0.75 && L.canRaise) return { action: 'raise', amount: Math.min(L.maxRaiseTo, Math.max(L.minRaiseTo, this.currentBet + Math.round(L.pot * 0.7))) };
    if (L.canCheck) return { action: strength > 0.55 && L.canRaise && this.rng() < 0.4 ? 'raise' : 'check', amount: L.minRaiseTo };
    if (strength > potOdds + 0.15) return { action: 'call' };
    return { action: 'fold' };
  }
}

module.exports = { Table, best7, score5, cmp, newDeck, HAND_NAMES };
