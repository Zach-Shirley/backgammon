// Draws the board as SVG and reports taps and drags. Upright screens get the board turned a
// quarter, so each point is a wide row that is easy to tap; home is then at the bottom.
const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent?.append(n);
  return n;
};
const W = 14.45, LEFT = 0.15, EDGE = 0.36; // LEFT: frame beside the outermost point
const pointX = (i) => (i <= 6 ? 13 - i : i <= 12 ? 12 - i : i <= 18 ? i - 13 : i - 12);

export class BoardView {
  // on.down(zone) -> {player, again} when a checker was picked up, on.drop(zone) -> moved?, on.deselect()
  constructor(host, on) {
    this.host = host;
    this.on = on;
    this.pieces = [];
    this.board = null;
    this.marks = {};
    this.svg = el("svg", { class: "board", role: "img", "aria-label": "Backgammon board" });
    host.append(this.svg);
    this.svg.addEventListener("pointerdown", (e) => this.pointerDown(e));
    this.svg.addEventListener("pointermove", (e) => this.pointerMove(e));
    this.svg.addEventListener("pointerup", (e) => this.pointerUp(e));
    this.svg.addEventListener("pointercancel", () => { this.drag = null; this.sync(this.board, true); });
    new ResizeObserver(() => this.layout()).observe(host);
  }

  layout() {
    const aw = this.host.clientWidth, ah = this.host.clientHeight;
    if (aw < 40 || ah < 40) return;
    this.tall = ah > aw;
    const long = Math.max(aw, ah), short = Math.min(aw, ah);
    const u = Math.min(long / W, short / 8.4);
    this.u = u;
    this.H = Math.min(short / u, 11.4);
    const w = this.tall ? this.H : W, h = this.tall ? W : this.H;
    this.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    this.svg.style.width = `${w * u}px`;
    this.svg.style.height = `${h * u}px`;
    this.draw();
  }

  // Board coordinates (lying flat, home at bottom right) to screen coordinates.
  at(x, y) { x += LEFT; return this.tall ? [this.H - y, x] : [x, y]; }
  rect(x, y, w, h) {
    x += LEFT;
    return this.tall ? { x: this.H - y - h, y: x, width: h, height: w } : { x, y, width: w, height: h };
  }

  draw() {
    const { svg, H } = this;
    svg.replaceChildren();
    const defs = el("defs", {}, svg);
    const grad = (id, stops) => {
      const g = el("radialGradient", { id, cx: 0.36, cy: 0.3, r: 0.85 }, defs);
      for (const [o, c] of stops) el("stop", { offset: o, "stop-color": c }, g);
    };
    grad("ivory", [[0, "#fffaf0"], [0.55, "#ecdcbf"], [1, "#b79a6c"]]);
    grad("indigo", [[0, "#7c86e8"], [0.5, "#3b3fa6"], [1, "#191a52"]]);
    el("rect", { ...this.rect(-LEFT, 0, W, H), rx: 0.28, class: "frame" }, svg);
    for (const x of [0, 7]) el("rect", { ...this.rect(x - 0.03, 0.12, 6.06, H - 0.24), rx: 0.12, class: "felt" }, svg);
    const trays = [this.rect(13.12, H / 2 + 0.16, 1.04, H / 2 - 0.3), this.rect(13.12, 0.14, 1.04, H / 2 - 0.3)];
    for (const t of trays) el("rect", { ...t, rx: 0.14, class: "tray" }, svg);

    const len = H / 2 - EDGE - 0.35;
    this.hot = {};
    for (let i = 1; i <= 24; i++) {
      const x = pointX(i), low = i <= 12, base = low ? H - EDGE : EDGE, dir = low ? -1 : 1;
      // A pointed arch rather than a plain triangle.
      const P = (px, d) => this.at(x + px, base + dir * d).map((n) => n.toFixed(3)).join(" ");
      el("path", {
        d: `M${P(0.06, 0)} C${P(0.1, len * 0.45)} ${P(0.4, len * 0.6)} ${P(0.5, len)} C${P(0.6, len * 0.6)} ${P(0.9, len * 0.45)} ${P(0.94, 0)} Z`,
        class: `point ${i % 2 ? "odd" : "even"}`
      }, svg);
      this.hot[i] = el("rect", { ...this.rect(x + 0.03, low ? H / 2 + 0.1 : 0.14, 0.94, H / 2 - 0.24), rx: 0.16, class: "hot" }, svg);
      const [nx, ny] = this.at(x + 0.5, low ? H - 0.23 : 0.23);
      el("text", { x: nx, y: ny, class: "num" }, svg).textContent = i;
    }
    this.trays = trays.map((t) => el("rect", { ...t, rx: 0.14, class: "hot" }, svg));
    this.counts = [0, 1].map((p) => {
      const [x, y] = this.at(13.64, p === 0 ? H / 2 + 0.56 : H / 2 - 0.56);
      return el("text", { x, y, class: "offcount" }, svg);
    });
    this.trail = el("g", { class: "trail" }, svg);
    this.layer = el("g", {}, svg);
    this.pieces = [];
    for (let k = 0; k < 30; k++) {
      const p = k < 15 ? 0 : 1;
      const g = el("g", { class: `checker p${p} still` }, this.layer);
      el("circle", { r: 0.43, class: "rim" }, g);
      el("circle", { r: 0.41, fill: `url(#${p ? "indigo" : "ivory"})` }, g);
      el("circle", { r: 0.27, class: "ring" }, g);
      if (p) el("path", { d: "M0 -.15L.15 0L0 .15L-.15 0Z", class: "gem" }, g);
      const t = el("text", { class: "count" }, g);
      this.pieces.push({ p, g, t, loc: null });
    }
    this.dots = el("g", { class: "dots" }, svg);
    if (this.board) {
      this.sync(this.board, true);
      this.mark(this.marks);
    }
  }

  // Where the k-th of n checkers stands.
  spot(p, loc, k, n) {
    const H = this.H;
    if (loc === "bar") return this.at(6.525, p === 0 ? H / 2 + 0.75 + k * 0.6 : H / 2 - 0.75 - k * 0.6);
    if (loc === "off") {
      const gap = (H / 2 - 2.1) / 14;
      return this.at(13.64, p === 0 ? H - 0.66 - k * gap : 0.66 + k * gap);
    }
    const low = loc <= 12, room = H / 2 - EDGE - 0.43 - 0.46;
    const gap = n > 1 ? Math.min(0.88, room / (n - 1)) : 0;
    const d = EDGE + 0.45 + k * gap;
    return this.at(pointX(loc) + 0.5, low ? H - d : d);
  }

  // Moves checkers so the picture matches `b`.
  sync(b, instant = false) {
    this.board = b;
    if (!this.layer || !b) return;
    for (const p of [0, 1]) {
      const want = [["off", b[26 + p]], ["bar", p === 0 ? b[25] : b[0]]];
      for (let i = 1; i <= 24; i++) want.push([i, Math.max(0, p === 0 ? b[i] : -b[i])]);
      const spare = this.pieces.filter((c) => c.p === p && c.loc === null);
      const need = [], stacks = new Map();
      for (const [loc, n] of want) {
        const here = this.pieces.filter((c) => c.p === p && c.loc === loc).sort((a, z) => a.k - z.k);
        while (here.length > n) spare.push(here.pop());
        stacks.set(loc, here);
        for (let k = here.length; k < n; k++) need.push(loc);
      }
      for (const loc of need) {
        const c = spare.pop();
        this.layer.append(c.g); // on top while it travels
        stacks.get(loc).push(c);
      }
      void this.svg.getBoundingClientRect();
      for (const [loc, list] of stacks) {
        list.forEach((c, k) => {
          const [x, y] = this.spot(p, loc, k, list.length);
          c.loc = loc; c.k = k; c.top = k === list.length - 1;
          c.g.classList.toggle("still", instant);
          c.g.style.transform = `translate(${x}px, ${y}px) scale(${loc === "off" ? 0.82 : 1})`;
          c.t.textContent = c.top && loc !== "off" && list.length > 5 ? list.length : "";
        });
      }
      this.counts[p].textContent = b[26 + p] || "";
    }
    if (instant) {
      void this.svg.getBoundingClientRect();
      for (const c of this.pieces) c.g.classList.remove("still");
    }
  }

  // sources, selected and targets are 1..24, "bar" or "off"; trail is [[from, to, player]].
  mark(marks) {
    this.marks = marks;
    if (!this.layer || !this.board) return;
    const { sources = [], selected = null, targets = [], player = 0, trail = [] } = marks;
    for (const c of this.pieces) {
      const mine = c.p === player && c.top;
      c.g.classList.toggle("can", mine && sources.includes(c.loc));
      c.g.classList.toggle("sel", mine && c.loc === selected);
    }
    for (let i = 1; i <= 24; i++) this.hot[i].classList.toggle("target", targets.includes(i));
    this.trays.forEach((t, p) => t.classList.toggle("target", p === player && targets.includes("off")));
    this.dots.replaceChildren();
    for (const t of targets) {
      if (t === "off") continue;
      const n = player === 0 ? this.board[t] : -this.board[t];
      const [x, y] = this.spot(player, t, Math.max(0, n), Math.max(1, n + 1));
      el("circle", { cx: x, cy: y, r: 0.17 }, this.dots);
    }
    this.trail.replaceChildren();
    for (const [from, to, p] of trail) {
      const a = this.spot(p, from, 0, 1), z = this.spot(p, to, 0, 1);
      el("line", { x1: a[0], y1: a[1], x2: z[0], y2: z[1] }, this.trail);
    }
  }

  zone(e) {
    const r = this.svg.getBoundingClientRect();
    const sx = (e.clientX - r.left) / this.u, sy = (e.clientY - r.top) / this.u;
    this.spotAt = [sx, sy];
    const x = Math.max(0, (this.tall ? sy : sx) - LEFT), y = this.tall ? this.H - sx : sy;
    const low = y > this.H / 2;
    if (x >= 13) return { off: low ? 0 : 1 };
    if (x >= 6 && x < 7) return { loc: "bar" };
    const col = Math.floor(x);
    const i = low ? (x >= 7 ? 13 - col : 12 - col) : x < 6 ? 13 + col : 12 + col;
    return i >= 1 && i <= 24 ? { loc: i } : {};
  }

  pointerDown(e) {
    if (e.button || this.drag) return;
    const zone = this.zone(e);
    const reply = this.on.down(zone);
    if (!reply) return;
    try { this.svg.setPointerCapture(e.pointerId); } catch { /* fine without */ }
    const piece = this.pieces.find((c) => c.p === reply.player && c.loc === zone.loc && c.top);
    this.drag = { id: e.pointerId, piece, start: this.spotAt, moved: false, again: reply.again };
  }
  pointerMove(e) {
    const d = this.drag;
    if (!d?.piece || d.id !== e.pointerId) return;
    this.zone(e);
    const [x, y] = this.spotAt;
    if (!d.moved && Math.hypot(x - d.start[0], y - d.start[1]) < 0.35) return;
    if (!d.moved) {
      d.moved = true;
      this.layer.append(d.piece.g);
      d.piece.g.classList.add("still");
    }
    d.piece.g.style.transform = `translate(${x}px, ${y}px) scale(1.12)`;
  }
  pointerUp(e) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null;
    if (d.moved) {
      d.piece.g.classList.remove("still");
      if (!this.on.drop(this.zone(e))) this.sync(this.board);
    } else if (d.again) this.on.deselect();
  }
}
