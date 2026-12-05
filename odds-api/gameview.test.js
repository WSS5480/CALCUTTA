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

// ======== v304: the line parser (the REAL parseLine and ab() text, cut out of pics/index.html) ========
const fs = require('fs'), idx = fs.readFileSync(require('path').join(__dirname, '../pics/index.html'), 'utf8');
const pl = /function parseLine\(text, home, away\) \{[\s\S]*?\n\}\n/.exec(idx); assert(pl, 'parseLine found in index.html'); n++;
const abL = /const ab = \(x\) => \(CFB \? x : FIX\[x\] \|\| x\);/.exec(idx); assert(abL, 'ab() found in index.html'); n++;
const mkParse = (cfb) => new Function('CFB', 'FIX', abL[0] + pl[0] + '; return parseLine;')(cfb, { WSH: 'WAS', JAC: 'JAX', LA: 'LAR' });
const PC = mkParse(true), PN = mkParse(false);
// college: 4-letter and other abbreviations ESPN uses (home-favoured = positive)
eq(PC('UTAH -1.5', 'UTAH', 'TTU'), 1.5, 'UTAH home favourite');
eq(PC('UTAH -1.5', 'TTU', 'UTAH'), -1.5, 'UTAH away favourite');
eq(PC('MICH -3.5', 'MICH', 'OSU'), 3.5, 'MICH');
eq(PC('BAMA -7', 'AUB', 'BAMA'), -7, 'BAMA away');
eq(PC('MISS -2.5', 'MISS', 'LSU'), 2.5, 'MISS');
eq(PC('UCLA -3', 'UCLA', 'USC'), 3, 'UCLA');
eq(PC('UTSA -1', 'RICE', 'UTSA'), -1, 'UTSA');
eq(PC('TA&M -3.5', 'TA&M', 'LSU'), 3.5, 'TA&M (ampersand)');
eq(PC('M-OH -2', 'BALL', 'M-OH'), -2, 'M-OH (hyphen)');
eq(PC('St.J -2', 'St.J', 'XAV'), 2, 'dot');
eq(PC("N'WN -2", "N'WN", 'XAV'), 2, 'apostrophe');
eq(PC('A10 -2', 'A10', 'XAV'), 2, 'digit');
eq(PC('utah -1.5', 'UTAH', 'TTU'), 1.5, 'lower-case details');
eq(PC('UTAH -1.5', 'utah', 'ttu'), 1.5, 'lower-case game abbreviations');
eq(PC('  UTAH -1.5 ', 'UTAH', 'TTU'), 1.5, 'surrounding spaces');
eq(PC('UTAH 3', 'UTAH', 'TTU'), 3, 'no minus sign: same as today');
eq(PC('BAMA -7.0', 'BAMA', 'AUB'), 7, 'decimal zero');
eq(PC('OSU -3', 'OSU', 'MICH'), 3, 'three letters');
eq(PC('TCU -3', 'TCU', 'BAY'), 3, 'three letters');
eq(PC('ABCDEF -3', 'ABCDEF', 'X'), 3, 'six characters');
eq(PC('ABCDEFG -3', 'ABCDEFG', 'X'), null, 'seven characters: not read');
eq(PC('XYZW -3', 'UTAH', 'TTU'), null, 'abbreviation matches neither team: no line (no guess)');
eq(PC('UTA -3', 'UTAH', 'TTU'), null, 'a prefix of a team abbreviation is not a match');
eq(PC('EVEN', 'UTAH', 'TTU'), 0, 'EVEN');
eq(PC('PK', 'UTAH', 'TTU'), 0, 'PK');
eq(PC('pick', 'UTAH', 'TTU'), 0, 'pick');
eq(PC('', 'UTAH', 'TTU'), null, 'empty details');
eq(PC(undefined, 'UTAH', 'TTU'), null, 'missing details');
eq(PC(null, 'UTAH', 'TTU'), null, 'null details');
eq(PC('UTAH', 'UTAH', 'TTU'), null, 'no number');
eq(PC('UTAH -x', 'UTAH', 'TTU'), null, 'not a number');
eq(PC('UTAH -1.5 O/U 50', 'UTAH', 'TTU'), null, 'extra text: not read, as today');
// NFL: same answers as before (2-3 letters, ab() maps WSH/JAC/LA)
eq(PN('SEA -3', 'SEA', 'SF'), 3, 'NFL home');
eq(PN('SF -3', 'SEA', 'SF'), -3, 'NFL away (2 letters)');
eq(PN('KC -2.5', 'KC', 'DEN'), 2.5, 'KC');
eq(PN('WSH -3', 'WAS', 'DAL'), 3, 'NFL ESPN WSH = app WAS');
eq(PN('JAC -1', 'JAX', 'IND'), 1, 'NFL JAC = JAX');
eq(PN('LA -4', 'LAR', 'SF'), 4, 'NFL LA = LAR');
eq(PN('EVEN', 'SEA', 'SF'), 0, 'NFL EVEN');
eq(PN('PK', 'SEA', 'SF'), 0, 'NFL PK');
eq(PN('XYZ -3', 'SEA', 'SF'), null, 'NFL unknown team');
eq(PN(undefined, 'SEA', 'SF'), null, 'NFL missing');
// old regex vs new regex: every old-readable NFL string gives the same answer
const OLD = (text, home, away, ab) => { if (!text) return null; if (/^(EVEN|PK|PICK)/i.test(text)) return 0; const m = /^([A-Z]{2,3})\s+(-?\d+(?:\.\d+)?)$/.exec(text.trim()); if (!m) return null; const fav = ab(m[1]), v = Math.abs(+m[2]); return fav === home ? v : fav === away ? -v : null; };
const NFLT = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'JAX', 'KC', 'LAC', 'LAR', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WAS'];
const FIXM = { WSH: 'WAS', JAC: 'JAX', LA: 'LAR' }; let cmp = 0;
NFLT.forEach((h, i) => { const a = NFLT[(i + 7) % 32]; [h, a, 'WSH', 'JAC', 'LA', 'ZZZ'].forEach((f) => ['-3', '-3.5', '-10', '0', '-1.5'].forEach((num) => { const t = f + ' ' + num; assert.strictEqual(PN(t, h, a), OLD(t, h, a, (x) => FIXM[x] || x), t); cmp++; })); });
n += cmp;
// ======== v304: drive view, timeouts, spot (ESPN field names exactly as seen live Dec 4) ========
const TT = { home: 'UTAH', away: 'TTU', ids: { 2641: 'TTU', 254: 'UTAH' } };
const dr = (id, team, result, plays) => ({ id, team: { abbreviation: team }, displayResult: result, isScore: false, offensivePlays: plays ? plays.length : 0, yards: 0, plays: plays || [] });
const ply = (id, text, tid, down, dist, yte) => ({ id, text, type: { text: 'Rush' }, period: { number: 2 }, clock: { displayValue: '8:00' }, start: { down, distance: dist, yardLine: 99, yardsToEndzone: yte, team: { id: tid } } });
const D1 = V.drives({ drives: { previous: [dr('1', 'TTU', 'Touchdown'), dr('2', 'UTAH', 'Punt', [ply('p1', 'Run', '254', 1, 10, 75)])], current: dr('2', 'UTAH', 'Punt', [ply('p1', 'Run', '254', 1, 10, 75)]) } }, TT);
eq(D1.length, 2, 'the repeated current drive is kept once');
const cur1 = D1.find((d) => d.cur);
eq(cur1.result, 'Punt', 'current drive carries its result');
let v = V.driveView(cur1, 'TTU');
eq([v.active, v.last === cur1, v.fresh], [null, true, true], 'after a punt: TTU has the ball, UTAH drive is finished -> new drive for TTU');
v = V.driveView(Object.assign({}, cur1, { result: '' }), 'TTU');
eq([v.active, v.last !== null, v.fresh], [null, true, true], 'different team has the ball even with no result yet: still the last drive');
v = V.driveView(cur1, 'UTAH');
eq([v.active, v.last === cur1, v.fresh], [null, true, true], 'drive has a result (touchdown, kickoff pending): finished, even if the same team still shows the ball');
v = V.driveView(Object.assign({}, cur1, { result: '' }), 'UTAH');
eq([v.active === null, v.fresh], [false, false], 'mid-drive: same team, no result -> the drive is current');
v = V.driveView(Object.assign({}, cur1, { result: '' }), '');
eq(v.active !== null, true, 'ball unknown and no result: keep showing the drive (as before)');
v = V.driveView(cur1, '');
eq([v.active, v.last === cur1, v.fresh], [null, true, false], 'finished drive, ball unknown: listed as last, no new-drive card');
v = V.driveView(null, 'TTU');
eq([v.active, v.last, v.fresh], [null, null, false], 'no drives at all: nothing invented');
eq(V.driveView(Object.assign({}, cur1, { result: '', team: 'utah' }), 'UTAH').active !== null, true, 'team match ignores case');
// timeouts: 3 - timeoutsUsed when the scoreboard gives no number; never an unsupported number
eq(V.timeoutsLeft(undefined, 1), 2, 'used 1 -> 2 left');
eq(V.timeoutsLeft(null, 0), 3, 'used 0 -> 3 left');
eq(V.timeoutsLeft(undefined, 3), 0, 'used 3 -> 0 left');
eq(V.timeoutsLeft(undefined, 5), 0, 'used 5 -> clamped 0');
eq(V.timeoutsLeft(undefined, '2'), 1, 'used "2" -> 1');
eq(V.timeoutsLeft(undefined, undefined), null, 'nothing known -> null (no bars)');
eq(V.timeoutsLeft(null, null), null, 'null/null -> null');
eq(V.timeoutsLeft(undefined, 'x'), null, 'junk -> null');
eq(V.timeoutsLeft(2, 0), 2, 'a scoreboard "left" number wins over used');
eq(V.timeoutsLeft(0, 0), 0, 'scoreboard 0 left stays 0');
// spot and first-down line from a play start with exactly yardsToEndzone + team (no possessionText)
const pA = V.playOf(ply('x', 'Rush', '2641', 1, 10, 72), TT);
eq(pA.yl, 72, 'TTU (away) offense 72 to go: at its own 28 = 72 from the home (UTAH) goal');
eq(pA.dd, '1st & 10 at TTU 28', 'the TTU 28 as seen live');
eq(V.firstDownYL(pA.yl, 10, false), 62, 'first-down line toward the home goal (away offense)');
const pB = V.playOf(ply('y', 'Rush', '254', 2, 7, 60), TT);
eq(pB.yl, 40, 'UTAH (home) offense 60 to go: at its own 40');
eq(pB.dd, '2nd & 7 at UTAH 40', 'home offense text');
eq(V.firstDownYL(pB.yl, 7, true), 47, 'first-down line for the home offense');
eq(V.playOf({ id: 'z', text: 'Rush', start: { down: 1, distance: 10, yardsToEndzone: 63 } }, TT).yl, null, 'no team and no possessionText: spot not guessed');
console.log('gameview.test.js (v304 part): ok');
console.log('gameview.test.js: ' + n + ' checks passed');
