// Backgammon rules. A board is a plain array of 28 numbers:
//   1..24  points (positive = Ivory checkers, negative = Indigo checkers)
//   25     Ivory checkers on the bar      0   Indigo checkers on the bar
//   26     Ivory checkers borne off       27  Indigo checkers borne off
// Ivory (player 0) travels 24 -> 1 and bears off to 0. Indigo (player 1) travels 1 -> 24 and
// bears off to 25. All move generation is written from Ivory's side; Indigo's turns are worked
// out on a flipped board and translated back.

export function startBoard() {
  const b = new Array(28).fill(0);
  b[24] = 2; b[13] = 5; b[8] = 3; b[6] = 5;
  b[1] = -2; b[12] = -5; b[17] = -3; b[19] = -5;
  return b;
}

export function flip(b) {
  const r = new Array(28);
  for (let i = 1; i <= 24; i++) r[i] = -b[25 - i] || 0;
  r[0] = b[25]; r[25] = b[0]; r[26] = b[27]; r[27] = b[26];
  return r;
}

// ---- Ivory's side only ----

// Every way to play one die: {from, to, die, hit}. `to` 0 means borne off, `from` 25 means the bar.
export function dieSteps(b, die) {
  const out = [];
  if (b[25] > 0) {
    const to = 25 - die;
    if (b[to] >= -1) out.push({ from: 25, to, die, hit: b[to] === -1 });
    return out;
  }
  let highest = 24;
  while (highest > 0 && b[highest] <= 0) highest--;
  for (let from = highest; from >= 1; from--) {
    if (b[from] <= 0) continue;
    const to = from - die;
    if (to > 0) {
      if (b[to] >= -1) out.push({ from, to, die, hit: b[to] === -1 });
    } else if (highest <= 6 && (to === 0 || from === highest)) {
      out.push({ from, to: 0, die, hit: false });
    }
  }
  return out;
}

export function applyStep(b, step) {
  const r = b.slice();
  r[step.from]--;
  if (step.to === 0) r[26]++;
  else if (r[step.to] === -1) { r[step.to] = 1; r[0]++; }
  else r[step.to]++;
  return r;
}

const without = (dice, die) => { const r = dice.slice(); r.splice(r.indexOf(die), 1); return r; };
const distinct = (dice) => [...new Set(dice)];

// The most dice that can be played, stopping early once every die can be.
function mostDice(b, dice) {
  let best = 0;
  for (const die of distinct(dice)) {
    const rest = without(dice, die);
    for (const step of dieSteps(b, die)) {
      const n = 1 + (rest.length ? mostDice(applyStep(b, step), rest) : 0);
      if (n > best) best = n;
      if (best === dice.length) return best;
    }
  }
  return best;
}

// The steps allowed next, given the dice still to play. You must use as many dice as you can,
// and if only one of two different dice can be played it has to be the larger when possible.
function legalStepsIvory(b, dice) {
  const most = mostDice(b, dice);
  if (most === 0) return [];
  let steps = [];
  for (const die of distinct(dice)) {
    const rest = without(dice, die);
    for (const step of dieSteps(b, die)) {
      if (most === 1 || 1 + mostDice(applyStep(b, step), rest) === most) steps.push(step);
    }
  }
  if (most === 1 && dice.length === 2 && dice[0] !== dice[1]) {
    const big = Math.max(...dice);
    if (steps.some((s) => s.die === big)) steps = steps.filter((s) => s.die === big);
  }
  return steps;
}

// Every distinct full turn from Ivory's side: [{board, steps}]. Empty when nothing can be played.
export function allPlays(b, dice) {
  if (dice[0] === dice[1]) {
    let level = [{ board: b, steps: [] }];
    for (let i = 0; i < 4; i++) {
      const next = new Map();
      for (const node of level) {
        for (const step of dieSteps(node.board, dice[0])) {
          const board = applyStep(node.board, step);
          const key = board.join();
          if (!next.has(key)) next.set(key, { board, steps: [...node.steps, step] });
        }
      }
      if (next.size === 0) return i === 0 ? [] : level;
      level = [...next.values()];
    }
    return level;
  }
  const both = new Map();
  const single = { [dice[0]]: [], [dice[1]]: [] };
  for (const [first, second] of [[dice[0], dice[1]], [dice[1], dice[0]]]) {
    for (const step of dieSteps(b, first)) {
      const mid = applyStep(b, step);
      single[first].push({ board: mid, steps: [step] });
      for (const step2 of dieSteps(mid, second)) {
        const board = applyStep(mid, step2);
        const key = board.join();
        if (!both.has(key)) both.set(key, { board, steps: [step, step2] });
      }
    }
  }
  if (both.size) return [...both.values()];
  const big = single[Math.max(dice[0], dice[1])];
  return big.length ? big : single[Math.min(dice[0], dice[1])];
}

// ---- Either player ----

const mirror = (s) => ({ ...s, from: 25 - s.from, to: 25 - s.to });

export function legalSteps(board, player, dice) {
  if (dice.length === 0) return [];
  return player === 0 ? legalStepsIvory(board, dice) : legalStepsIvory(flip(board), dice).map(mirror);
}

export function playStep(board, player, step) {
  return player === 0 ? applyStep(board, step) : flip(applyStep(flip(board), mirror(step)));
}

export const diceFor = (d1, d2) => (d1 === d2 ? [d1, d1, d1, d1] : [d1, d2]);

export function pips(board, player) {
  const b = player === 0 ? board : flip(board);
  let n = b[25] * 25;
  for (let i = 1; i <= 24; i++) if (b[i] > 0) n += b[i] * i;
  return n;
}

// null while the game goes on, otherwise {winner, points, kind}: 1 single, 2 gammon, 3 backgammon.
export function result(board) {
  const winner = board[26] === 15 ? 0 : board[27] === 15 ? 1 : -1;
  if (winner < 0) return null;
  const b = winner === 0 ? board : flip(board);
  if (b[27] > 0) return { winner, points: 1, kind: "game" };
  let deep = b[0] > 0;
  for (let i = 1; i <= 6; i++) if (b[i] < 0) deep = true;
  return deep ? { winner, points: 3, kind: "backgammon" } : { winner, points: 2, kind: "gammon" };
}

// Where one checker can go this turn: Map of destination -> the steps that take it there
// (one die, or several dice in a row with the same checker).
export function destinations(board, player, dice, from) {
  const found = new Map();
  let level = [{ board, dice, at: from, steps: [] }];
  while (level.length) {
    const next = [];
    for (const node of level) {
      const steps = legalSteps(node.board, player, node.dice)
        .filter((s) => s.from === node.at)
        .sort((a, b) => a.die - b.die);
      for (const step of steps) {
        const path = [...node.steps, step];
        const seen = found.get(step.to);
        // Prefer fewer dice, then the route that hits.
        if (!seen || (seen.length === path.length && path.filter((s) => s.hit).length > seen.filter((s) => s.hit).length)) found.set(step.to, path);
        if (step.to >= 1 && step.to <= 24) {
          next.push({ board: playStep(node.board, player, step), dice: without(node.dice, step.die), at: step.to, steps: path });
        }
      }
    }
    level = next;
  }
  return found;
}
