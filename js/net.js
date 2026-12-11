// A small neural network that judges a position for the player about to roll (who is always
// seen as Ivory). It learned by playing itself: see train/train.mjs.
export const INPUTS = 196;
export const OUTPUTS = 3; // chance to win, to win a gammon, to lose a gammon

export class Net {
  constructor(hidden, weights) {
    this.hidden = hidden;
    this.w1 = new Float32Array(INPUTS * hidden);
    this.b1 = new Float32Array(hidden);
    this.w2 = new Float32Array(hidden * OUTPUTS);
    this.b2 = new Float32Array(OUTPUTS);
    this.h = new Float32Array(hidden);
    this.idx = new Int32Array(INPUTS);
    this.val = new Float32Array(INPUTS);
    this.n = 0;
    this.out = new Float32Array(OUTPUTS);
    if (weights) {
      let k = 0;
      for (const part of this.parts()) for (let i = 0; i < part.length; i++) part[i] = weights[k++] / 1024;
    }
  }
  parts() { return [this.w1, this.b1, this.w2, this.b2]; }

  encode(b) {
    let n = 0;
    const { idx, val } = this;
    for (let i = 1; i <= 24; i++) {
      let c = b[i];
      if (c === 0) continue;
      let base = (i - 1) * 8;
      if (c < 0) { c = -c; base += 4; }
      idx[n] = base; val[n++] = 1;
      if (c > 1) { idx[n] = base + 1; val[n++] = 1; }
      if (c > 2) { idx[n] = base + 2; val[n++] = 1; }
      if (c > 3) { idx[n] = base + 3; val[n++] = (c - 3) / 2; }
    }
    if (b[25]) { idx[n] = 192; val[n++] = b[25] / 2; }
    if (b[0]) { idx[n] = 193; val[n++] = b[0] / 2; }
    if (b[26]) { idx[n] = 194; val[n++] = b[26] / 15; }
    if (b[27]) { idx[n] = 195; val[n++] = b[27] / 15; }
    this.n = n;
  }

  run(b) {
    this.encode(b);
    const { hidden, w1, b1, w2, b2, h, idx, val, n, out } = this;
    h.set(b1);
    for (let k = 0; k < n; k++) {
      const row = idx[k] * hidden, v = val[k];
      for (let j = 0; j < hidden; j++) h[j] += w1[row + j] * v;
    }
    for (let j = 0; j < hidden; j++) h[j] = 1 / (1 + Math.exp(-h[j]));
    for (let o = 0; o < OUTPUTS; o++) {
      let s = b2[o];
      for (let j = 0; j < hidden; j++) s += w2[o * hidden + j] * h[j];
      out[o] = 1 / (1 + Math.exp(-s));
    }
    return out;
  }

  // Expected points for the player about to roll.
  equity(b) {
    const o = this.run(b);
    return 2 * o[0] - 1 + o[1] - o[2];
  }
}
