import test from "node:test";
import assert from "node:assert/strict";
import { allPlays, destinations, diceFor, flip, legalSteps, pips, playStep, result, startBoard } from "../js/rules.js";

// Builds a board from {point: count}; positive Ivory, negative Indigo. Unplaced checkers are borne off.
function make(points) {
  const b = new Array(28).fill(0);
  for (const [k, v] of Object.entries(points)) b[k] = v;
  let w = b[25], i = b[0];
  for (let p = 1; p <= 24; p++) b[p] > 0 ? (w += b[p]) : (i -= b[p]);
  b[26] = 15 - w; b[27] = 15 - i;
  return b;
}
const names = (steps) => steps.map((s) => `${s.from}/${s.to}:${s.die}`).sort();

test("start position", () => {
  const b = startBoard();
  assert.equal(pips(b, 0), 167);
  assert.equal(pips(b, 1), 167);
  assert.deepEqual(flip(b), b);
  assert.deepEqual(flip(flip(make({ 25: 1, 3: 2, 9: -4, 0: 2 }))), make({ 25: 1, 3: 2, 9: -4, 0: 2 }));
});


test("blocked points cannot be landed on, blots can be hit", () => {
  const b = make({ 10: 1, 1: 1, 7: -2, 8: -1 });
  assert.deepEqual(names(legalSteps(b, 0, [3, 2])).includes("10/7:3"), false);
  const hit = legalSteps(b, 0, [2, 2, 2, 2]).find((s) => s.from === 10);
  assert.equal(hit.hit, true);
  const after = playStep(b, 0, hit);
  assert.equal(after[8], 1);
  assert.equal(after[0], 1);
});

test("a checker on the bar must enter first", () => {
  const b = make({ 25: 1, 13: 3, 19: -2 });
  assert.deepEqual(names(legalSteps(b, 0, [6, 3])), ["25/22:3"]);
  const shut = make({ 25: 1, 13: 3, 19: -2, 20: -2, 21: -2, 22: -2, 23: -2, 24: -2 });
  assert.deepEqual(legalSteps(shut, 0, [6, 3]), []);
  assert.deepEqual(allPlays(shut, [6, 3]), []);
});

test("with two on the bar only bar moves are legal, and a single entry ends the turn", () => {
  const b = make({ 25: 2, 13: 3, 19: -2 });
  const steps = legalSteps(b, 0, [6, 3]);
  assert.deepEqual(names(steps), ["25/22:3"]);
  assert.deepEqual(legalSteps(playStep(b, 0, steps[0]), 0, [6]), []);
});

test("both dice must be used when possible", () => {
  // Playing 8/6 first leaves no 5; the 5 has to come first.
  const b = make({ 8: 1, 1: -2, 25: 0, 3: 0, 6: 0, 2: 0, 20: 1, 15: -2, 13: 0 });
  const all = legalSteps(b, 0, [5, 2]);
  for (const s of all) {
    const rest = s.die === 5 ? [2] : [5];
    assert.ok(legalSteps(playStep(b, 0, s), 0, rest).length > 0, JSON.stringify(s));
  }
});

test("a first move that would strand the other die is refused", () => {
  // 6 and 1: 10/9 leaves 9/3 blocked... 10/4 then 4/3 blocked. 12/6 then 6/5 works.
  const b = make({ 12: 1, 10: 0, 11: -2, 5: 0 });
  // 12/11 is blocked, so the 6 must be first: 12/6 then 6/5.
  assert.deepEqual(names(legalSteps(b, 0, [6, 1])), ["12/6:6"]);
});

test("if only one die can be played it must be the larger", () => {
  // Either die plays alone from 12, but after either the other is blocked.
  const b = make({ 12: 1, 3: -2 });
  // 12-5=7, 12-4=8, 12-9=3 blocked.
  assert.deepEqual(names(legalSteps(b, 0, [5, 4])), ["12/7:5"]);
  assert.deepEqual(allPlays(b, [4, 5]).map((p) => p.steps[0].die), [5]);
});

test("the smaller die is allowed when the larger cannot be played at all", () => {
  const b = make({ 12: 1, 7: -2, 3: -2 });
  assert.deepEqual(names(legalSteps(b, 0, [5, 4])), ["12/8:4"]);
});

test("doubles are played four times", () => {
  assert.deepEqual(diceFor(3, 3), [3, 3, 3, 3]);
  assert.ok(allPlays(startBoard(), [3, 3]).every((p) => p.steps.length === 4));
  // 6-6 from the start: 24/18 is open, 13/7 open, the six-point stack cannot move.
  assert.ok(allPlays(startBoard(), [6, 6]).every((p) => p.steps.length === 4));
});

test("doubles play as many as they can", () => {
  const b = make({ 13: 1, 1: -2, 4: -2 });
  const plays = allPlays(b, [3, 3]);
  assert.deepEqual(plays.map((p) => p.steps.length), [2]); // 13/10/7, then 4 is blocked
});

test("bearing off", () => {
  assert.deepEqual(names(legalSteps(make({ 6: 1, 3: 2, 24: -2 }), 0, [3])), ["3/0:3", "6/3:3"]);
  // Not while a checker is outside home.
  assert.ok(!legalSteps(make({ 7: 1, 3: 2, 24: -2 }), 0, [3]).some((s) => s.to === 0));
  // A larger die takes the highest checker only when none is further back.
  assert.deepEqual(names(legalSteps(make({ 4: 1, 2: 1, 24: -2 }), 0, [6])), ["4/0:6"]);
  assert.deepEqual(names(legalSteps(make({ 5: 1, 2: 1, 24: -2 }), 0, [3])), ["5/2:3"]);
  // Nor with a checker on the bar.
  assert.ok(legalSteps(make({ 25: 1, 2: 1, 10: -2 }), 0, [3]).every((s) => s.from === 25));
});

test("bringing the last checker home lets the next die bear off", () => {
  const b = make({ 7: 1, 2: 1, 24: -2 });
  const first = legalSteps(b, 0, [6, 1]).find((s) => s.from === 7 && s.die === 1);
  assert.deepEqual(names(legalSteps(playStep(b, 0, first), 0, [6])), ["6/0:6"]);
});

test("Indigo mirrors Ivory", () => {
  const b = make({ 25: 1, 3: 2, 9: -4, 0: 1, 22: 2 });
  const indigo = legalSteps(b, 1, [2, 4]);
  assert.ok(indigo.length && indigo.every((s) => s.from === 0));
  assert.deepEqual(names(indigo), ["0/2:2", "0/4:4"]);
  const home = make({ 20: -1, 23: -1, 1: 1 });
  assert.ok(legalSteps(home, 1, [5, 2]).some((s) => s.to === 25 && s.from === 20));
});

test("gammon and backgammon scoring", () => {
  assert.equal(result(startBoard()), null);
  assert.deepEqual(result(make({ 10: -14 })), { winner: 0, points: 1, kind: "game" });
  assert.deepEqual(result(make({ 10: -15 })), { winner: 0, points: 2, kind: "gammon" });
  assert.deepEqual(result(make({ 10: -14, 5: -1 })), { winner: 0, points: 3, kind: "backgammon" });
  assert.deepEqual(result(make({ 10: -14, 0: 1 })), { winner: 0, points: 3, kind: "backgammon" });
  assert.deepEqual(result(make({ 10: 14, 20: 1 })), { winner: 1, points: 3, kind: "backgammon" });
  assert.deepEqual(result(make({ 10: 14, 25: 1 })), { winner: 1, points: 3, kind: "backgammon" });
  assert.deepEqual(result(make({ 10: 15 })), { winner: 1, points: 2, kind: "gammon" });
});

test("one checker can use several dice, stopping where each die lands", () => {
  const d = destinations(make({ 24: 1, 1: -2 }), 0, [3, 2], 24);
  assert.deepEqual([...d.keys()].sort((a, b) => a - b), [19, 21, 22]);
  const dbl = destinations(make({ 24: 1, 12: -2 }), 0, [4, 4, 4, 4], 24);
  assert.deepEqual([...dbl.keys()], [20, 16]);
  // Indigo entering from the bar and carrying on.
  const bar = destinations(make({ 0: 1, 13: 2 }), 1, [3, 2], 0);
  assert.deepEqual([...bar.keys()].sort((a, b) => a - b), [2, 3, 5]);
});

test("random games: step by step play and whole-turn play always agree, and no checker is lost", () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const d6 = () => 1 + Math.floor(rnd() * 6);
  let finished = 0;
  for (let g = 0; g < 25; g++) {
    let b = startBoard();
    for (let turn = 0; turn < 400; turn++) {
      const player = turn % 2;
      const a = d6(), c = d6();
      const view = player === 0 ? b : flip(b);
      const plays = allPlays(view, [a, c]);
      const ends = new Set();
      const walk = (board, dice) => {
        const steps = legalSteps(board, player, dice);
        if (!steps.length) { ends.add(board.join()); return; }
        for (const s of steps) { const r = dice.slice(); r.splice(r.indexOf(s.die), 1); walk(playStep(board, player, s), r); }
      };
      if (a !== c || turn % 7 === 0) {
        walk(b, diceFor(a, c));
        const want = new Set((plays.length ? plays : [{ board: view }]).map((p) => (player === 0 ? p.board : flip(p.board)).join()));
        assert.deepEqual([...ends].sort(), [...want].sort(), `${b} ${player} ${a}${c}`);
      }
      if (plays.length) { const p = plays[Math.floor(rnd() * plays.length)]; b = player === 0 ? p.board : flip(p.board); }
      let w = b[25] + b[26], i = b[0] + b[27];
      for (let k = 1; k <= 24; k++) b[k] > 0 ? (w += b[k]) : (i -= b[k]);
      assert.deepEqual([w, i], [15, 15]);
      if (result(b)) { finished++; break; }
    }
  }
  assert.ok(finished > 5, String(finished));
});
