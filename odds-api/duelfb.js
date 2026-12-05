// Football Duel engine: simultaneous secret play calls, matchup table + randomness.
'use strict';

const OFF_PLAYS = {
  RUN_IN:  { label: 'Inside Run',  icon: '🏃' },
  RUN_OUT: { label: 'Outside Run', icon: '↪️' },
  SHORT:   { label: 'Short Pass',  icon: '🎯' },
  DEEP:    { label: 'Deep Pass',   icon: '🚀' },
  SCREEN:  { label: 'Screen',      icon: '🧱' },
  SNEAK:   { label: 'QB Sneak',    icon: '💪' },
};
const FOURTH_PLAYS = {
  PUNT: { label: 'Punt', icon: '🦶' },
  FG:   { label: 'Field Goal', icon: '🥅' },
};
const DEF_PLAYS = {
  BLITZ:     { label: 'Blitz',     icon: '⚡' },
  ZONE:      { label: 'Zone',      icon: '🕸️' },
  MAN:       { label: 'Man',       icon: '🔒' },
  RUN_STUFF: { label: 'Run Stuff', icon: '🧱' },
  PREVENT:   { label: 'Prevent',   icon: '🛡️' },
};

// [mean yards, sd, completion% (passes) , turnover%, sack%]
const T = {
  RUN_IN:  { BLITZ:[5,4,1,.01,0], ZONE:[4,3,1,.01,0], MAN:[5,3,1,.01,0], RUN_STUFF:[0,2,1,.03,0], PREVENT:[7,4,1,.01,0] },
  RUN_OUT: { BLITZ:[7,6,1,.01,0], ZONE:[3,4,1,.01,0], MAN:[4,4,1,.01,0], RUN_STUFF:[0,3,1,.03,0], PREVENT:[6,5,1,.01,0] },
  SHORT:   { BLITZ:[8,4,.62,.02,.12], ZONE:[4,3,.60,.05,.03], MAN:[6,4,.65,.03,.04], RUN_STUFF:[8,4,.80,.01,.02], PREVENT:[6,3,.78,.01,.01] },
  DEEP:    { BLITZ:[24,10,.45,.04,.25], ZONE:[6,8,.35,.10,.05], MAN:[16,10,.45,.06,.06], RUN_STUFF:[28,10,.62,.03,.04], PREVENT:[3,6,.30,.12,.02] },
  SCREEN:  { BLITZ:[12,7,.85,.01,.02], ZONE:[3,3,.80,.02,.01], MAN:[5,4,.80,.02,.01], RUN_STUFF:[5,4,.80,.02,.01], PREVENT:[7,4,.85,.01,.01] },
  SNEAK:   { BLITZ:[2,1.5,1,.01,0], ZONE:[2.5,1,1,0,0], MAN:[2.5,1,1,0,0], RUN_STUFF:[0.5,1,1,.02,0], PREVENT:[3,1,1,0,0] },
};

const PLAYS_PER_QUARTER = Number(process.env.DUEL_SNAPS) || 8;
const START = Number(process.env.DUEL_START) || 40; // drives start here (kickoff / touchback)
const YDS = Number(process.env.DUEL_YDS) || 2.0;     // yardage scale on the matchup table
const BIG = Number(process.env.DUEL_BIG) || 0.10;    // chance of a breakaway on a completed / gained play

function gauss(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function fgChance(dist) {
  if (dist <= 30) return 0.97;
  if (dist <= 40) return 0.88;
  if (dist <= 50) return 0.72;
  if (dist <= 55) return 0.5;
  if (dist <= 60) return 0.25;
  return 0.05;
}

function newGame(firstOffense = 'A') {
  return {
    quarter: 1, playsLeft: PLAYS_PER_QUARTER, ot: false,
    offense: firstOffense, firstOffense,
    ballOn: START, down: 1, toGo: 10,
    score: { A: 0, B: 0 },
    log: [], over: false, winner: null, playNo: 0,
  };
}

const other = s => (s === 'A' ? 'B' : 'A');

function yardText(ballOn) {
  if (ballOn === 50) return 'midfield';
  return ballOn < 50 ? `own ${ballOn}` : `opp ${100 - ballOn}`;
}

function legalOffense(g) {
  const keys = Object.keys(OFF_PLAYS);
  if (g.down === 4) keys.push('PUNT', 'FG');
  return keys;
}

function changePossession(g, ballOn) {
  g.offense = other(g.offense);
  g.ballOn = Math.max(1, Math.min(99, ballOn));
  g.down = 1;
  g.toGo = Math.min(10, 100 - g.ballOn);
}

function score(g, team, pts, text) {
  g.score[team] += pts;
  return text;
}

// resolve one snap. offCall/defCall are keys. Returns result object, mutates g.
function resolve(g, offCall, defCall, rng = Math.random) {
  if (g.over) return null;
  const off = g.offense, def = other(off);
  const before = { ballOn: g.ballOn, down: g.down, toGo: g.toGo };
  let yards = 0, text = '', kind = 'play', big = false;
  g.playNo++;

  if (offCall === 'PUNT') {
    const net = Math.round(40 + gauss(rng) * 6);
    const land = g.ballOn + net;
    kind = 'punt';
    if (land >= 100) { text = `Punt into the end zone. Touchback.`; changePossession(g, 20); }
    else { text = `Punt, ${net} yards.`; changePossession(g, 100 - land); }
  } else if (offCall === 'FG') {
    const dist = 100 - g.ballOn + 17;
    const ok = rng() < fgChance(dist) * (defCall === 'BLITZ' ? 0.93 : 1);
    kind = 'fg';
    if (ok) { text = score(g, off, 3, `${dist}-yard field goal is GOOD!`); changePossession(g, START); }
    else { text = `${dist}-yard field goal is NO GOOD.`; changePossession(g, 100 - Math.max(g.ballOn, 20)); }
  } else {
    const [mean, sd, comp, to, sack] = T[offCall][defCall];
    const r = rng();
    if (r < sack) {
      yards = -Math.round(5 + rng() * 6); kind = 'sack'; text = `SACKED! Loss of ${-yards}.`;
    } else if (r < sack + to) {
      kind = 'turnover';
      const isPass = comp < 1;
      text = isPass ? 'INTERCEPTED!' : 'FUMBLE! Defense recovers!';
      const spot = g.ballOn + (isPass ? Math.round(Math.max(0, mean)) : 0);
      if (spot >= 100) changePossession(g, 20); else changePossession(g, 100 - spot);
    } else if (comp < 1 && rng() > comp) {
      kind = 'incomplete'; text = 'Incomplete.';
    } else {
      yards = Math.round(mean * YDS + gauss(rng) * sd);
      if (rng() < BIG && mean > 3) { yards += 20 + Math.round(rng() * 35); big = true; }
      if (offCall === 'SNEAK') yards = Math.max(-1, Math.min(yards, 6));
      text = yards > 0 ? `Gain of ${yards}.` : yards === 0 ? 'No gain.' : `Loss of ${-yards}.`;
      if (big) text = `BIG PLAY! ${text}`;
    }

    if (kind !== 'turnover') {
      g.ballOn += yards;
      if (g.ballOn >= 100) {
        kind = 'td';
        text = score(g, off, 7, `TOUCHDOWN! ${text}`);
        changePossession(g, START);
      } else if (g.ballOn <= 0) {
        kind = 'safety';
        text = score(g, def, 2, `SAFETY! ${text}`);
        g.offense = off; changePossession(g, START); // offense kicks, defense gets ball
      } else {
        g.toGo -= yards;
        if (g.toGo <= 0) { g.down = 1; g.toGo = Math.min(10, 100 - g.ballOn); if (kind === 'play') text += ' First down!'; }
        else if (g.down === 4) { text += ' Turnover on downs.'; kind = 'downs'; changePossession(g, 100 - g.ballOn); }
        else g.down++;
      }
    }
  }

  const entry = {
    n: g.playNo, quarter: g.ot ? 'OT' : g.quarter, offense: off, offCall, defCall,
    yards, kind, text, before, score: { ...g.score },
  };
  g.log.push(entry);
  if (g.log.length > 80) g.log.shift();

  // clock
  const scored = ['td', 'fg', 'safety'].includes(kind) && entry.text.indexOf('NO GOOD') < 0;
  if (g.ot) {
    if (scored) { g.over = true; }
    else if (--g.playsLeft <= 0) g.over = true;
  } else if (--g.playsLeft <= 0) {
    if (g.quarter === 2) {
      g.quarter = 3; g.playsLeft = PLAYS_PER_QUARTER;
      g.offense = other(g.firstOffense); g.ballOn = START; g.down = 1; g.toGo = 10;
      entry.text += ' — HALFTIME.';
    } else if (g.quarter === 4) {
      if (g.score.A === g.score.B) {
        g.ot = true; g.playsLeft = PLAYS_PER_QUARTER * 2;
        g.offense = rng() < 0.5 ? 'A' : 'B'; g.ballOn = START; g.down = 1; g.toGo = 10;
        entry.text += ' — Tied! OVERTIME: next score wins.';
      } else g.over = true;
    } else { g.quarter++; g.playsLeft = PLAYS_PER_QUARTER; }
  }
  if (g.over) g.winner = g.score.A > g.score.B ? 'A' : g.score.B > g.score.A ? 'B' : 'TIE';
  entry.situation = situation(g);
  return entry;
}

function situation(g) {
  const ord = ['', '1st', '2nd', '3rd', '4th'][g.down];
  const goal = 100 - g.ballOn <= 10 ? 'Goal' : g.toGo;
  return `${ord} & ${goal} at ${yardText(g.ballOn)}`;
}

// Bot: tracks opponent tendencies and counters them, with noise.
function botPick(role, g, history = []) {
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  if (role === 'off') {
    if (g.down === 4) {
      const dist = 100 - g.ballOn + 17;
      if (g.toGo <= 1 && g.ballOn > 40) return 'SNEAK';
      if (dist <= 52) return 'FG';
      if (g.ballOn < 55 || g.toGo > 4) return 'PUNT';
    }
    const counts = {}; history.forEach(h => { counts[h] = (counts[h] || 0) + 1; });
    const fav = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    if (fav && Math.random() < 0.6) {
      const counter = { BLITZ: 'SCREEN', ZONE: 'RUN_IN', MAN: 'DEEP', RUN_STUFF: 'SHORT', PREVENT: 'RUN_OUT' }[fav];
      if (counter) return counter;
    }
    if (g.toGo <= 1) return rnd(['SNEAK', 'RUN_IN']);
    if (g.toGo >= 8) return rnd(['SHORT', 'DEEP', 'SCREEN', 'SHORT']);
    return rnd(['RUN_IN', 'RUN_OUT', 'SHORT', 'SHORT', 'DEEP', 'SCREEN']);
  }
  const counts = {}; history.forEach(h => { counts[h] = (counts[h] || 0) + 1; });
  const fav = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  if (fav && Math.random() < 0.55) {
    const counter = { RUN_IN: 'RUN_STUFF', RUN_OUT: 'RUN_STUFF', SNEAK: 'RUN_STUFF', SHORT: 'MAN', DEEP: 'PREVENT', SCREEN: 'ZONE' }[fav];
    if (counter) return counter;
  }
  if (g.toGo >= 10) return rnd(['ZONE', 'PREVENT', 'MAN', 'BLITZ']);
  if (g.toGo <= 2) return rnd(['RUN_STUFF', 'RUN_STUFF', 'BLITZ', 'MAN']);
  return rnd(Object.keys(DEF_PLAYS));
}

module.exports = { OFF_PLAYS, FOURTH_PLAYS, DEF_PLAYS, newGame, resolve, legalOffense, botPick, situation, other, yardText, fgChance };
