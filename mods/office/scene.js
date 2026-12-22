// The office room: a bare back wall, rows of two-desk tables, and open floor (kept
// empty for things bought in the shop later). Agents are people who move around it:
//
//   working → seated at their own desk, typing; grey code lines scroll up on the laptop
//   blocked → standing at their desk, waving under a "!"
//   idle / done → onto the open floor: they gather in circles and chat (bubbles take turns)
//
// Walking is native: each person gets a target, and `transition("left"/"top")` moves them there.
// The script only picks new targets (on the office's 1 s tick), so nothing redraws per frame.

import { div } from "gpui-kit";

// ---------- looks ----------

const SKIN = ["#f2c9a0", "#e0ac7e", "#c68b59", "#8d5b3c", "#f7d7b5"];
const HAIR = ["#2b1d14", "#5a3a22", "#a0643a", "#d9b25f", "#1c1c1c", "#7a7a7a"];
const SHIRT = {
  claude: "#d97757",
  codex: "#10a37f",
  cursor: "#4b7bec",
  gemini: "#8e75b2",
  copilot: "#6e40c9",
  opencode: "#e5a00d",
};
const C = {
  wall: "#2f3447", wallTrim: "#22252f", floor: "#4a4036", plank: "#40372e",
  desk: "#a87444", deskFront: "#7d5434", deskEdge: "#6b462b", monitor: "#262a35",
  chair: "#3b3f4c", legs: "#2b2f3a", ink: "#1e1e2e",
};

function hash(s) {
  let h = 0;
  for (const ch of s ?? "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

function darker(hex, by = 0.25) {
  return "#" + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - by))
    .toString(16).padStart(2, "0")).join("");
}

export function shirtFor(agent) {
  const key = `${agent.program?.key ?? ""} ${agent.app ?? ""}`.toLowerCase();
  for (const [name, color] of Object.entries(SHIRT)) if (key.includes(name)) return color;
  return "#8a93a6";
}

// K scales drawings: 1 in the room, larger for the pictures in the shop.
let K = 1;
const box = (x, y, w, h, color) => div().absolute().left(x * K).top(y * K).w(w * K).h(h * K).bg(color);

// ---------- the floor plan ----------
//
// Tables of two desks side by side, three tables to a row. People sit in front of their desk
// with their back to you, so you see their laptop screen over their shoulder; their name is on
// the floor under their chair. The floor right of the tables is left open for the shop.

// The room's size comes with the office you're in (levels.js): see setRoom.
let W = 980, FLOOR_H = 560, LOOK = "garage";   // the look: garage, loft, office or penthouse
const WALL = 96;
const DESK_W = 80, TABLE_W = 2 * DESK_W, TABLE_D = 34;  // table: two desks, 34 deep
const T_X0 = 24, T_DX = 180, T_COLS = 3;                // three tables to a row, 20 apart
// The tables keep to the left of the room (they end at x 544); the rest is open floor.
const ROW_Y0 = WALL + 60, ROW_DY = 185;
const ENTRY = { x: -14, y: WALL + 30 };                 // new agents walk in from the left
const CORRIDOR_L = 16, CORRIDOR_R = T_X0 + (T_COLS - 1) * T_DX + TABLE_W + 24;

export function roomSize(agentCount) {
  const perRow = 2 * T_COLS;
  const rows = Math.max(2, Math.ceil(agentCount / perRow));
  return { w: W, h: Math.max(FLOOR_H, ROW_Y0 + (rows - 1) * ROW_DY + 150), tables: rows * T_COLS, desks: rows * perRow };
}

const tableAt = k => ({ x: T_X0 + (k % T_COLS) * T_DX, y: ROW_Y0 + Math.floor(k / T_COLS) * ROW_DY });
// Desk i: table i/2, left or right half. `cx` is the middle of the desk, `y` the table's back edge.
function deskAt(i) {
  const tb = tableAt(Math.floor(i / 2));
  return { tb, cx: tb.x + DESK_W / 2 + (i % 2) * DESK_W, y: tb.y, row: Math.floor(Math.floor(i / 2) / T_COLS) };
}
const seatAt = i => { const d = deskAt(i); return { x: d.cx, y: d.y + 54 }; };
const atDesk = status => status === "working" || status === "blocked";

// Open floor where idle agents stand around and chat, in four loose circles. They are laid out
// for the first office and spread out with the open floor in bigger ones.
const CIRCLES = [["a", 720, 230], ["b", 980, 250], ["c", 760, 430], ["d", 1030, 450]];
let CIRCLE_SPOTS = [];
function layOutCircles() {
  const x0 = 590, sx = (W - x0) / (1200 - x0), sy = (FLOOR_H - WALL) / (560 - WALL);
  CIRCLE_SPOTS = CIRCLES.flatMap(([group, x, y]) => {
    const cx = x0 + (x - x0) * sx, cy = WALL + (y - WALL) * sy;
    return [[-30, 0], [30, 0], [0, -16], [0, 22]].map(([dx, dy], n) => ({ id: `${group}-${n}`, group, x: cx + dx, y: cy + dy }));
  });
}
layOutCircles();

/** Sets the room's size for the office you're in. Call before room() and placeOk(). */
export function setRoom(w, h, look = "loft") {
  LOOK = look;
  if (w === W && h === FLOOR_H) return false;
  W = w; FLOOR_H = h;
  layOutCircles();
  return true;
}

/** Moving day: everyone leaves and walks into the new office from the entrance. */
export function moveIn() { people.clear(); drawn.clear(); }

// Where idle agents can go: places at furniture on the floor, and the bare circles that no
// furniture stands on. Worked out on every draw (see room()).
let SPOTS = CIRCLE_SPOTS;

const CHAT = [
  "coffee?", "who broke main?", "tests are green ✓", "merge conflicts again…", "lgtm", "ship it!",
  "rebasing…", "lunch?", "that diff was huge", "naming things is hard", "works on my machine",
  "one more refactor", "did you read the logs?", "TODO: later", "it's always DNS", "nice PR!",
  "haha", "true", "same", "100%", "wait, really?", "mhm",
];
const DONE_CHAT = ["finished my task!", "all done ✓", "waiting for review", "pushed it"];
const IDLE_CHAT = ["anyone got work?", "waiting for a prompt", "bored…"];

// ---------- people ----------

const people = new Map();   // address -> { fx, fy, tx, ty, start, dur, arrive, ease, next, status, spot, sit, line }
let placedOnce = false;

/** Everyone idle picks a new spot on the next draw (after the furniture changed). */
export function rethink() { for (const p of people.values()) p.next = 0; }

// Where someone is right now, part-way along their walk.
function posAt(p, now) {
  if (!p.dur || now >= p.arrive) return { x: p.tx, y: p.ty };
  const f = (now - p.start) / p.dur;
  return { x: p.fx + (p.tx - p.fx) * f, y: p.fy + (p.ty - p.fy) * f };
}

function moveTo(p, x, y, now) {
  if (p.tx === x && p.ty === y) return;
  const from = posAt(p, now);
  const d = Math.hypot(x - from.x, y - from.y);
  p.fx = from.x; p.fy = from.y; p.start = now;
  p.dur = Math.round(Math.min(9000, Math.max(400, d / 75 * 1000)));
  p.ease = p.dur;
  p.tx = x; p.ty = y;
  p.arrive = now + p.dur;
}

// Routes keep people off the tables: from a desk down to the aisle below its row, along the
// aisle, and up to the next desk. Changing rows goes by a corridor at either end of the rows;
// the open floor and the entry connect to the aisles directly. The script hands out one leg at
// a time, as each is walked.
const aisleFor = desk => deskAt(desk).y + 140;
const moving = (p, now) => now < p.arrive || p.path.length > 0;

function route(p, x, y, now, toDesk = null) {
  const goal = `${x},${y}`;
  if (p.goal === goal) return;
  p.goal = goal; p.end = { x, y };
  const from = posAt(p, now);
  const pts = [[from.x, from.y]];
  const last = () => pts[pts.length - 1];
  const add = (px, py) => { const [lx, ly] = last(); if (lx !== px || ly !== py) pts.push([px, py]); };
  let aisle = null;
  if (p.desk != null) { aisle = aisleFor(p.desk); add(from.x, aisle); }
  if (toDesk != null) {
    const ay = aisleFor(toDesk);
    if (aisle == null) add(from.x < T_X0 ? from.x : CORRIDOR_R, ay);   // from the entry or the floor
    else if (aisle !== ay) {
      const c = Math.abs(last()[0] - CORRIDOR_L) < Math.abs(last()[0] - CORRIDOR_R) ? CORRIDOR_L : CORRIDOR_R;
      add(c, aisle); add(c, ay);
    }
    add(x, ay);
  } else if (aisle != null) add(CORRIDOR_R, aisle);
  add(x, y);
  p.desk = toDesk;
  try { p.path = aroundFurniture(pts).slice(1); } catch { p.path = pts.slice(1); }
  if (!p.path.length) p.path = [[x, y]];
  const [nx, ny] = p.path.shift();
  moveTo(p, nx, ny, now);
}

// ---------- walking around furniture ----------

// What people walk around: each solid piece's footprint, padded by half a body, and the tables
// with their chairs (worked out in room()). Rugs and wall pieces don't count.
let OBSTACLES = [];
const GRID = 10;
const blockedAt = (x, y, obs) => obs.some(o => x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1);
function clear(ax, ay, bx, by, obs) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 4);
  for (let k = 1; k < n; k++) if (blockedAt(ax + (bx - ax) * k / n, ay + (by - ay) * k / n, obs)) return false;
  return true;
}

/** Just outside obstacle `o`, from (x, y) inside it: out through the nearest side, the front first. */
function edgeOf(x, y, o) {
  const sides = [[o.y1 - y, x, o.y1 + 1], [x - o.x0, o.x0 - 1, y], [o.x1 - x, o.x1 + 1, y], [y - o.y0, x, o.y0 - 1]];
  const [, ex, ey] = sides.reduce((a, b) => b[0] < a[0] ? b : a);
  return [ex, ey];
}

/**
 * Takes a walk (a list of points) and sends any leg that would cross furniture around it: a
 * grid search for the way, then straightened out as far as the furniture allows. A walk that
 * starts or ends in a piece (getting up from the sofa, playing at the table) leaves or enters
 * it through its nearest side.
 */
function aroundFurniture(pts) {
  if (!OBSTACLES.length || pts.length < 2) return pts;
  const obs = OBSTACLES;
  pts = pts.map(q => [...q]);
  const first = pts[0], last = pts[pts.length - 1];
  const inStart = obs.find(o => blockedAt(first[0], first[1], [o]));
  const inEnd = obs.find(o => blockedAt(last[0], last[1], [o]));
  if (inStart) pts.splice(1, 0, edgeOf(first[0], first[1], inStart));
  if (inEnd) pts.splice(pts.length - 1, 0, edgeOf(last[0], last[1], inEnd));
  const out = [pts[0]];
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
    const edgeLeg = (inStart && k === 1) || (inEnd && k === pts.length - 1);
    if (!edgeLeg && !clear(ax, ay, bx, by, obs)) out.push(...findWay(ax, ay, bx, by, obs));
    out.push(pts[k]);
  }
  return out;
}

/** The corners of a way from a to b around `obs` (not a and b themselves); none if there's none. */
function findWay(ax, ay, bx, by, obs) {
  // A grid of the room, blocked cells marked once, and a search with a binary heap: this runs
  // inside a draw, so it must stay cheap.
  const cols = Math.ceil(W / GRID) + 1, rows = Math.ceil(Math.max(FLOOR_H, by + GRID, ay + GRID) / GRID) + 1;
  const wall = Math.ceil((WALL + 1) / GRID);
  const blocked = new Uint8Array(cols * rows);
  for (const o of obs) {
    for (let r = Math.max(0, Math.floor(o.y0 / GRID)); r <= Math.min(rows - 1, Math.ceil(o.y1 / GRID)); r++)
      for (let cc = Math.max(0, Math.floor(o.x0 / GRID)); cc <= Math.min(cols - 1, Math.ceil(o.x1 / GRID)); cc++)
        if (blockedAt(cc * GRID, r * GRID, [o])) blocked[r * cols + cc] = 1;
  }
  const cellOf = (x, y) => Math.max(wall, Math.min(rows - 1, Math.round(y / GRID))) * cols + Math.max(0, Math.min(cols - 1, Math.round(x / GRID)));
  const start = cellOf(ax, ay), goal = cellOf(bx, by);
  blocked[start] = 0; blocked[goal] = 0;
  const gc = goal % cols, gr = Math.floor(goal / cols);
  const h = k => Math.hypot(k % cols - gc, Math.floor(k / cols) - gr);
  const g = new Float64Array(cols * rows).fill(Infinity), from = new Int32Array(cols * rows).fill(-1);
  const heap = [];   // [f, cell], smallest f on top
  const push = (f, k) => {
    heap.push([f, k]);
    for (let i = heap.length - 1; i > 0;) { const pI = (i - 1) >> 1; if (heap[pI][0] <= heap[i][0]) break; [heap[pI], heap[i]] = [heap[i], heap[pI]]; i = pI; }
  };
  const pop = () => {
    const top = heap[0], end = heap.pop();
    if (heap.length) {
      heap[0] = end;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  g[start] = 0; push(h(start), start);
  const free = (cc, r) => cc >= 0 && cc < cols && r >= wall && r < rows && !blocked[r * cols + cc];
  let found = false;
  while (heap.length) {
    const [f, k] = pop();
    if (k === goal) { found = true; break; }
    if (f - h(k) > g[k] + 1e-9) continue;   // an old entry
    const kc = k % cols, kr = Math.floor(k / cols);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nc = kc + dc, nr = kr + dr;
      if (!free(nc, nr) || (dc && dr && (!free(kc + dc, kr) || !free(kc, kr + dr)))) continue;   // no cutting corners
      const nk = nr * cols + nc, ng = g[k] + (dc && dr ? Math.SQRT2 : 1);
      if (ng < g[nk]) { g[nk] = ng; from[nk] = k; push(ng + h(nk), nk); }
    }
  }
  if (!found) return [];
  const cells = [];
  for (let k = goal; k !== -1; k = from[k]) cells.unshift([(k % cols) * GRID, Math.floor(k / cols) * GRID]);
  // Straighten: from each corner, go to the farthest point still in a clear line.
  const way = [[ax, ay], ...cells.slice(1, -1), [bx, by]], corners = [];
  for (let i = 0; i < way.length - 1;) {
    let j = way.length - 1;
    while (j > i + 1 && !clear(way[i][0], way[i][1], way[j][0], way[j][1], obs)) j--;
    if (j < way.length - 1) corners.push(way[j]);
    i = j;
  }
  return corners;
}

const pick = list => list[Math.floor(Math.random() * list.length)];

function hangOut(p, address, now) {
  const taken = new Map([...people].filter(([a, q]) => a !== address && q.spot).map(([a, q]) => [q.spot, a]));
  const free = SPOTS.filter(s => !taken.has(s.id));
  if (!free.length) return;
  const here = SPOTS.find(s => s.id === p.spot);
  const company = here && [...taken.keys()].some(id => SPOTS.find(s => s.id === id)?.group === here.group);
  const game = here?.act?.startsWith("paddle");
  // In a ping-pong match, mostly keep playing. Waiting at the table for a partner, give it a
  // while. With company, mostly stay and keep talking; alone, go and find someone.
  const stay = game ? (company ? 0.85 : 0.7) : here?.furniture ? (company ? 0.8 : 0.55) : company ? 0.75 : 0.35;
  if (here && Math.random() < stay) {
    p.line = lineFor(p);
    return;
  }
  const busy = new Set([...taken.keys()].map(id => SPOTS.find(s => s.id === id)?.group));
  const joinable = free.filter(s => busy.has(s.group));
  // Someone waiting at the ping-pong table gets a partner quickly.
  const partner = joinable.filter(s => s.act?.startsWith("paddle"));
  const furniture = free.filter(s => s.furniture);
  const r = Math.random();
  const spot = partner.length && r < 0.8 ? pick(partner)
    : furniture.length && r < 0.5 ? pick(furniture)
    : joinable.length && Math.random() < 0.7 ? pick(joinable) : pick(free);
  p.spot = spot.id;
  p.sit = Boolean(spot.sit);
  p.line = lineFor(p);
  route(p, spot.x, spot.y, now);
}

function lineFor(p) {
  const r = Math.random();
  if (p.status === "done" && r < 0.35) return pick(DONE_CHAT);
  if (p.status === "idle" && r < 0.2) return pick(IDLE_CHAT);
  return pick(CHAT);
}

/** Decides where everybody goes. Call on every render; it only acts when something is due. */
export function update(list, deskOf, now) {
  const first = !placedOnce;
  placedOnce = true;
  const live = new Set(list.map(a => a.address));
  for (const address of [...people.keys()]) if (!live.has(address)) people.delete(address);

  for (const a of list) {
    let p = people.get(a.address);
    if (!p) {
      p = { fx: ENTRY.x, fy: ENTRY.y, tx: ENTRY.x, ty: ENTRY.y, start: now, dur: 0, arrive: 0, ease: 0,
        next: now + 300, status: null, spot: null, sit: false, line: "", path: [], goal: null, end: null, desk: null };
      people.set(a.address, p);
    }
    if (p.status !== a.status) { p.status = a.status; p.next = now; }
    const desk = deskOf(a.address);
    if (a.status === "working" || a.status === "blocked") {
      p.spot = null;
      p.sit = a.status === "working";
      const seat = seatAt(desk);
      route(p, seat.x, seat.y, now, desk);
    } else if (now >= p.next) {
      hangOut(p, a.address, now);
      p.next = now + 9000 + Math.random() * 13000;
    }
    if (now >= p.arrive && p.path.length) { const [x, y] = p.path.shift(); moveTo(p, x, y, now); }
    // Standing still somewhere other than where they meant to go (a walk that never started)?
    // Then go there now.
    if (p.end && !moving(p, now) && Math.hypot(p.tx - p.end.x, p.ty - p.end.y) > 2) {
      p.goal = null;
      route(p, p.end.x, p.end.y, now, p.desk);
    }
    // When the office first opens, everyone is already where they belong.
    if (first && p.end) { p.path = []; p.tx = p.end.x; p.ty = p.end.y; p.dur = 0; p.arrive = 0; }
  }
}

// ---------- drawing ----------

// A person, 22 × 44, feet at the bottom centre. Standing and walking: seen from the front.
// Seated at a desk: seen from behind, facing their laptop.
function person(a, p, t, now, chat, onAgent, tip, view) {
  const h = hash(a.address);
  const skin = SKIN[h % SKIN.length], hair = HAIR[(h >> 3) % HAIR.length];
  const shirt = shirtFor(a), sleeve = darker(shirt);
  const { x, y, walking, ease, seated, act } = view;
  const sitting = !walking && p.sit && seated;
  const lounging = !walking && p.sit && !seated;     // on the sofa: front view, no legs, 10 px lower
  const doing = !walking && !seated && !lounging ? act : null;
  const facingAway = doing === "away" || doing === "play";
  const parts = [];

  if (sitting) {
    // From behind: the back of the head, shoulders, elbows going while they type.
    // (The chair, drawn over them, hides the rest.)
    parts.push(
      box(1, 28, 20, 17, shirt).rounded(6),
      box(3, 12, 16, 17, hair).rounded_full(),
      box(1, 19, 3, 5, skin).rounded(2), box(18, 19, 3, 5, skin).rounded(2),
    );
    if (a.status === "working") parts.push(
      box(-2, 0, 5, 9, sleeve).rounded(2).loop("top", { from: 29, to: 31, period: 240 }),
      box(19, 0, 5, 9, sleeve).rounded(2).loop("top", { from: 31, to: 29, period: 270 }),
    );
  } else {
    // Front view.
    if (!lounging) {
      parts.push(box(1, 41, 20, 5, "#00000033").rounded_full());
      const leg = (lx, from, to) => {
        const el = box(lx, 34, 6, 10, C.legs).rounded(2);
        return walking ? el.loop("height", { from, to, period: 380 }) : el;
      };
      parts.push(leg(4, 10, 6), leg(12, 6, 10));
    }
    const body = facingAway ? div().absolute().left(0).top(0).w(22).h(44)
      .child(box(1, 18, 20, 17, shirt).rounded(6))
      .child(box(3, 2, 16, 17, hair).rounded_full())
      .child(box(1, 9, 3, 5, skin).rounded(2)).child(box(18, 9, 3, 5, skin).rounded(2))
      : div().absolute().left(0).top(lounging ? 10 : 0).w(22).h(44)
      .child(box(1, 18, 20, 17, shirt).rounded(6))
      .child(box(3, 2, 16, 17, skin).rounded_full())
      .child(box(3, 1, 16, 7, hair).rounded(7))
      .child(box(6, 10, 2, 2, C.ink))
      .child(box(14, 10, 2, 2, C.ink));
    parts.push(walking ? body.loop("top", { from: 0, to: -2, period: 380 }) : body);
    if (doing === "play") parts.push(
      box(-2, 0, 5, 9, sleeve).rounded(2).loop("top", { from: 19, to: 22, period: 200 }),
      box(19, 0, 5, 9, sleeve).rounded(2).loop("top", { from: 22, to: 19, period: 260 }));
    if (doing?.startsWith("paddle") || doing?.startsWith("hold")) {
      // A paddle in the hand towards the table: swinging in a match, held still while waiting.
      const px = doing.endsWith("-r") ? 19 : -6;
      const paddle = div().absolute().left(px).top(14).w(9).h(15)
        .child(box(0, 0, 9, 9, "#c0392b").rounded_full()).child(box(3, 8, 3, 6, "#6b4b33").rounded(1));
      parts.push(doing.startsWith("paddle") ? paddle.loop("top", { from: 10, to: 18, period: 650 }) : paddle);
    }
  }

  if (!walking && a.status === "blocked") {
    parts.push(box(18, 0, 5, 20, sleeve).rounded(3).loop("top", { from: -2, to: 4, period: 520 }));
    parts.push(div().absolute().left(-2).top(-22).w(26).flex().justify_center()
      .child(div().px(6).rounded(7).bg(t.blocked).text_size(12).font_bold().text_color(C.ink).child("!")
        .loop("opacity", { from: 0.45, to: 1, period: 700 })));
  } else if (!walking && a.status === "done") {
    parts.push(box(18, -4, 12, 12, t.done).rounded_full().flex().items_center().justify_center()
      .text_size(8).font_bold().text_color(C.ink).child("✓"));
  }
  if (chat) {
    // Two talkers swap turns: one fades in while the other fades out.
    // Keep the bubble inside the room near its edges.
    const shift = Math.min(0, W - 84 - x) + Math.max(0, 84 - x);
    parts.push(div().absolute().left(-64 + shift).top(-26).w(150).flex().justify_center()
      .child(div().px(7).py(2).rounded(8).bg("#f4f1ea").text_size(10.5).text_color(C.ink).whitespace_nowrap()
        .child(p.line).loop("opacity", { from: chat.first ? 1 : 0, to: chat.first ? 0 : 1, period: 7000 })));
  }

  const e = { duration: Math.max(1, ease), easing: "linear" };
  return div().id(`person-${a.address}`).absolute().left(x - 11).top(y - 44).w(22).h(44)
    .transition("left", e).transition("top", e)
    .when(Boolean(onAgent), el => el.cursor_pointer().tooltip(tip).on_click(() => onAgent(a)))
    .children(parts);
}

const LAPTOP = "#c3c7cf";
const WOOD = "#c9a77a", WOOD_EDGE = "#a3825a", SCREEN = "#2f5d78", SCREEN_TOP = "#3f7699";

// What a screen shows: code typing while they work, a "?" while they wait for you, nothing when off.
// Code on a working screen: grey lines, indented like code, scrolling up a line a second as the
// agent types the bottom one. Each line is its own element, keyed by its number, so moving it up
// a step is a smooth slide; the room redraws every second, which makes the next step.
const CODE_STEP = 4;
function codeLines(seed, size) {
  const k = Math.floor(Date.now() / 1000), lines = [];
  for (let j = 0; j < 6; j++) {
    const i = k + j;
    let r = hash(`${seed}:${i}`);
    r = Math.imul(r ^ (r >>> 15), 0x2c1b3c6d) >>> 0; r = (r ^ (r >>> 12)) >>> 0;   // stir the bits
    const blank = r % 8 === 0;                       // now and then an empty line
    // Most lines start at the left edge; some are indented a little, as code is.
    const indent = [0, 0, 2, 4][(r >>> 4) % 4] * size;
    const w = (10 + ((r >>> 8) % 15)) * size;
    const line = div().id(`code-${seed}-${i}`).absolute().left(1 + indent).top(2 + j * CODE_STEP).h(2).rounded(1)
      .bg(j === 4 ? "#c4cad6" : "#7d8597").transition("top", { duration: 400, easing: "ease-out" });
    // The bottom line (j 4) is being typed; below it, the next line waits out of sight.
    lines.push(blank ? line.w(0) : j === 4 ? line.w(w).loop("width", { from: 1, to: w, period: 2000, easing: "linear" }) : line.w(w));
  }
  return div().size_full().relative().children(lines);
}

function screenContent(state, size = 1, seed = "") {
  if (state === "working") return codeLines(seed, size);
  if (state === "blocked") return div().size_full().flex().items_center().justify_center()
    .text_size(11).font_bold().text_color("#f9e2af").child("?").loop("opacity", { from: 0.4, to: 1, period: 700 });
  return div();
}
const SCREEN_BG = { working: "#1c1f26", blocked: "#4a3714", off: "#15171c" };

/** A laptop on desk `d`, its screen facing the person (and so you, over their shoulder). */
function laptop(d, state, gold) {
  const body = gold ? "#e2bd55" : LAPTOP, keys = gold ? "#b48f2c" : "#868c98";
  const pad = gold ? "#f0d47e" : "#b3b8c2", lip = gold ? "#a8842a" : "#7d838f";
  const x = d.cx - 20, y = d.y - 10;
  return [
    box(x + 3, y, 34, 25, gold ? "#4a3b16" : "#2b2e36").rounded(3).p(2).pt(3)
      .child(div().size_full().rounded(1).overflow_hidden().bg(SCREEN_BG[state]).child(screenContent(state, 1, `l${d.cx},${d.y}`))),
    box(x + 19, y + 1, 2, 1, "#555a66"),
    box(x, y + 25, 40, 6, body).rounded(2),
    box(x + 4, y + 26, 32, 2, keys).rounded(1),
    box(x + 16, y + 28, 8, 2, pad).rounded(1),
    box(x + 1, y + 31, 38, 1, lip),
  ];
}

// ---------- desk upgrades ----------
// Positions are relative to the desk: `d.cx` its middle, `d.y` the table's back edge. Monitors
// stand behind the laptop; the lamp sits front left, the plant back right, the mug front right.

function monitor(mx, y, state) {
  return [
    box(mx + 13, y - 9, 4, 8, C.monitor), box(mx + 8, y - 2, 14, 2, C.monitor).rounded(1),
    box(mx, y - 32, 30, 23, C.monitor).rounded(2).p(2)
      .child(div().size_full().rounded(1).overflow_hidden().bg(SCREEN_BG[state]).child(screenContent(state, 0.8, `m${mx},${y}`))),
  ];
}

function deskBack(d, items, state) {
  const parts = [];
  if ((items.monitor ?? 0) >= 1) parts.push(...monitor(d.cx - 39, d.y, state));
  if ((items.monitor ?? 0) >= 2) parts.push(...monitor(d.cx + 9, d.y, state));
  return parts;
}

function deskFront(d, items, state) {
  const parts = [], { cx, y } = d;
  if (items.lamp) {
    parts.push(
      box(cx - 37, y + 26, 11, 3, "#3b3f4c").rounded(1),
      box(cx - 33, y + 9, 2, 18, "#3b3f4c"),
      box(cx - 39, y + 5, 13, 6, "#4b505e").rounded_t(5),
      box(cx - 37, y + 10, 9, 2, state !== "off" ? "#ffe9a8" : "#6b6f7a").rounded(1),
    );
  }
  if (items.plant) parts.push(
    box(cx + 22, y - 6, 9, 9, "#4f9d69").rounded_full(),
    box(cx + 28, y - 2, 9, 9, "#5bb07a").rounded_full(),
    box(cx + 20, y + 1, 8, 8, "#3f8a5a").rounded_full(),
    box(cx + 23, y + 7, 11, 9, "#b86b4b").rounded_b(3),
  );
  if (items.mug) parts.push(
    box(cx + 33, y + 21, 4, 5, "#00000000").border(1).border_color("#e8e4dc").rounded(2),
    box(cx + 26, y + 19, 8, 9, "#e8e4dc").rounded_b(2),
    box(cx + 27, y + 19, 6, 2, "#6b4226").rounded(1),
  );
  return parts;
}

function chair(d, y, ergonomic) {
  const { cx } = d;
  if (!ergonomic) return [
    box(cx - 15, y + 44, 30, 27, C.chair).rounded(6),
    box(cx - 2, y + 71, 4, 8, C.legs), box(cx - 13, y + 78, 26, 4, C.legs).rounded(2),
  ];
  // Like the plain chair, but better: a taller back with a mesh panel, a small headrest,
  // armrests, and a five-star base on wheels.
  return [
    box(cx - 20, y + 60, 7, 3, "#1f222a").rounded(1), box(cx + 13, y + 60, 7, 3, "#1f222a").rounded(1),  // armrest pads
    box(cx - 17, y + 62, 2, 7, "#1f222a"), box(cx + 15, y + 62, 2, 7, "#1f222a"),                          // armrest posts
    box(cx - 8, y + 37, 16, 6, "#262a33").rounded(3),                                                       // headrest
    box(cx - 1, y + 42, 2, 3, "#262a33"),
    box(cx - 15, y + 44, 30, 28, "#262a33").rounded(8),                                                     // back
    box(cx - 11, y + 47, 22, 21, "#353a47").rounded(6),                                                     // mesh
    box(cx - 2, y + 72, 4, 7, C.legs),
    box(cx - 16, y + 78, 32, 3, C.legs).rounded(2),
    box(cx - 17, y + 80, 4, 4, "#1c1e24").rounded_full(), box(cx - 2, y + 80, 4, 4, "#1c1e24").rounded_full(),
    box(cx + 13, y + 80, 4, 4, "#1c1e24").rounded_full(),
  ];
}

/** A picture of a shop item, for its card: the item drawn larger, standing on a strip of desk. */
export function itemPreview(id) {
  const scaled = (k, draw) => { K = k; try { return draw(); } finally { K = 1; } };
  const parts = {
    mug: () => scaled(2, () => deskFront({ cx: -13, y: -7 }, { mug: 1 }, "working")),
    plant: () => scaled(2, () => deskFront({ cx: -10, y: 5 }, { plant: 1 }, "working")),
    lamp: () => scaled(2, () => deskFront({ cx: 49, y: -8 }, { lamp: 1 }, "working")),
    monitor: () => scaled(1.5, () => monitor(9, 28, "working")),
    gold: () => scaled(1.3, () => laptop({ cx: 28, y: 10 }, "working", true)),
    chair: () => scaled(1.15, () => chair({ cx: 31 }, -36, true)),
  }[id]?.() ?? [];
  const onDesk = id !== "chair";
  return div().relative().w(72).h(56).flex_none().overflow_hidden()
    .children([...(onDesk ? [div().absolute().left(0).top(42).w(72).h(14).bg(WOOD).rounded(2)] : []), ...parts]);
}

/** One table of two desks, as layers to sort with the people: [z, elements]. */
function table(k, byDesk, now, opts) {
  const { x, y } = tableAt(k);
  const furniture = [
    box(x + 4, y + TABLE_D, 5, 34, C.legs), box(x + TABLE_W - 9, y + TABLE_D, 5, 34, C.legs),
    // a screen along the back, and a short one between the two desks
    box(x, y - 26, TABLE_W, 26, SCREEN).rounded_t(3), box(x, y - 26, TABLE_W, 3, SCREEN_TOP).rounded_t(3),
    box(x, y, TABLE_W, TABLE_D, WOOD).rounded(2),
    box(x + DESK_W - 2, y - 26, 4, 44, darker(SCREEN, 0.15)).rounded(2),
    box(x, y + TABLE_D, TABLE_W, 8, WOOD_EDGE).rounded_b(2),
  ];
  const chairs = [], labels = [];
  for (const i of [2 * k, 2 * k + 1]) {
    const d = deskAt(i), a = byDesk.get(i), p = a && people.get(a.address);
    const on = Boolean(a && p && !moving(p, now) && atDesk(a.status));
    const state = !on ? "off" : a.status === "working" ? "working" : "blocked";
    const items = opts.itemsOf(i);
    furniture.push(...deskBack(d, items, state), ...laptop(d, state, Boolean(items.gold)), ...deskFront(d, items, state));
    chairs.push(...chair(d, y, Boolean(items.chair)));

    const name = a ? opts.nameOf(a) : "vacant";
    const bonus = opts.bonusOf(i);
    const sub = a ? opts.earnedOf(a) : null;
    // The desk's income bonus, as a badge above the backboard, centred on the desk.
    if (bonus) labels.push(div().absolute().left(d.cx - 13).top(y - 41).w(26).h(10).rounded(3).bg("#2f6b3f")
      .flex().items_center().justify_center().text_size(8).font_bold().text_color("#c8f7c5").child(`+${Math.round(bonus * 100)}%`));
    labels.push(div().absolute().left(d.cx - 38).top(y + 86).w(76).flex().flex_col().items_center()
      .child(div().max_w(76).truncate().text_size(10.5).font_medium().text_color(a ? "#f3e9dc" : "#8a7d6e").child(name))
      .when(Boolean(sub), el => el.child(div().max_w(76).truncate().text_size(9.5).text_color("#c9b39a").child(sub))));

    // Placing a bought item: desks that can take it light up; a click puts it there.
    const placing = opts.placing;
    if (placing) {
      const ok = placing.fits(i);
      labels.push(box(d.cx - DESK_W / 2 + 2, y - 30, DESK_W - 4, 116, ok ? "#a6e3a11f" : "#00000040").rounded(8)
        .when(ok, el => el.border(2).border_color("#a6e3a1")));
    }
    const tip = placing ? (placing.fits(i) ? `Put the ${placing.name} here` : `This desk can't take another ${placing.name}`)
      : a ? `${name}\nClick to go to this agent` : "Vacant desk\nClick to start an agent";
    if (!opts.inert) labels.push(div().id(`desk-hit-${i}`).absolute().left(d.cx - DESK_W / 2).top(y - 30).w(DESK_W).h(142)
      .cursor_pointer().tooltip(tip)
      .on_click((_e, cx) => placing ? placing.place(i, cx) : a ? opts.onAgent(a) : opts.onEmpty()));
  }
  // People at a desk sit at y + 54: drawn after the table, before their chair.
  return [[y, furniture], [y + 55, chairs], [y + 1000, labels]];
}

// ---------- floor furniture ----------
//
// Each piece stands with its base centred on (x, y); `w` × `d` is its footprint on the floor,
// `h` how tall it is drawn. `draw(x, y, uid, use)` returns layers to sort with the people:
// [z, elements]; `use` holds the numbers of its spots someone has arrived at, so a piece only
// comes to life (coffee pouring, a ball in play) once it is being used.
// `spots` are places for idle agents, relative to (x, y): [dx, dy, sit, act]. `sit` ones are
// seats; `act` is what they do there: "away" (face the piece), "play" (face it, hands going),
// "paddle-l" / "paddle-r" (a paddle in that hand).

export const FLOOR_X0 = CORRIDOR_R + 14;          // the open floor starts right of the tables
export const WALL_ITEM_Y = 72;                    // where wall pieces hang (their bottom edge)
export const isWallItem = id => Boolean(FURNITURE[id]?.wall);
// Offices from the loft up have windows: one per 300 px of back wall, evenly spaced. Their shape
// comes with the look: arched factory windows in the loft, office windows with blinds, glass from
// floor to ceiling in the penthouse. The garage has a roll-up door instead, and the office floor
// a lift. Wall pieces keep clear of all of them (wallBlocks).
const GARAGE_DOOR = () => ({ x0: W - 270, x1: W - 40, y0: 8, y1: WALL - 5 });
const LIFT = () => ({ x0: 18, x1: 78, y0: 24, y1: WALL - 5 });
const wallBlocks = () => LOOK === "garage" ? [GARAGE_DOOR()]
  : LOOK === "office" ? [{ ...LIFT(), x1: LIFT().x1 + 8 }, ...windowsNow()] : windowsNow();
const windowsNow = () => {
  const n = Math.floor(W / 300), step = W / n;
  const [half, y0, y1] = LOOK === "penthouse" ? [120, 4, WALL - 5] : LOOK === "loft" ? [72, 8, 84] : [72, 16, 82];
  return Array.from({ length: n }, (_, k) => step * (k + 0.5)).map(x => ({ x0: x - half, x1: x + half, y0, y1 }));
};

const solid = (z, ...els) => [[z, els]];
const FURNITURE = {
  // On the back wall: (x, y) is the bottom centre, and y is always WALL_ITEM_Y.
  // A digital clock: red LED digits on a dark display, the colon blinking every second.
  clock: { w: 50, d: 0, h: 30, wall: true, draw: (x, y) => {
    const now = new Date(), pad = n => String(n).padStart(2, "0"), on = now.getSeconds() % 2 === 0;
    const digits = text => div().child(text);
    return [[-2e5, [
      box(x - 25, y - 30, 50, 24, "#23262e").rounded(4).border(1 * K).border_color("#3b404c"),
      box(x - 22, y - 27, 44, 18, "#120b0b").rounded(2).flex().items_center().justify_center()
        .font_family("Menlo").text_size(11 * K).font_bold().text_color("#ff4d3d")
        .children([digits(pad(now.getHours())), div().text_color(on ? "#ff4d3d" : "#ff4d3d33").child(":"), digits(pad(now.getMinutes()))]),
    ]]];
  } },
  art: { w: 44, h: 54, d: 0, wall: true, draw: (x, y, uid) => {
    const ART = [
      ["#f2e8cf", [["#d97757", 6, 8, 18, 18, true], ["#4b7bec", 18, 22, 14, 14, false]]],
      ["#1f3b4d", [["#f9c74f", 8, 6, 10, 10, true], ["#e9eef2", 4, 26, 28, 3, false], ["#e9eef2", 4, 32, 20, 3, false]]],
      ["#e9e4f5", [["#8e75b2", 4, 4, 14, 32, false], ["#10a37f", 20, 14, 12, 22, false]]],
      ["#fbe3d6", [["#3f8a5a", 10, 18, 16, 16, true], ["#4f9d69", 16, 8, 10, 10, true], ["#b86b4b", 12, 30, 12, 8, false]]],
    ];
    const [bg, shapes] = ART[hash(uid ?? "") % ART.length];
    const pic = box(x - 18, y - 48, 36, 42, bg);
    for (const [col, sx, sy, sw, sh, round] of shapes) {
      const shape = box(sx, sy, sw, sh, col);
      pic.child(round ? shape.rounded_full() : shape.rounded(1));
    }
    return [[-2e5, [box(x - 22, y - 54, 44, 54, "#6b4b33").rounded(2), box(x - 19, y - 51, 38, 48, "#f4f1ea"), pic]]];
  } },
  bigplant: { w: 24, d: 10, h: 56, draw: (x, y) => solid(y,
    box(x - 14, y - 46, 16, 16, "#3f8a5a").rounded_full(), box(x - 3, y - 54, 18, 18, "#4f9d69").rounded_full(),
    box(x + 1, y - 40, 15, 15, "#5bb07a").rounded_full(), box(x - 11, y - 36, 14, 14, "#4f9d69").rounded_full(),
    box(x - 10, y - 20, 20, 4, "#a35d40").rounded(1), box(x - 9, y - 17, 18, 17, "#b86b4b").rounded_b(4)) },
  floorlamp: { w: 18, d: 8, h: 74, draw: (x, y) => [
    [y, [box(x - 8, y - 3, 16, 3, "#2b2f3a").rounded(1), box(x - 1, y - 60, 2, 58, "#2b2f3a"),
      box(x - 11, y - 74, 22, 15, "#e8dcc0").rounded_t(5), box(x - 9, y - 60, 18, 2, "#fff4cf")]]] },
  rug: { w: 130, d: 50, h: 50, floor: true, draw: (x, y) => [[-1e5, [
    box(x - 65, y - 50, 130, 50, "#6a3d4a").rounded_full(),
    box(x - 54, y - 43, 108, 36, "#00000000").border(2).border_color("#d9b25f88").rounded_full()]]] },
  bookshelf: { w: 52, d: 12, h: 76, draw: (x, y) => {
    const books = [];
    const COLORS = ["#c0504d", "#4f81bd", "#9bbb59", "#f9c74f", "#8064a2", "#4bacc6", "#e0e0e0"];
    for (let row = 0; row < 3; row++) {
      let bx = x - 21;
      for (let n = 0; n < 6 && bx < x + 18; n++) {
        const w = 4 + ((row * 7 + n * 3) % 4), hgt = 15 - ((row + n) % 3) * 2;
        books.push(box(bx, y - 52 + row * 22 + (18 - hgt) - 22 + 22, w, hgt, COLORS[(row * 3 + n) % COLORS.length]).rounded_t(1));
        bx += w + 1;
      }
    }
    return solid(y, box(x - 26, y - 76, 52, 76, "#6b4b33").rounded(2), box(x - 23, y - 72, 46, 68, "#4a3424"),
      box(x - 23, y - 50, 46, 3, "#6b4b33"), box(x - 23, y - 28, 46, 3, "#6b4b33"), ...books);
  } },
  cooler: { w: 28, d: 12, h: 66, spots: [[-24, 22], [24, 26]], draw: (x, y) => solid(y,
    box(x - 10, y - 66, 20, 22, "#9fd3f5").rounded(6), box(x - 6, y - 46, 12, 3, "#7fb6d9"),
    box(x - 13, y - 44, 26, 44, "#e6e9ef").rounded(3), box(x - 3, y - 34, 6, 4, "#5c5f77").rounded(1),
    box(x - 13, y - 4, 26, 4, "#c9ced8").rounded_b(3)) },
  whiteboard: { w: 92, d: 10, h: 82, spots: [[-30, 24], [4, 30], [34, 22]], draw: (x, y) => solid(y,
    box(x - 40, y - 30, 3, 30, "#5c5f77"), box(x + 37, y - 30, 3, 30, "#5c5f77"),
    box(x - 46, y - 82, 92, 54, "#f2f2f0").rounded(3).border(2).border_color("#9aa0a6")
      .child(box(10, 10, 46, 3, "#4b7bec").rounded(1)).child(box(10, 20, 64, 3, "#d97757").rounded(1))
      .child(box(10, 30, 32, 3, "#10a37f").rounded(1)).child(box(54, 28, 26, 16, "#00000000").border(2).border_color("#d97757").rounded(8)),
    box(x - 30, y - 30, 60, 3, "#9aa0a6")) },
  sofa: { w: 156, d: 34, h: 48, spots: [[-42, -12, true], [0, -12, true], [42, -12, true]], draw: (x, y) => [
    [y - 30, [box(x - 72, y - 48, 144, 34, "#5a64a0").rounded(10)]],
    [y + 0.5, [box(x - 70, y - 13, 140, 13, "#474f84").rounded(6),
      box(x - 78, y - 32, 15, 32, "#5a64a0").rounded(7), box(x + 63, y - 32, 15, 32, "#5a64a0").rounded(7)]]] },
  // A tall black bean-to-cup machine: display, buttons, and a lit bay. A cup appears and fills
  // only while someone stands at the machine.
  coffee: { w: 46, d: 16, h: 96, spots: [[0, 24, false, "away"], [-36, 20], [34, 26]], draw: (x, y, _uid, use) => {
    const brewing = Boolean(use?.has(0));
    const bay = box(x - 14, y - 58, 28, 32, "#0b0b0d").rounded(3)
      .child(box(2, 2, 24, 3, "#ffe7b3").rounded(1))                                   // the bay's light
      .child(box(9, 4, 10, 4, "#3a3d46").rounded(1));                                  // spout
    if (brewing) bay
      .child(box(13, 8, 2, 12, "#6b4226").loop("opacity", { from: 0, to: 1, period: 2400 }))  // pouring
      .child(box(9, 18, 10, 11, "#f4f1ea").rounded_b(2))                                // the cup
      .child(box(10, 18, 8, 2, "#6b4226").rounded(1));
    return solid(y,
    box(x - 22, y - 92, 44, 92, "#1c1d22").rounded(5),
    box(x - 22, y - 92, 44, 5, "#2c2e35").rounded_t(5),
    box(x - 16, y - 84, 32, 12, "#0e2a22").rounded(2)
      .child(div().absolute().left(0).top(0).size_full().flex().items_center().justify_center()
        .text_size(7 * K).font_bold().text_color("#5ef2a5").child(brewing ? "BREWING" : "READY")),
    box(x - 16, y - 68, 6, 4, "#3a3d46").rounded(1), box(x - 8, y - 68, 6, 4, "#3a3d46").rounded(1),
    box(x, y - 68, 6, 4, "#3a3d46").rounded(1), box(x + 8, y - 68, 8, 4, "#d97757").rounded(1),
    bay,
    box(x - 15, y - 26, 30, 3, "#4a4d56").rounded(1),
    box(x - 22, y - 8, 44, 8, "#111215").rounded_b(5));
  } },
  // A bean bag: a soft blob, its front lip drawn over whoever sinks into it.
  beanbag: { w: 50, d: 20, h: 34, spots: [[0, -9, true]], draw: (x, y, uid) => {
    const COLORS = ["#d97757", "#4b7bec", "#10a37f", "#8e75b2", "#e5a00d"];
    const col = COLORS[hash(uid ?? "") % COLORS.length];
    return [
      [y - 20, [box(x - 23, y - 34, 46, 32, col).rounded(18), box(x - 14, y - 30, 16, 6, "#ffffff22").rounded_full()]],
      [y + 0.5, [box(x - 25, y - 11, 50, 13, darker(col, 0.18)).rounded(10)]],
    ];
  } },
  aquarium: { w: 80, d: 16, h: 74, spots: [[-22, 22, false, "away"], [22, 24, false, "away"]], draw: (x, y) => solid(y,
    box(x - 40, y - 30, 80, 30, "#3b3f4c").rounded(2),
    box(x - 38, y - 72, 76, 42, "#2d6f9a").rounded(3).border(2).border_color("#a9c9dd")
      .child(box(2, 30, 72, 8, "#d8c08a"))
      .child(box(10, 14, 3, 18, "#3f8a5a").rounded(2)).child(box(58, 10, 3, 22, "#4f9d69").rounded(2))
      .child(box(0, 10, 10, 6, "#f9a03f").rounded_full().loop("left", { from: 4 * K, to: 58 * K, period: 7000 }))
      .child(box(0, 22, 8, 5, "#e64553").rounded_full().loop("left", { from: 56 * K, to: 8 * K, period: 9000 }))
      .child(box(30, 0, 3, 3, "#d6f1ff88").rounded_full().loop("top", { from: 28 * K, to: 4 * K, period: 3000 }))) },
  pingpong: { w: 160, d: 34, h: 40, spots: [[-74, -8, false, "paddle-r"], [74, -8, false, "paddle-l"]], draw: (x, y, _uid, use) => solid(y - 10,
    box(x - 50, y - 8, 3, 8, C.legs), box(x + 47, y - 8, 3, 8, C.legs),
    box(x - 56, y - 36, 112, 28, "#2f7d4f").rounded(2).border(1).border_color("#e8e8e8")
      .child(box(0, 13, 112, 1, "#e8e8e8")),
    box(x - 56, y - 10, 112, 4, "#24603c"),
    box(x - 1, y - 44, 2, 34, "#e8e8e8"),
    // Once both players are there, the ball crosses once each way per 1.3 s, bouncing on each half.
    ...(use?.has(0) && use?.has(1) ? [box(0, 0, 5, 5, "#ffffff").rounded_full()
      .loop("left", { from: (x - 48) * K, to: (x + 44) * K, period: 1300, easing: "linear" })
      .loop("top", { from: (y - 27) * K, to: (y - 44) * K, period: 650 })] : [])) },
  // The screen lights up while someone plays; otherwise it sits dark.
  arcade: { w: 36, d: 14, h: 76, spots: [[0, 22, false, "play"]], draw: (x, y, _uid, use) => solid(y,
    box(x - 17, y - 76, 34, 76, "#5b2a86").rounded_t(6),
    box(x - 15, y - 74, 30, 7, "#f9c74f").rounded(2),
    use?.has(0)
      ? box(x - 12, y - 64, 24, 18, "#111").rounded(2)
        .child(box(4, 5, 6, 6, "#7dcfff").loop("opacity", { from: 0.3, to: 1, period: 500 }))
        .child(box(14, 9, 5, 5, "#f7768e").loop("opacity", { from: 1, to: 0.3, period: 700 }))
      : box(x - 12, y - 64, 24, 18, "#0c0c10").rounded(2),
    box(x - 15, y - 42, 30, 7, "#2b1745").rounded(2),
    box(x - 8, y - 46, 3, 5, "#e64553").rounded_full(), box(x + 4, y - 45, 6, 3, "#7dcfff").rounded(1)) },
};

const footprint = (id, x, y) => { const f = FURNITURE[id]; return { x0: x - f.w / 2, x1: x + f.w / 2, y0: y - f.d, y1: y }; };
const overlaps = (a, b, m = 6) => a.x0 < b.x1 + m && b.x0 < a.x1 + m && a.y0 < b.y1 + m && b.y0 < a.y1 + m;

/** Can `itemId` stand at (x, y) on the open floor, clear of the other pieces (`placed`)? */
export function placeOk(itemId, x, y, placed, ignoreUid = null) {
  const f = FURNITURE[itemId];
  if (!f) return false;
  const kind = id => FURNITURE[id]?.wall ? "wall" : FURNITURE[id]?.floor ? "rug" : "solid";
  if (f.wall) {
    // Anywhere along the back wall, clear of the other wall pieces and the windows (or garage door).
    const span = { x0: x - f.w / 2, x1: x + f.w / 2, y0: 0, y1: 1 };
    if (span.x0 < 8 || span.x1 > W - 8) return false;
    if (wallBlocks().some(w => span.x0 < w.x1 + 6 && w.x0 < span.x1 + 6)) return false;
    return !placed.some(o => o.uid !== ignoreUid && kind(o.item) === "wall"
      && overlaps(span, { x0: o.x - FURNITURE[o.item].w / 2, x1: o.x + FURNITURE[o.item].w / 2, y0: 0, y1: 1 }));
  }
  const fp = footprint(itemId, x, y);
  if (fp.x0 < FLOOR_X0 || fp.x1 > W - 8 || y - f.h < WALL + 6 || fp.y1 > FLOOR_H - 8) return false;
  return !placed.some(o => o.uid !== ignoreUid && kind(o.item) === kind(itemId)
    && overlaps(fp, footprint(o.item, o.x, o.y)));
}

/** What someone does at their spot. At the ping-pong table you only play once both are there. */
function actOf(p, use) {
  const s = p.spot && SPOTS.find(s => s.id === p.spot);
  if (!s?.act) return null;
  if (s.act.startsWith("paddle")) {
    const u = use.get(s.group);
    if (!(u?.has(0) && u?.has(1))) return s.act.replace("paddle", "hold");
  }
  return s.act;
}

/** Places for idle agents: at the furniture, plus the bare circles nothing stands on. */
function spotsFor(placed) {
  const spots = [];
  for (const o of placed) for (const [n, [dx, dy, sit, act]] of (FURNITURE[o.item]?.spots ?? []).entries())
    spots.push({ id: `${o.uid}-${n}`, group: o.uid, x: o.x + dx, y: o.y + dy, sit: Boolean(sit), act, furniture: true });
  const blocked = placed.filter(o => FURNITURE[o.item] && !FURNITURE[o.item].floor && !FURNITURE[o.item].wall)
    .map(o => footprint(o.item, o.x, o.y));
  for (const s of CIRCLE_SPOTS)
    if (!blocked.some(b => overlaps(b, { x0: s.x - 12, x1: s.x + 12, y0: s.y - 8, y1: s.y }, 4))) spots.push(s);
  return spots;
}

/** A piece of furniture, drawn on its own for the shop (scaled to fit 72 × 56). */
export function furniturePreview(id) {
  const f = FURNITURE[id];
  if (!f) return div().w(72).h(56);
  const k = Math.min(1, 66 / f.w, 52 / f.h);
  K = k;
  let els;
  try { els = f.draw(36 / k, 54 / k, "preview", new Set([0, 1, 2])).sort((a, b) => a[0] - b[0]).flatMap(l => l[1]); } finally { K = 1; }
  return div().relative().w(72).h(56).flex_none().overflow_hidden().children(els);
}

// ---------- the room: floor and wall styles, windows ----------

export const FLOOR_STYLES = {
  wood: { base: "#4a4036", line: "#40372e" },
  carpet: { base: "#39465a", line: "#3e4c61" },
  tiles: { base: "#5b6068", line: "#6b7079" },
  concrete: { base: "#545759", line: "#4a4d4f" },
  marble: { base: "#3a3c45", line: "#4c4f5a" },
};
export const WALL_STYLES = {
  navy: { base: "#2f3447", trim: "#22252f" },
  sage: { base: "#4b5e51", trim: "#3a4a3f" },
  terracotta: { base: "#7a4b3c", trim: "#5e392d" },
  cream: { base: "#b9ae98", trim: "#8f8673" },
  charcoal: { base: "#2b2b2e", trim: "#1c1c1e" },
  brick: { base: "#8b4f3d", trim: "#4a3328" },
  plaster: { base: "#a9b0b8", trim: "#7d848d" },
  walnut: { base: "#4d382b", trim: "#2e2019" },
};

/** The floor's pattern: planks, carpet stripes, a tile grid or concrete slabs. */
function floorPattern(style, x0, y0, w, h) {
  const { base, line } = FLOOR_STYLES[style] ?? FLOOR_STYLES.wood;
  const parts = [box(x0, y0, w, h, base)];
  const hline = step => { for (let y = y0 + step; y < y0 + h; y += step) parts.push(box(x0, y, w, 1, line)); };
  const vline = step => { for (let x = x0 + step; x < x0 + w; x += step) parts.push(box(x, y0, 1, h, line)); };
  if (style === "carpet") hline(8);
  else if (style === "tiles") { hline(40); vline(40); }
  else if (style === "concrete") { hline(160); vline(200); }
  else if (style === "marble") {
    // Big slabs, with a small brass square where every other four meet.
    hline(48); vline(48);
    for (let y = y0 + 96; y < y0 + h; y += 96) for (let x = x0 + 96; x < x0 + w; x += 96)
      parts.push(box(x - 2, y - 2, 5, 5, "#b8954a99").rounded(1));
  }
  else hline(30);
  return parts;
}

/** The sky, by the hour: day, sunset, or night. */
function skyNow() {
  const hour = new Date().getHours();
  const night = hour < 6 || hour >= 21, dusk = !night && (hour >= 18 || hour < 8);
  return { night, dusk, sky: night ? "#1b2a4a" : dusk ? "#e9a46a" : "#8ec5ff" };
}

// The town outside, the same every time: [x, width, height (0..1 of what the look allows)].
const mix = n => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return (n ^ (n >>> 15)) >>> 0; };
let TOWN = [], TOWN_W = 0;
function town() {
  if (TOWN_W === W) return TOWN;
  TOWN = []; TOWN_W = W;
  for (let x = -12, n = 0; x < W; n++) {
    const r = mix(n + 1);
    const bw = 16 + r % 22;
    TOWN.push([x, bw, ((r >>> 8) % 100) / 100, r]);
    x += bw + (r >>> 20) % 3;
  }
  return TOWN;
}

/**
 * What you see through a pane at room x `x0`, `pw` × `ph`: the sky, the sun or moon, and the town.
 * How much town depends on how high up you are: low roofs from the loft, the towers next door from
 * the office floor, and the whole skyline far below the penthouse.
 */
function outside(x0, pw, ph) {
  const { night, dusk, sky } = skyNow();
  const el = div().absolute().left(0).top(0).w(pw).h(ph).overflow_hidden().bg(sky);
  if (dusk) el.child(box(0, ph * 0.55, pw, ph * 0.45, "#f2c27b"));
  if (night) for (let k = 0; k < 6; k++) {
    const r = hash(`star-${Math.round(x0)}-${k}`);
    el.child(box(r % pw, (r >> 8) % (ph * 0.6), 2, 2, "#ffffff"));
  } else if (!dusk) el.child(box(pw * 0.12, ph * 0.18, 34, 10, "#ffffffcc").rounded_full())
    .child(box(pw * 0.62, ph * 0.36, 26, 8, "#ffffffaa").rounded_full());
  const sunX = W / 2 - 40 - x0;
  if (sunX > -20 && sunX < pw) el.child(box(sunX, dusk ? ph * 0.42 : ph * 0.1, 16, 16, night ? "#f1efe0" : dusk ? "#ff9d5c" : "#fff3b0").rounded_full());
  const [low, high] = LOOK === "loft" ? [0.12, 0.38] : LOOK === "office" ? [0.45, 1.05] : [0.1, 0.48];
  const tones = night ? ["#101627", "#161d33"] : dusk ? ["#5a4352", "#6b4f58"] : LOOK === "office" ? ["#6f8fb3", "#84a3c4"] : ["#5f7fa6", "#7391b6"];
  for (const [bx, bw, part, r] of town()) {
    if (bx + bw < x0 || bx > x0 + pw) continue;
    const bh = Math.round(ph * (low + (high - low) * part));
    el.child(box(bx - x0, ph - bh, bw, bh, tones[r % 2]));
    // Lit windows at night, glints of glass by day.
    for (let k = 0; k < (LOOK === "loft" ? 1 : 3); k++) {
      const q = mix(r + k + 1), wx = 3 + q % Math.max(1, bw - 8), wy = 4 + (q >>> 9) % Math.max(1, bh - 8);
      if (wy < bh - 2) el.child(box(bx - x0 + wx, ph - bh + wy, 3, 3, night ? "#ffd97a" : "#ffffff44"));
    }
  }
  return el;
}

/** A window of the office you're in, at the wall block `w`. */
function windowPane(w) {
  const ww = w.x1 - w.x0, wh = w.y1 - w.y0;
  if (LOOK === "loft") {
    // A factory window: an arched steel frame with many small panes, on a stone sill.
    const f = 4, pw = ww - 2 * f, ph = wh - f;
    const glass = div().absolute().left(f).top(f).w(pw).h(ph).rounded_t(26).overflow_hidden().child(outside(w.x0 + f, pw, ph));
    for (let x = pw / 6; x < pw - 1; x += pw / 6) glass.child(box(x - 1, 0, 2, ph, "#26282c"));
    for (let y = ph / 4; y < ph - 1; y += ph / 4) glass.child(box(0, y - 1, pw, 2, "#26282c"));
    return [box(w.x0, w.y0, ww, wh, "#26282c").rounded_t(30).child(glass),
      box(w.x0 - 6, w.y1, ww + 12, 5, "#b9b0a2").rounded(1)];
  }
  if (LOOK === "penthouse") {
    // Glass from floor to ceiling in a slim dark frame, the skyline behind it.
    const f = 2, pw = ww - 2 * f, ph = wh - f;
    const glass = div().absolute().left(f).top(f).w(pw).h(ph).overflow_hidden().child(outside(w.x0 + f, pw, ph));
    for (let x = pw / 3; x < pw - 1; x += pw / 3) glass.child(box(x - 1, 0, 2, ph, "#1a1a1d"));
    glass.child(box(14, 0, 9, ph, "#ffffff14")).child(box(pw / 3 + 20, 0, 5, ph, "#ffffff10"));   // reflections
    return [box(w.x0, w.y0, ww, wh, "#1a1a1d").child(glass)];
  }
  // The office floor: an aluminium frame, two panes, and blinds let halfway down.
  const f = 4, pw = ww - 2 * f, ph = wh - 2 * f;
  const glass = div().absolute().left(f).top(f).w(pw).h(ph).overflow_hidden().child(outside(w.x0 + f, pw, ph));
  for (let y = 0; y < ph * 0.42; y += 4) glass.child(box(0, y, pw, 3, "#e9e6dc")).child(box(0, y + 3, pw, 1, "#bdb9ad"));
  glass.child(box(pw / 2 - 2, 0, 4, ph, "#5b626d"));
  return [box(w.x0, w.y0, ww, wh, "#5b626d").rounded(2).child(glass),
    box(w.x0 - 4, w.y1, ww + 8, 4, "#878e98").rounded(1)];
}

/** What the building adds to its back wall, behind the windows: `wall` is the wall's style. */
function wallDetail(wall) {
  const wins = windowsNow(), inWindow = x => wins.some(w => x > w.x0 && x < w.x1);
  const parts = [];
  if (LOOK === "loft") {
    // Brick, whatever colour it is painted, and a duct along the ceiling.
    const line = darker(wall.base, 0.2);
    for (let row = 0; row * 12 < WALL - 5; row++) {
      parts.push(box(0, row * 12, W, 1, line));
      for (let x = row % 2 ? 16 : 0; x < W; x += 32) if (!inWindow(x)) parts.push(box(x, row * 12, 1, 12, line));
    }
    parts.push(box(0, 0, W, 6, "#8d9299"), box(0, 6, W, 1, "#5f646b"));
    for (let x = 70; x < W; x += 140) parts.push(box(x, 0, 5, 7, "#6f747b"));
  } else if (LOOK === "office") {
    // A tiled ceiling with strip lights, and the lift everyone comes up in.
    parts.push(box(0, 0, W, 10, "#dedcd4"), box(0, 10, W, 1, "#00000040"));
    for (let x = 60; x < W; x += 60) parts.push(box(x, 0, 1, 10, "#c2c0b8"));
    for (let x = 98; x < W; x += 240) parts.push(box(x, 3, 44, 5, "#fffbe0").rounded(1));
    const l = LIFT(), lw = l.x1 - l.x0, lh = l.y1 - l.y0;
    parts.push(
      box(l.x0 + lw / 2 - 13, l.y0 - 12, 26, 11, "#15171c").rounded(2).flex().items_center().justify_center()
        .font_family("Menlo").text_size(7.5).font_bold().text_color("#ffb347").child("12"),
      box(l.x0, l.y0, lw, lh, "#3d4148").rounded_t(2),
      box(l.x0 + 4, l.y0 + 4, lw / 2 - 5, lh - 4, "#aeb4bc"), box(l.x0 + lw / 2 + 1, l.y0 + 4, lw / 2 - 5, lh - 4, "#a2a8b0"),
      box(l.x1 + 4, l.y0 + 30, 5, 10, "#d3d6db").rounded(1), box(l.x1 + 5.5, l.y0 + 32, 2, 2, "#ffb347").rounded_full());
  } else if (LOOK === "penthouse") {
    // Panelling between the glass, over a brass rail.
    const line = darker(wall.base, 0.22);
    for (let x = 22; x < W; x += 22) if (!inWindow(x)) parts.push(box(x, 0, 1, WALL - 5, line));
    parts.push(box(0, 0, W, 3, "#b8954a"));
  }
  return parts;
}

/** What the building adds to its floor, flat under everything. */
function floorDetail(h) {
  if (LOOK !== "penthouse") return [];
  // A brass inlay around the room.
  const m = 10, c = "#b8954a99";
  return [box(m, WALL + m, W - 2 * m, 2, c), box(m, h - m - 2, W - 2 * m, 2, c), box(m, WALL + m, 2, h - WALL - 2 * m, c), box(W - m - 2, WALL + m, 2, h - WALL - 2 * m, c)];
}

/** The garage: a breeze-block wall, a roll-up door, a bare bulb and a stained concrete floor. */
function garage(h) {
  const parts = [box(0, 0, W, WALL, "#6d6a64")];
  for (let row = 0; row * 16 < WALL; row++) {
    parts.push(box(0, row * 16, W, 1, "#5d5a55"));
    for (let x = row % 2 ? 0 : 24; x < W; x += 48) parts.push(box(x, row * 16, 1, 16, "#5d5a55"));
  }
  const d = GARAGE_DOOR();
  const door = box(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0, "#8a8d91").border(3).border_color("#55585c");
  for (let y = 10; y < d.y1 - d.y0; y += 10) door.child(box(0, y, d.x1 - d.x0 - 6, 2, "#74777b"));
  door.child(box((d.x1 - d.x0) / 2 - 14, d.y1 - d.y0 - 16, 28, 5, "#3e4145").rounded(2));   // the handle
  parts.push(door, box(0, WALL - 5, W, 5, "#4d4a46"));
  // A bare bulb on its wire.
  parts.push(box(420, 0, 2, 30, "#2b2b2b"), box(414, 30, 14, 16, "#ffe7a3").rounded_full());
  parts.push(...floorPattern("concrete", 0, WALL, W, h - WALL));
  for (const [x, y, w, hh] of [[700, 300, 70, 30], [900, 470, 50, 22], [330, 520, 60, 24]])
    parts.push(box(x, y, w, hh, "#4b4d4f").rounded_full());                                  // oil stains
  return parts;
}

function walls(h, office) {
  if (LOOK === "garage") return garage(h);
  const wall = WALL_STYLES[office?.wall] ?? WALL_STYLES.navy;
  return [
    box(0, 0, W, WALL, wall.base),
    ...wallDetail(wall),
    box(0, WALL - 5, W, 5, LOOK === "penthouse" ? "#b8954a" : wall.trim),
    ...windowsNow().flatMap(windowPane),
    ...floorPattern(office?.floor, 0, WALL, W, h - WALL),
    ...floorDetail(h),
  ];
}

/** A swatch of a floor or wall style, for the shop. */
export function stylePreview(item) {
  if (item.kind === "wall") {
    const s = WALL_STYLES[item.style];
    return div().relative().w(72).h(56).rounded(3).overflow_hidden()
      .children([box(0, 0, 72, 46, s.base), box(0, 44, 72, 4, s.trim), box(0, 48, 72, 8, FLOOR_STYLES.wood.base)]);
  }
  return div().relative().w(72).h(56).rounded(3).overflow_hidden().children(floorPattern(item.style, 0, 0, 72, 56));
}

// The room is only drawn while it is on screen. When it comes back after a gap, nobody has a
// previous position to animate from, so a person still on their way is first drawn where they
// are now, and sent on to their target on the next tick.
let lastDrawn = 0;
const drawn = new Set();

/**
 * The room. `opts`: deskOf(address) → index, nameOf(agent), earnedOf(agent) → text,
 * statusOf(agent) → label, onAgent(agent), onEmpty(), itemsOf(desk) → { item: count },
 * bonusOf(desk) → 0.15 for +15%, while placing a desk item placing: { name, fits(desk), place(desk, cx) },
 * inert (true: clicks on people and desks do nothing), office: { floor, wall } (styles; not in the garage), and the furniture
 * floor: { placed, arranging, active (placing or dragging: follow the pointer), ghost: { item, x, y, ok }, drag: { uid }, onMove(x, y, cx),
 *          onDrop(x, y, cx), onGrab(piece, x, y, cx), onStore(piece, cx) }.
 */
export function room(list, t, opts) {
  const now = Date.now();
  const size = roomSize(list.length);
  const fl = opts.floor ?? { placed: [] };
  const dragging = fl.drag?.uid;
  const placed = fl.placed.filter(o => o.uid !== dragging);
  SPOTS = spotsFor(placed);
  OBSTACLES = [
    ...placed.filter(o => FURNITURE[o.item] && !FURNITURE[o.item].floor && !FURNITURE[o.item].wall)
      .map(o => { const fp = footprint(o.item, o.x, o.y); return { x0: fp.x0 - 12, x1: fp.x1 + 12, y0: fp.y0 - 4, y1: fp.y1 + 6 }; }),
    // The tables with their chairs.
    ...Array.from({ length: size.tables }, (_, k) => {
      const tb = tableAt(k);
      return { x0: tb.x - 6, x1: tb.x + TABLE_W + 6, y0: tb.y - 24, y1: tb.y + 70 };
    }),
  ];
  // Someone whose spot was moved or put away goes and finds another.
  for (const p of people.values()) if (p.spot && !SPOTS.some(s => s.id === p.spot)) { p.spot = null; p.next = now; }
  update(list, opts.deskOf, now);
  if (now - lastDrawn > 1600) drawn.clear();
  lastDrawn = now;

  // Who is chatting: people who have arrived at spots of the same circle, two or more.
  const groups = new Map();
  for (const a of list) {
    const p = people.get(a.address);
    if (!p?.spot || moving(p, now)) continue;
    const g = SPOTS.find(s => s.id === p.spot)?.group;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(a.address);
  }
  const chat = new Map();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    // Two talk at a time, taking turns; the others listen. The pair changes every 14 s.
    members.sort();
    const k = Math.floor(now / 14000) % members.length;
    chat.set(members[k], { first: true });
    chat.set(members[(k + 1) % members.length], { first: false });
  }

  const byDesk = new Map(list.map(a => [opts.deskOf(a.address), a]));
  const layers = [];
  for (let k = 0; k < size.tables; k++) layers.push(...table(k, byDesk, now, opts));
  // Which spots of each piece are in use: someone has arrived there.
  const use = new Map();
  for (const p of people.values()) {
    if (!p.spot || moving(p, now)) continue;
    const s = SPOTS.find(s => s.id === p.spot);
    if (!s) continue;
    if (!use.has(s.group)) use.set(s.group, new Set());
    use.get(s.group).add(Number(p.spot.split("-").pop()));
  }
  for (const o of placed) {
    const f = FURNITURE[o.item];
    if (!f) continue;
    layers.push(...f.draw(o.x, o.y, o.uid, use.get(o.uid)));
    // Arranging: grab a piece to move it; ✕ puts it in storage.
    if (fl.arranging) layers.push([1e6, [
      div().id(`floor-hit-${o.uid}`).absolute().left(o.x - f.w / 2 - 4).top(o.y - f.h - 4).w(f.w + 8).h(f.h + 8)
        .rounded(6).border(1).border_color("#ffffff40").cursor_grab().tooltip("Drag to move")
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          const l = e.local_position ?? { x: f.w / 2 + 4, y: f.h + 4 };   // where on the piece it was grabbed
          fl.onGrab(o, o.x - f.w / 2 - 4 + l.x, o.y - f.h - 4 + l.y, cx);
        }),
      div().id(`floor-store-${o.uid}`).absolute().left(o.x + f.w / 2 - 8).top(o.y - f.h - 12).size(18).rounded_full()
        .bg("#1e1e2e").border(1).border_color("#ffffff60").flex().items_center().justify_center()
        .text_size(10).text_color("#f3e9dc").cursor_pointer().tooltip("Put in storage")
        .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); fl.onStore(o, cx); }).child("✕"),
    ]]);
  }
  // The piece being placed or dragged: see-through, over a green (fits) or red outline.
  if (fl.ghost) {
    const { item, x, y, ok } = fl.ghost, f = FURNITURE[item];
    if (f) layers.push([2e6, [
      (f.wall ? box(x - f.w / 2 - 3, y - f.h - 3, f.w + 6, f.h + 6, ok ? "#a6e3a133" : "#f38ba833")
        : box(x - f.w / 2, y - f.d, f.w, f.d, ok ? "#a6e3a133" : "#f38ba833"))
        .rounded(4).border(2).border_color(ok ? "#a6e3a1" : "#f38ba8"),
      div().absolute().left(0).top(0).size_full().opacity(0.65).children(f.draw(x, y).flatMap(l => l[1])),
    ]]);
  }

  // Everything sorted back to front: tables, people, chairs; names and click targets on top.
  for (const a of list) {
    const p = people.get(a.address), walking = moving(p, now);
    let x = p.tx, y = p.ty, ease = p.ease;
    if (walking && !drawn.has(a.address)) {
      ({ x, y } = posAt(p, now));
      ease = 1;
      p.ease = p.arrive - now;   // the rest of the walk, from the next tick
    }
    drawn.add(a.address);
    layers.push([y, [person(a, p, t, now, chat.get(a.address), opts.inert ? null : opts.onAgent,
      `${opts.nameOf(a)} · ${opts.statusOf(a)}\nClick to go to this agent`,
      { x, y, walking, ease, seated: atDesk(a.status), act: actOf(p, use) })]]);
  }
  layers.sort((m, n) => m[0] - n[0]);

  const el = div().id("office-room").relative().w(size.w).h(size.h).flex_none().rounded(12).overflow_hidden()
    .children([...walls(size.h, opts.office), ...layers.flatMap(l => l[1])]);
  // While placing or arranging, the room follows the pointer (in room coordinates).
  if (!fl.active) return el;
  return el
    .when(!fl.drag, e => e.cursor_pointer()
      .on_mouse_down("left", (ev, cx) => { if (ev.local_position) fl.onDrop(ev.local_position.x, ev.local_position.y, cx); }))
    .on_window_mouse_move((ev, cx) => fl.onMove(ev.local_position.x, ev.local_position.y, cx))
    .when(Boolean(fl.drag), e => e.on_window_mouse_up("left", (ev, cx) =>
      fl.onDrop(ev.local_position?.x ?? -1, ev.local_position?.y ?? -1, cx)));
}
