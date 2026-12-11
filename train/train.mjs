// Self-play training (TD learning). Usage: node train/train.mjs <minutes> [hidden]
import { writeFileSync } from "node:fs";
import { allPlays, flip, startBoard } from "../js/rules.js";
import { INPUTS, OUTPUTS, Net } from "../js/net.js";

const minutes = Number(process.argv[2] ?? 20), H = Number(process.argv[3] ?? 48);
const net = new Net(H);
for (const part of [net.w1, net.w2]) for (let i = 0; i < part.length; i++) part[i] = (Math.random() - 0.5) * 0.2;
const d6 = () => 1 + ((Math.random() * 6) | 0);

function learn(b, target, lr) {
  const out = net.run(b);
  const { w1, b1, w2, b2, h, idx, val, n } = net;
  const back = new Float32Array(H);
  for (let o = 0; o < OUTPUTS; o++) {
    const d = (target[o] - out[o]) * lr;
    for (let j = 0; j < H; j++) { back[j] += d * w2[o * H + j]; w2[o * H + j] += d * h[j]; }
    b2[o] += d;
  }
  for (let j = 0; j < H; j++) { back[j] *= h[j] * (1 - h[j]); b1[j] += back[j]; }
  for (let k = 0; k < n; k++) {
    const row = idx[k] * H, v = val[k];
    for (let j = 0; j < H; j++) w1[row + j] += back[j] * v;
  }
}

function save() {
  const ints = new Int16Array(INPUTS * H + H + H * OUTPUTS + OUTPUTS);
  let k = 0;
  for (const part of net.parts()) for (const w of part) ints[k++] = Math.max(-32767, Math.min(32767, Math.round(w * 1024)));
  const text = Buffer.from(ints.buffer).toString("base64");
  writeFileSync(new URL("../js/weights.js", import.meta.url), `// Made by train/train.mjs.\nexport const HIDDEN = ${H};\nexport const WEIGHTS = "${text}";\n`);
}

const begin = Date.now(), end = begin + minutes * 60000;
let games = 0, turns = 0, next = begin + 60000;
while (Date.now() < end) {
  const t = (Date.now() - begin) / (end - begin);
  const lr = 0.1 * (1 - t) + 0.008 * t;
  let s = startBoard();
  for (let turn = 0; turn < 600; turn++) {
    turns++;
    let a = d6(), c = d6();
    if (turn === 0) while (a === c) c = d6();
    const plays = allPlays(s, [a, c]);
    let best = null, bestScore = -Infinity, bestTarget = null;
    for (const { board } of plays.length ? plays : [{ board: s }]) {
      let score, target;
      if (board[26] === 15) {
        const g = board[27] === 0 ? 1 : 0;
        score = 1 + g; target = [1, g, 0];
      } else {
        const o = net.run(flip(board));
        score = 1 - 2 * o[0] + o[2] - o[1]; target = [1 - o[0], o[2], o[1]];
      }
      if (score > bestScore) { bestScore = score; best = board; bestTarget = target; }
    }
    learn(s, bestTarget, lr);
    if (best[26] === 15) break;
    s = flip(best);
  }
  games++;
  if (Date.now() > next) { next += 60000; save(); console.log(`${((Date.now() - begin) / 60000).toFixed(1)}m games ${games} avg turns ${(turns / games).toFixed(0)}`); }
}
save();
console.log("done", games);
