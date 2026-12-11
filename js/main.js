import { destinations, diceFor, legalSteps, pips, playStep, result, startBoard } from "./rules.js";
import { LEVELS, acceptsDouble, chooseTurn, wantsToDouble } from "./bot.js";
import { BoardView } from "./board.js";
import { muted, play, setMuted } from "./sound.js";

const $ = (id) => document.getElementById(id);
const SAVE = "backgammon:save:v1", PREFS = "backgammon:prefs:v1", SCORES = "backgammon:scores:v1";
const COLORS = ["Ivory", "Indigo"];
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* not saved */ } };

const prefs = { level: "easy", cube: false, ...read(PREFS) };
if (prefs.level !== "two" && !LEVELS[prefs.level]) prefs.level = "easy";

// The game. `left` is the dice still to play; `undo` is the turn so far.
let g = null;
let selected = null; // where the chosen checker stands: 1..24, or 25 / 0 for the bar
let run = 0;         // bumped whenever the game is replaced, so old bot turns stop
let rolling = false;
let busy = false;    // a bot's turn, or checkers in motion

const view = new BoardView($("stage"), { down, drop, deselect });

// ---------- helpers ----------
const vsBot = () => g.level !== "two";
const botTurn = () => vsBot() && g.turn === 1;
const nameOf = (p) => (vsBot() ? (p === 0 ? "You" : `${LEVELS[g.level].label} bot`) : COLORS[p]);
const barOf = (p) => (p === 0 ? 25 : 0);
const offOf = (p) => (p === 0 ? 0 : 25);
const asSource = (from) => (from === 0 || from === 25 ? "bar" : from);
const asTarget = (to) => (to === 0 || to === 25 ? "off" : to);
const steps = () => (g.phase === "move" ? legalSteps(g.board, g.turn, g.left) : []);

function d6() {
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= 4294967292);
  return 1 + (a[0] % 6);
}
// Bot turns are saved at the roll and at the end, never halfway.
function save() {
  if (g && g.phase !== "over") write(SAVE, g);
  else try { localStorage.removeItem(SAVE); } catch { /* nothing saved */ }
}
function validSave(s) {
  if (!s || !Array.isArray(s.board) || s.board.length !== 28 || !["roll", "move"].includes(s.phase)) return false;
  if (!(s.level === "two" || LEVELS[s.level]) || !Array.isArray(s.left) || !Array.isArray(s.undo)) return false;
  if (!s.cube || !Array.isArray(s.score) || !Array.isArray(s.trail)) return false;
  if (s.phase === "move" && !Array.isArray(s.dice)) return false;
  let a = s.board[25] + s.board[26], b = s.board[0] + s.board[27];
  for (let i = 1; i <= 24; i++) s.board[i] > 0 ? (a += s.board[i]) : (b -= s.board[i]);
  return a === 15 && b === 15;
}
// The running score against each opponent, kept until the player resets it.
function scoreFor(level) {
  const s = read(SCORES)?.[level];
  return Array.isArray(s) && s.length === 2 && s.every((n) => Number.isFinite(n) && n >= 0) ? s : [0, 0];
}
const keepScore = (level, score) => write(SCORES, { ...read(SCORES), [level]: score });

// Waits, and keeps waiting while a dialog is open (that is the pause). False if the game was replaced.
async function wait(ms, id) {
  await new Promise((r) => setTimeout(r, ms));
  while (id === run && !$("overlay").hidden) await new Promise((r) => setTimeout(r, 120));
  return id === run;
}

// ---------- flow ----------
function newGame(level, cubeOn) {
  run++;
  busy = false;
  selected = null;
  let a, b;
  do { a = d6(); b = d6(); } while (a === b);
  g = {
    board: startBoard(), level, cubeOn, cube: { value: 1, owner: null }, score: scoreFor(level),
    turn: a > b ? 0 : 1, phase: "move", dice: [a, b], left: [a, b], undo: [], trail: [], opening: true
  };
  closeOverlay();
  view.sync(g.board, true);
  save();
  tumble();
  render();
  if (botTurn()) botPlay();
}
function resume(saved) {
  run++;
  busy = false;
  selected = null;
  g = saved;
  g.score = scoreFor(g.level);
  closeOverlay();
  view.sync(g.board, true);
  render();
  if (botTurn()) botPlay();
}
function tumble() {
  play("dice");
  rolling = true;
  setTimeout(() => { rolling = false; }, 460);
}
function roll() {
  const a = d6(), b = d6();
  Object.assign(g, { dice: [a, b], left: diceFor(a, b), phase: "move", undo: [], trail: [] });
  save();
  tumble();
  render();
}
function endTurn() {
  const r = result(g.board);
  if (r) return finish(r.winner, r.points * g.cube.value, r.kind);
  Object.assign(g, { turn: 1 - g.turn, phase: "roll", left: [], undo: [], opening: false });
  selected = null;
  save();
  render();
  if (botTurn()) botPlay();
}
function finish(winner, points, kind) {
  const id = ++run;
  busy = false;
  selected = null;
  g.phase = "over";
  g.score = g.score.map((s, i) => s + (i === winner ? points : 0));
  keepScore(g.level, g.score);
  save();
  render();
  play(vsBot() && winner === 1 ? "lose" : "win");
  setTimeout(() => id === run && showOver(winner, points, kind), 900);
}
// Plays steps one after another. Returns false if the game was replaced meanwhile.
async function playSteps(list, id, human) {
  busy = true;
  selected = null;
  for (const s of list) {
    if (human) g.undo.push({ board: g.board, left: g.left, trail: g.trail });
    g.trail = [...g.trail, [asSource(s.from), asTarget(s.to), g.turn]];
    g.board = playStep(g.board, g.turn, s);
    g.left = g.left.slice();
    g.left.splice(g.left.indexOf(s.die), 1);
    view.sync(g.board);
    play(s.hit ? "hit" : asTarget(s.to) === "off" ? "off" : "move");
    render();
    if (!(await wait(human ? 220 : 480, id))) return false;
  }
  busy = false;
  return true;
}
async function botPlay() {
  const id = run;
  busy = true;
  render();
  if (g.phase === "roll") {
    if (!(await wait(600, id))) return;
    if (mayDouble(1) && wantsToDouble(g.board, 1, g.level)) return offerDouble(1);
    roll();
  }
  await botMove(id);
}
async function botMove(id) {
  busy = true;
  if (!(await wait(g.opening ? 1600 : 850, id))) return;
  const list = chooseTurn(g.board, 1, g.dice, g.level);
  if (!list.length) {
    say("The bot can't move.");
    if (!(await wait(1100, id))) return;
  } else if (!(await playSteps(list, id, false))) return;
  busy = false;
  endTurn();
}
async function humanMove(list) {
  if (!(await playSteps(list, run, true))) return;
  save();
  if (result(g.board)) return endTurn();
  render();
}

// ---------- doubling cube ----------
const mayDouble = (p) => g.cubeOn && g.phase === "roll" && g.turn === p && g.cube.value < 64 && (g.cube.owner === null || g.cube.owner === p);

function offerDouble(p) {
  const other = 1 - p, now = g.cube.value;
  const settle = (takes) => {
    closeOverlay();
    if (!takes) return finish(p, now, "drop");
    g.cube = { value: now * 2, owner: other };
    roll();
    say(`${nameOf(other)} ${nameOf(other) === "You" ? "take" : "takes"} the double. This game is worth ${g.cube.value}.`);
    if (botTurn()) botMove(run);
  };
  if (vsBot() && p === 0) return settle(acceptsDouble(g.board, 0, g.level));
  overlay(`<h2>${vsBot() ? "The bot doubles" : `${COLORS[p]} doubles`}</h2>
    <p>${vsBot() ? "" : `${COLORS[other]}: `}Take it and play on for ${now * 2}, or drop and lose ${now} now.</p>
    <div class="row"><button class="btn quiet" data-a="drop">Drop</button><button class="btn gold" data-a="take">Take</button></div>`,
  { drop: () => settle(false), take: () => settle(true) });
}

// ---------- input ----------
const myMove = () => g && g.phase === "move" && !busy && !botTurn();

function down(zone) {
  if (!myMove()) return null;
  if (selected !== null && go(zone)) return null;
  const from = zone.loc === "bar" ? barOf(g.turn) : zone.loc;
  if (from === undefined) return null;
  if (!steps().some((s) => s.from === from)) {
    const told = explain(from);
    selected = null;
    render(told);
    return null;
  }
  const again = selected === from;
  selected = from;
  render();
  return { player: g.turn, again };
}
// Tries to move the chosen checker to a zone.
function go(zone) {
  const to = zone.off === undefined ? zone.loc : zone.off === g.turn ? offOf(g.turn) : undefined;
  if (to === undefined || to === "bar") return false;
  const path = destinations(g.board, g.turn, g.left, selected).get(to);
  if (!path) return false;
  humanMove(path);
  return true;
}
function drop(zone) {
  return selected !== null && myMove() && go(zone);
}
function deselect() {
  selected = null;
  render();
}
// Says why a checker can't move. True if there was something to say.
function explain(from) {
  const bar = barOf(g.turn);
  const own = from === bar ? g.board[bar] > 0 : g.turn === 0 ? g.board[from] > 0 : g.board[from] < 0;
  if (!own || !steps().length) return false;
  say(g.board[bar] > 0 ? "Your checker on the bar has to come in first." : "That checker can't move with these dice.");
  return true;
}
$("mainBtn").onclick = () => {
  if (!g || busy || botTurn()) return;
  if (g.phase === "roll") roll();
  else if (g.phase === "move" && !steps().length) endTurn();
};
$("leftBtn").onclick = () => {
  if (!g || busy || botTurn()) return;
  if (mayDouble(g.turn)) return offerDouble(g.turn);
  if (g.phase !== "move" || !g.undo.length) return;
  Object.assign(g, g.undo.pop());
  selected = null;
  view.sync(g.board);
  save();
  render();
};
addEventListener("keydown", (e) => {
  if (!$("overlay").hidden) {
    if (e.key === "Escape") document.querySelector("#overlay [data-a=close]")?.click();
    return;
  }
  const press = e.key === " " || e.key === "Enter";
  if (press && e.target.closest?.("button")) return;
  if (press) { e.preventDefault(); $("mainBtn").click(); }
  else if ((e.key === "u" || e.key === "z") && g?.phase === "move") $("leftBtn").click();
  else if (e.key === "Escape" || e.key === "p") showMenu();
});

// ---------- drawing ----------
const say = (t) => { $("status").textContent = t; };
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function drawDice() {
  const box = $("dice");
  if (g.phase !== "move") return box.replaceChildren();
  const all = diceFor(...g.dice), left = g.left.slice();
  box.className = all.length === 4 ? "four" : "";
  box.replaceChildren(...all.map((n) => {
    const at = left.indexOf(n);
    if (at >= 0) left.splice(at, 1);
    const d = document.createElement("div");
    d.className = `die p${g.turn}${at < 0 ? " used" : ""}${rolling ? " rolling" : ""}`;
    d.setAttribute("role", "img");
    d.setAttribute("aria-label", `Die ${n}${at < 0 ? ", used" : ""}`);
    for (let i = 0; i < 9; i++) d.append(document.createElement(PIPS[n].includes(i) ? "i" : "span"));
    return d;
  }));
}
function drawSide(p) {
  const node = $(`side${p}`);
  const n = pips(g.board, p);
  node.className = `side ${p ? "indigo" : "ivory"}${g.turn === p && g.phase !== "over" ? " on" : ""}`;
  node.innerHTML = `<i></i><div><b>${nameOf(p)}</b><span>${n} to go</span></div>`;
  node.title = `${n} pips to bring every checker off`;
}
function statusText(list) {
  const bot = vsBot(), who = COLORS[g.turn];
  if (g.phase === "over") return "";
  if (botTurn()) return g.opening ? "The bot won the first roll, so it starts." : g.phase === "roll" ? "The bot is rolling..." : "The bot is moving...";
  if (g.phase === "roll") return `${bot ? "Your turn." : `${who}'s turn.`} ${mayDouble(g.turn) ? "Roll, or double the stakes." : "Roll the dice."}`;
  if (!list.length) return g.undo.length ? (g.left.length ? "No more legal moves. Tap Done." : "Tap Done to end your turn.") : "No legal move. Tap Pass.";
  if (selected !== null && !(g.board[barOf(g.turn)] > 0)) return "Now tap a lit spot.";
  if (g.board[barOf(g.turn)] > 0) return "Bring your checker in from the bar: tap a lit spot.";
  if (g.opening && !g.undo.length) return `${bot ? "You" : who} won the first roll. Tap a glowing checker.`;
  if (list.some((s) => asTarget(s.to) === "off")) return "Take checkers off: tap one, then your tray.";
  return `${bot ? "Tap" : `${who}: tap`} a glowing checker to move it.`;
}
function render(keepStatus = false) {
  if (!g) return;
  const list = steps(), mine = myMove();
  if (selected !== null && !list.some((s) => s.from === selected)) selected = null;
  if (mine && selected === null && list.length && g.board[barOf(g.turn)] > 0) selected = barOf(g.turn);
  drawSide(0);
  drawSide(1);
  drawDice();
  const owner = g.cube.owner === null ? "" : vsBot() ? (g.cube.owner === 0 ? " you" : " bot") : ` ${COLORS[g.cube.owner]}`;
  $("score").innerHTML = (g.score[0] + g.score[1] ? `${g.score[1]}–${g.score[0]}` : "") +
    (g.cubeOn ? `<small title="Doubling cube: what this game is worth, and who may double next">×${g.cube.value}${owner}</small>` : "");
  view.mark({
    player: g.turn,
    sources: mine ? [...new Set(list.map((s) => asSource(s.from)))] : [],
    selected: selected === null ? null : asSource(selected),
    targets: mine && selected !== null ? [...destinations(g.board, g.turn, g.left, selected).keys()].map(asTarget) : [],
    trail: g.phase === "roll" || botTurn() ? g.trail : []
  });
  const human = !busy && !botTurn() && g.phase !== "over";
  const main = $("mainBtn"), left = $("leftBtn");
  main.textContent = g.phase === "roll" ? "Roll" : human && !list.length && !g.undo.length ? "Pass" : "Done";
  main.disabled = !human || (g.phase === "move" && list.length > 0);
  const dbl = human && mayDouble(g.turn);
  left.textContent = dbl ? "Double" : "Undo";
  left.disabled = !dbl && !(human && g.phase === "move" && g.undo.length);
  if (keepStatus !== true) say(statusText(list));
}
function drawMute() {
  const b = $("muteBtn");
  b.innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6l-5 4z"/><path d="${muted ? "M17 9l5 6M22 9l-5 6" : "M17 9a4 4 0 010 6M19.5 6.5a8 8 0 010 11"}"/></svg>`;
  b.setAttribute("aria-label", muted ? "Turn sound on" : "Turn sound off");
}
$("muteBtn").onclick = () => { setMuted(!muted); drawMute(); };
$("menuBtn").onclick = showMenu;

// ---------- dialogs ----------
let actions = {};
function overlay(html, acts, cls = "") {
  const o = $("overlay");
  actions = acts;
  o.className = cls;
  o.innerHTML = `<div class="card" role="dialog" aria-modal="true">${html}</div>`;
  o.hidden = false;
  o.scrollTop = 0;
  $("game").inert = true;
  if (cls !== "home") o.querySelector(".gold")?.focus({ preventScroll: true });
}
function closeOverlay() {
  $("overlay").hidden = true;
  $("overlay").innerHTML = "";
  $("game").inert = false;
}
$("overlay").addEventListener("click", (e) => {
  const b = e.target.closest("[data-a]");
  if (b) actions[b.dataset.a]?.(b);
  else if (e.target === $("overlay")) actions.close?.();
});
$("overlay").addEventListener("change", (e) => {
  if (e.target.id === "cubeBox") { prefs.cube = e.target.checked; write(PREFS, prefs); }
});

function showHelp(back) {
  overlay(`<h2>How to play</h2><ul>
    <li><b>Race home.</b> Ivory moves from point 24 down to point 1; Indigo goes the other way. Bring all 15 checkers into your last six points, then take them off into your tray. First to clear all 15 wins.</li>
    <li><b>Two dice, two moves.</b> Use each die on any checker, or both on one. Doubles give four moves. You must use both dice if you can.</li>
    <li><b>Blocks and hits.</b> You can't land on two or more enemy checkers. Land on a lone one and it goes to the bar in the middle. Its owner must bring it back in before moving anything else.</li>
    <li><b>Bigger wins.</b> Win before your rival takes any checker off and it's a gammon, worth 2. If they also still have one in your home or on the bar, it's a backgammon, worth 3.</li>
    <li><b>Doubling cube</b>, if it's on. Before rolling you may offer to double the stakes. Your rival takes it, and gets the next chance to double, or drops and loses the current stake.</li>
    </ul><button class="btn gold" data-a="close">Got it</button>`, { close: back });
}

function showHome() {
  run++;
  busy = false;
  const saved = read(SAVE), can = validSave(saved);
  const modes = [...Object.entries(LEVELS).map(([k, v]) => [k, v.label]), ["two", "2 players"]];
  const tally = () => {
    const [a, b] = scoreFor(prefs.level), two = prefs.level === "two";
    return a + b ? `${two ? COLORS[0] : "You"} <b>${a}</b> – <b>${b}</b> ${two ? COLORS[1] : `${LEVELS[prefs.level].label} bot`} <button data-a="reset">Reset score</button>` : "";
  };
  const drawTally = () => { $("tally").innerHTML = tally(); };
  const draw = () => overlay(`
    <svg class="art" viewBox="0 0 120 70" aria-hidden="true"><path d="M4 70C8 40 16 28 22 4c6 24 14 36 18 66Z" fill="#c96f45"/><path d="M42 70c4-30 12-42 18-66 6 24 14 36 18 66Z" fill="#dcc08e"/><path d="M80 70c4-30 12-42 18-66 6 24 14 36 18 66Z" fill="#c96f45"/><circle cx="22" cy="56" r="13" fill="#ecdcbf" stroke="#8c6d42" stroke-width="2"/><circle cx="22" cy="32" r="13" fill="#ecdcbf" stroke="#8c6d42" stroke-width="2"/><circle cx="98" cy="56" r="13" fill="#3b3fa6" stroke="#8188d8" stroke-width="2"/></svg>
    <h1>Backgammon</h1>
    <p>Race your checkers home, and knock a few of theirs back.</p>
    ${can ? `<button class="btn gold" data-a="cont">Continue ${saved.level === "two" ? "two-player game" : `vs ${LEVELS[saved.level].label} bot`}</button>` : ""}
    <button class="btn ${can ? "quiet" : "gold"}" data-a="play">${can ? "New game" : "Play"}</button>
    <div class="seg" role="group" aria-label="Opponent">${modes.map(([k, t]) => `<button data-a="level" data-k="${k}" aria-pressed="${prefs.level === k}">${t}</button>`).join("")}</div>
    <p id="tally">${tally()}</p>
    <label class="sw"><span>Doubling cube<small>Raise the stakes mid-game</small></span><input type="checkbox" id="cubeBox" ${prefs.cube ? "checked" : ""}><i></i></label>
    <button class="btn quiet" data-a="help">How to play</button>`, {
    cont: () => resume(saved),
    play: () => newGame(prefs.level, prefs.cube),
    level: (b) => {
      prefs.level = b.dataset.k;
      write(PREFS, prefs);
      for (const x of document.querySelectorAll(".seg button")) x.setAttribute("aria-pressed", x === b);
      drawTally();
    },
    reset: () => { keepScore(prefs.level, [0, 0]); drawTally(); },
    help: () => showHelp(draw)
  }, "home");
  draw();
}
function showMenu() {
  if (!g || g.phase === "over" || !$("overlay").hidden) return;
  overlay(`<h2>Paused</h2>
    <button class="btn gold" data-a="close">Resume</button>
    <button class="btn quiet" data-a="help">How to play</button>
    <button class="btn quiet" data-a="restart">Restart this game</button>
    <button class="btn quiet" data-a="home">Main menu</button>
    <p>Your game is saved. On a keyboard, Space rolls and ends your turn, and U undoes.</p>`, {
    close: closeOverlay,
    help: () => showHelp(() => { closeOverlay(); showMenu(); }),
    restart: () => newGame(g.level, g.cubeOn),
    home: showHome
  });
}
function showOver(winner, points, kind) {
  const title = vsBot() ? (winner === 0 ? "You win!" : "The bot wins") : `${COLORS[winner]} wins!`;
  const how = {
    game: "All 15 checkers are off.",
    gammon: "A gammon: the loser took no checkers off.",
    backgammon: "A backgammon, the biggest win there is.",
    drop: "The double was turned down."
  }[kind];
  overlay(`<h2>${title}</h2><p>${how} Worth ${points} ${points === 1 ? "point" : "points"}.</p>
    <div class="big">${g.score[0]} – ${g.score[1]}</div><p>${nameOf(0)} – ${nameOf(1)}</p>
    <button class="btn gold" data-a="again">Play again</button>
    <button class="btn quiet" data-a="home">Main menu</button>`, {
    again: () => newGame(g.level, g.cubeOn),
    home: showHome
  });
}

view.sync(startBoard(), true);
drawMute();
showHome();
