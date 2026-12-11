// Plays bot levels against each other: node test/arena.mjs hard easy 100
import { playStep, result, startBoard } from "../js/rules.js";
import { chooseTurn } from "../js/bot.js";
const [a, b, n] = [process.argv[2], process.argv[3], Number(process.argv[4] ?? 100)];
const d6 = () => 1 + Math.floor(Math.random() * 6);
let wins = 0, points = 0, gammons = 0, slowest = 0;
for (let i = 0; i < n; i++) {
  let board = startBoard(), player = i % 2, r = null;
  while (!r) {
    const t = performance.now();
    const steps = chooseTurn(board, player, [d6(), d6()], player === 0 ? a : b);
    slowest = Math.max(slowest, performance.now() - t);
    for (const s of steps) board = playStep(board, player, s);
    r = result(board);
    player = 1 - player;
  }
  if (r.winner === 0) wins++;
  points += r.winner === 0 ? r.points : -r.points;
  if (r.points > 1) gammons++;
}
console.log(`${a} vs ${b}: ${wins}/${n} won, ${points} points, ${gammons} gammons, slowest turn ${slowest.toFixed(0)} ms`);
