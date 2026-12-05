// Run: node odds-api/gameview.test.js   (v303 game view: the pure helpers in pics/gameview.js; no network, no browser)
// Yard lines: yl = yards from the HOME goal line (0..100), as the Field view in pics/index.html (away end zone left, home right).
const assert = require('assert'), V = require('../pics/gameview.js');
let n = 0; const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
const T = { home: 'UTAH', away: 'BYU' }, FIX = (x) => ({ WSH: 'WAS', JAC: 'JAX', LA: 'LAR' }[x] || x);
// ---- field position ----
eq(V.spotYL({ possessionText: 'UTAH 37' }, null, T), 37, 'home 37 = 37 from the home goal');
eq(V.spotYL({ possessionText: 'BYU 37' }, null, T), 63, 'away 37 = 63 from the home goal');
eq(V.spotYL({ possessionText: '50' }, null, T), 50, 'midfield');
eq(V.spotYL({ possessionText: 'utah 4' }, null, T), 4, 'case does not matter');
eq(V.spotYL({ possessionText: 'WSH 20' }, null, { home: 'WAS', away: 'DAL' }, FIX), 20, 'ESPN WSH = app WAS');
eq(V.spotYL({ yardsToEndzone: 63 }, true, T), 37, 'home offense 63 to go: at its own 37');
eq(V.spotYL({ yardsToEndzone: 63 }, false, T), 63, 'away offense 63 to go: at its own 37 = 63 from the home goal');
eq(V.spotYL({ yardsToEndzone: 63 }, null, T), null, 'yards to go without the offense: unknown');
eq(V.spotYL({ yardLine: 22 }, null, T), 22, 'yardLine fallback (app convention)');
eq(V.spotYL({ possessionText: 'XYZ 30', yardsToEndzone: 70 }, true, T), 30, 'unknown team in the text: next source');
eq(V.spotYL({ yardLine: 120 }, null, T), null, 'out of range');
eq(V.spotYL(null, true, T), null, 'nothing');
eq(V.spotText(37, 'UTAH', 'BYU'), 'UTAH 37', 'spot text home side');
eq(V.spotText(63, 'UTAH', 'BYU'), 'BYU 37', 'spot text away side');
eq(V.spotText(50, 'UTAH', 'BYU'), '50', 'spot text midfield');
eq(V.spotText(null, 'UTAH', 'BYU'), '', 'no spot');
// ---- down and distance ----
eq(V.downText(1, 10, 37, false, 'UTAH', 'BYU'), '1st & 10 at UTAH 37', 'brief example');
eq(V.downText(3, 4, 4, false, 'UTAH', 'BYU'), '3rd & Goal at UTAH 4', 'goal to go (away offense near the home goal)');
eq(V.downText(2, 6, 94, true, 'UTAH', 'BYU'), '2nd & Goal at BYU 6', 'goal to go (home offense near the away goal)');
eq(V.downText(4, 1, 50, true, 'UTAH', 'BYU'), '4th & 1 at 50', 'midfield');
eq(V.downText(1, 10, null, true, 'UTAH', 'BYU'), '1st & 10', 'no spot');
eq(V.downText(0, 10, 30, true, 'UTAH', 'BYU'), '', 'down 0 (kickoff) = nothing');
eq(V.downText(null, 10, 30, true, 'UTAH', 'BYU'), '', 'no down');
eq(V.toGoal(37, true), 63, 'home offense at 37 has 63 to go');
eq(V.toGoal(37, false), 37, 'away offense at 37 has 37 to go');
// ---- lines on the drawing, both directions ----
eq(V.fieldX(0), 110, 'home goal line on the right');
eq(V.fieldX(100), 10, 'away goal line on the left');
eq(V.fieldX(50), 60, 'midfield in the middle');
eq(V.firstDownYL(37, 10, true), 47, 'home offense gains toward the away goal (yl up)');
eq(V.firstDownYL(63, 10, false), 53, 'away offense gains toward the home goal (yl down)');
eq(V.fieldX(V.firstDownYL(37, 10, true)) < V.fieldX(37), true, 'home offense: first down drawn LEFT of the ball');
eq(V.fieldX(V.firstDownYL(63, 10, false)) > V.fieldX(63), true, 'away offense: first down drawn RIGHT of the ball');
eq(V.firstDownYL(95, 5, true), null, 'goal to go: no first-down line');
eq(V.firstDownYL(37, 10, null), null, 'no offense: no line');
eq(V.dirOf(true), -1, 'home moves left'); eq(V.dirOf(false), 1, 'away moves right'); eq(V.dirOf(null), 0, 'unknown: no arrow');
// ---- timeouts ----
eq(V.timeouts(3), 3, '3'); eq(V.timeouts('2'), 2, 'string'); eq(V.timeouts(0), 0, '0'); eq(V.timeouts(5), 3, 'clamped'); eq(V.timeouts(-1), 0, 'clamped low'); eq(V.timeouts(null), null, 'unknown'); eq(V.timeouts(undefined), null, 'unknown (undefined)');
// ---- line score ----
const L = (a) => a.map((v) => ({ displayValue: String(v) }));
eq(V.lineScore(L([7, 3, 0, 7]), L([0, 14, 3, 7]), '17', '24'), { cols: ['1', '2', '3', '4'], a: [7, 3, 0, 7], h: [0, 14, 3, 7], at: 17, ht: 24, ot: 0 }, 'four quarters');
eq(V.lineScore(L([7, 3]), L([0, 14]), 10, 14), { cols: ['1', '2', '3', '4'], a: [7, 3, null, null], h: [0, 14, null, null], at: 10, ht: 14, ot: 0 }, 'live in the 2nd: later quarters blank, not 0');
eq(V.lineScore(L([7, 7, 7, 3, 3]), L([7, 7, 3, 7, 0]), 27, 24), { cols: ['1', '2', '3', '4', 'OT'], a: [7, 7, 7, 3, 3], h: [7, 7, 3, 7, 0], at: 27, ht: 24, ot: 1 }, 'one overtime');
eq(V.lineScore(L([7, 7, 7, 7, 7, 0, 2]), L([7, 7, 7, 7, 7, 0, 0]), 37, 35).a, [7, 7, 7, 7, 9], 'college triple OT added into one OT column');
eq(V.lineScore(L([7, 7, 7, 7, 7, 0, 2]), L([7, 7, 7, 7, 7, 0, 0]), 37, 35).ot, 3, 'three OT periods counted');
eq(V.lineScore([{ value: 3 }, { value: 7 }], [{ value: 0 }, { value: 0 }]).at, 10, 'value field + total worked out when not given');
eq(V.lineScore([], []), null, 'pre-game: no line score');
// ---- drives ----
const P = (id, q, clock, down, dist, ytez, txt, team, extra) => Object.assign({ id, text: txt, type: { text: 'Rush' }, period: { number: q }, clock: { displayValue: clock }, start: { down, distance: dist, yardsToEndzone: ytez, team: { id: team } } }, extra || {});
const sum = { drives: {
  previous: [
    { id: 'd1', team: { abbreviation: 'BYU', id: '252' }, displayResult: 'Touchdown', isScore: true, offensivePlays: 8, yards: 75, timeElapsed: { displayValue: '4:12' }, plays: [P('p1', 1, '15:00', 1, 10, 75, 'BYU run for 5', '252'), P('p2', 1, '11:00', 1, 10, 5, 'BYU pass TD', '252', { scoringPlay: true, awayScore: 7, homeScore: 0 })] },
    { id: 'd2', team: { abbreviation: 'UTAH', id: '254' }, displayResult: 'Punt', description: '3 plays, 4 yards, 1:30', plays: [P('p3', 1, '10:50', 1, 10, 80, 'UTAH run for 2', '254'), P('px', 1, '10:00', null, null, null, 'Timeout UTAH', '254', { type: { text: 'Timeout' } })] },
    { id: 'd3', team: { abbreviation: 'BYU', id: '252' }, displayResult: '', plays: [P('p4', 2, '9:00', 1, 10, 63, 'BYU run', '252')] },
  ],
  current: { id: 'd3', team: { abbreviation: 'BYU', id: '252' }, offensivePlays: 2, yards: 12, plays: [P('p4', 2, '9:00', 1, 10, 63, 'BYU run', '252'), P('p5', 2, '8:30', 2, 3, 56, 'BYU run for 7', '252')] },
} };
const TI = { home: 'UTAH', away: 'BYU', ids: { 254: 'UTAH', 252: 'BYU' } }, D = V.drives(sum, TI);
eq(D.map((d) => d.id), ['d1', 'd2', 'd3'], 'each drive once, game order (current repeated in previous = once)');
eq(D.map((d) => d.cur), [false, false, true], 'the repeated drive is marked current');
eq(D[2].plays.map((p) => p.id), ['p4', 'p5'], 'current drive keeps its longer play list');
eq(D[1].plays.map((p) => p.id), ['p3'], 'a timeout is not a play');
eq([D[1].n, D[1].yds, D[1].time], [3, 4, '1:30'], 'plays / yards / time read from the description when not given');
eq([D[0].n, D[0].yds, D[0].time, D[0].score, D[0].result], [8, 75, '4:12', true, 'Touchdown'], 'drive fields');
eq(D.filter((d) => d.score).map((d) => d.id), ['d1'], 'scoring drives');
eq(D[0].plays[1].score && D[0].plays[1].as === 7 && D[0].plays[1].hs === 0, true, 'scoring play with the score');
eq(D[2].plays[1].dd, '2nd & 3 at BYU 44', 'away offense (team id) 56 to go = its own 44');
eq(D[1].plays[0].dd, '1st & 10 at UTAH 20', 'home offense 80 to go = its own 20');
eq(D[0].plays[1].clock, 'Q1 11:00', 'clock text');
eq(V.driveLine(D[2]), '2 plays, 12 yds', 'situation row drive line');
eq(V.driveLine({ n: 1, yds: -1, time: '' }), '1 play, -1 yd', 'singular');
eq(V.drives({}, TI), [], 'no drives');
eq(V.clockOf({ period: { number: 5 }, clock: { displayValue: '10:00' } }), 'OT 10:00', 'first overtime');
eq(V.clockOf({ period: { number: 6 }, clock: { displayValue: '' } }), '2OT', 'second overtime');
// ---- status text ----
eq(V.clockText({ type: { state: 'in', shortDetail: '5:21 - 2nd' } }), '2nd 5:21', 'live clock reads quarter first, like the score card');
eq(V.clockText({ type: { state: 'in', shortDetail: 'Halftime' } }), 'Halftime', 'halftime');
eq(V.clockText({ type: { state: 'post', shortDetail: 'Final' } }), 'Final', 'final');
eq(V.clockText({ type: { state: 'post', shortDetail: 'Final/OT' } }), 'Final/OT', 'final in OT');
eq(V.clockText({ type: { state: 'post', shortDetail: 'Final/3OT' } }), 'Final/3OT', 'final in triple OT');
eq(V.clockText({ type: { state: 'in', shortDetail: '' }, period: 3, displayClock: '4:12' }), '3rd 4:12', 'built from period + clock');
// ---- stats and leaders ----
const box = { boxscore: { teams: [
  { team: { abbreviation: 'UTAH' }, homeAway: 'home', statistics: [{ name: 'firstDowns', label: '1st Downs', displayValue: '20' }, { name: 'totalYards', label: 'Total Yards', displayValue: '401' }] },
  { team: { abbreviation: 'BYU' }, homeAway: 'away', statistics: [{ name: 'firstDowns', label: '1st Downs', displayValue: '15' }, { name: 'totalYards', label: 'Total Yards', displayValue: '300' }, { name: 'onlyAway', label: 'X', displayValue: '1' }] },
] } };
eq(V.teamStats(box, TI), [{ name: 'firstDowns', label: '1st Downs', a: '15', h: '20' }, { name: 'totalYards', label: 'Total Yards', a: '300', h: '401' }], 'side by side, away / home, only stats both have');
eq(V.teamStats({}, TI), [], 'no box score');
const ld = { leaders: [
  { team: { abbreviation: 'BYU' }, leaders: [{ name: 'rushingYards', displayName: 'Rushing Yards', leaders: [{ displayValue: '12 CAR, 80 YDS', athlete: { shortName: 'L. Back' } }] }, { name: 'passingYards', displayName: 'Passing Yards', leaders: [{ displayValue: '20/30, 250 YDS', athlete: { shortName: 'J. Qb' } }] }] },
  { team: { abbreviation: 'UTAH' }, leaders: [{ name: 'passingYards', displayName: 'Passing Yards', leaders: [{ displayValue: '18/25, 220 YDS', athlete: { displayName: 'Sam Arm' } }] }] },
] };
const LD = V.leaders(ld, TI);
eq(LD.map((r) => r.label), ['Passing', 'Rushing'], 'passing, rushing (receiving absent) in that order');
eq(LD[0].a, { who: 'J. Qb', val: '20/30, 250 YDS' }, 'away passing leader');
eq(LD[0].h, { who: 'Sam Arm', val: '18/25, 220 YDS' }, 'home passing leader (display name)');
eq(LD[1].h, null, 'home has no rushing leader: left out, no placeholder');
eq(V.leaders({}, TI), [], 'no leaders');
console.log('gameview.test.js: ' + n + ' checks passed');
