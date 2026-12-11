// The computer player. It sees only the board and the dice already rolled, never future rolls.
import { allPlays, flip, result } from "./rules.js";
import { Net } from "./net.js";
import { HIDDEN, WEIGHTS } from "./weights.js";

const bytes = Uint8Array.from(atob(WEIGHTS), (c) => c.charCodeAt(0));
export const net = new Net(HIDDEN, new Int16Array(bytes.buffer));

// noise: how badly a level misjudges positions. deep: look ahead to the opponent's reply.
export const LEVELS = {
  easy: { label: "Easy", noise: 0.75, deep: false },
  medium: { label: "Medium", noise: 0.24, deep: false },
  hard: { label: "Hard", noise: 0, deep: true }
};

const ROLLS = [];
for (let a = 1; a <= 6; a++) for (let c = a; c <= 6; c++) ROLLS.push({ dice: [a, c], weight: a === c ? 1 : 2 });

// Expected points for the side that just moved (seen as Ivory), with the other side to roll.
function after(board) {
  const r = result(board);
  return r ? r.points : -net.equity(flip(board));
}

// Expected points for the side about to roll, trying each of the 21 rolls.
function beforeRoll(board) {
  let sum = 0;
  for (const { dice, weight } of ROLLS) {
    const plays = allPlays(board, dice);
    let best = plays.length ? -Infinity : after(board);
    for (const p of plays) best = Math.max(best, after(p.board));
    sum += best * weight;
  }
  return sum / 36;
}

// Like after(), but allowing for the opponent's best answer to every roll.
function afterDeep(board) {
  const r = result(board);
  return r ? r.points : -beforeRoll(flip(board));
}

const bell = (random) => random() + random() + random() - 1.5;

// The whole turn, as steps in real board terms. Empty when there is no legal move.
export function chooseTurn(board, player, dice, level, random = Math.random) {
  const { noise, deep } = LEVELS[level];
  const plays = allPlays(player === 0 ? board : flip(board), dice);
  if (!plays.length) return [];
  let rated = plays.map((p) => ({ p, score: after(p.board) + (noise ? noise * bell(random) : 0) }));
  rated.sort((a, b) => b.score - a.score);
  if (deep && rated.length > 1) {
    const top = rated[0].score;
    rated = rated.slice(0, 6).filter((x) => x.score > top - 0.2);
    for (const x of rated) x.score = afterDeep(x.p.board);
    rated.sort((a, b) => b.score - a.score);
  }
  const { steps } = rated[0].p;
  return player === 0 ? steps : steps.map((s) => ({ ...s, from: 25 - s.from, to: 25 - s.to }));
}

// Cube judgement for the player about to roll. Easy and Medium misjudge it.
function outlook(board, player, level, random) {
  return beforeRoll(player === 0 ? board : flip(board)) + LEVELS[level].noise * 0.5 * bell(random);
}
export function wantsToDouble(board, player, level, random = Math.random) {
  const e = outlook(board, player, level, random);
  return e > 0.42 && e < 1.05;
}
// `doubler` is the one offering, and is about to roll.
export function acceptsDouble(board, doubler, level, random = Math.random) {
  return outlook(board, doubler, level, random) < 0.58;
}
