// How a sensible beginner does against each bot: node test/beginner.mjs easy 200
// The beginner knows no strategy beyond the how-to-play page: hit when you can, don't leave
// lone checkers about, make safe pairs, keep the back checkers moving, and it misjudges a little.
import { allPlays, playStep, result, startBoard } from "../js/rules.js";
import { chooseTurn } from "../js/bot.js";
const d6 = () => 1 + Math.floor(Math.random() * 6);
export function beginner(b, dice, blunder = 0) {
  const plays = allPlays(b, dice);
  if (!plays.length) return b;
  if (Math.random() < blunder) return plays[Math.floor(Math.random() * plays.length)].board;
  let best = null, top = -Infinity;
  for (const { board } of plays) {
    let s = (board[0] - b[0]) * 3 + board[26] * 2;
    for (let i = 1; i <= 24; i++) {
      if (board[i] === 1) {
        let seen = board[0] > 0 ? 1 : 0; // is an enemy within six points behind?
        for (let k = Math.max(1, i - 6); k < i; k++) if (board[k] < 0) seen = 1;
        s -= seen * (i <= 12 ? 1.5 : 0.8);
      }
      if (board[i] > 1) s += 0.3;
      if (board[i] > 0 && i > 18) s -= 0.3 * board[i];
      if (board[i] > 4) s -= 0.2 * (board[i] - 4);
    }
    s += (Math.random() - 0.5) * 1.5;
    if (s > top) { top = s; best = board; }
  }
  return best;
}
const level = process.argv[2] ?? "easy", n = Number(process.argv[3] ?? 200);
for (const blunder of [0, 0.25, 1]) {
  let wins = 0, lostBig = 0;
  for (let g = 0; g < n; g++) {
    let b = startBoard(), p = g % 2, r;
    while (!(r = result(b))) {
      const dice = [d6(), d6()];
      if (p === 0) b = beginner(b, dice, blunder);
      else for (const s of chooseTurn(b, 1, dice, level)) b = playStep(b, 1, s);
      p = 1 - p;
    }
    if (r.winner === 0) wins++; else if (r.points > 1) lostBig++;
  }
  console.log(`${level}: beginner (random ${blunder * 100}% of turns) wins ${wins}/${n}, loses ${lostBig} by gammon or worse`);
}
