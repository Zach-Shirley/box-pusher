// Level generator for Box Pusher. Run: node scripts/gen-levels.mjs > levels.txt
// For a random room it starts from the solved position (every box on a goal) and searches
// backwards with "pull" moves to find the starting position that needs the most pushes.
// A forward breadth-first search then gives the fewest player moves (the level's par).
// Every level it prints is therefore solvable, and its par is exact.

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function makeRoom(r, W, H, blocks) {
  for (let tries = 0; tries < 200; tries++) {
    const g = [];
    for (let y = 0; y < H; y++) { g.push([]); for (let x = 0; x < W; x++) g[y].push(x === 0 || y === 0 || x === W - 1 || y === H - 1 ? '#' : ' '); }
    // cut the corners a little so rooms aren't plain rectangles
    for (const [cx, cy] of [[1, 1], [W - 2, 1], [1, H - 2], [W - 2, H - 2]]) if (r() < 0.45) g[cy][cx] = '#';
    for (let i = 0; i < blocks; i++) {
      const x = 1 + Math.floor(r() * (W - 2)), y = 1 + Math.floor(r() * (H - 2));
      g[y][x] = '#';
      if (r() < 0.35) { const [dx, dy] = DIRS[Math.floor(r() * 4)]; if (g[y + dy]?.[x + dx] === ' ') g[y + dy][x + dx] = '#'; }
    }
    const floor = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === ' ') floor.push(y * W + x);
    if (floor.length < 10) continue;
    // connected?
    const seen = new Set([floor[0]]), q = [floor[0]];
    while (q.length) { const c = q.pop(); for (const [dx, dy] of DIRS) { const n = c + dy * W + dx; if (g[Math.floor(n / W)][n % W] === ' ' && !seen.has(n)) { seen.add(n); q.push(n); } } }
    if (seen.size !== floor.length) continue;
    // no floor cell with 3 walls round it next to... keep simple: avoid dead-end corridors longer than 2
    return { g, floor };
  }
  return null;
}

function reach(W, isFloor, boxes, start) {
  const seen = new Set([start]), q = [start]; let min = start;
  while (q.length) { const c = q.pop(); if (c < min) min = c; for (const [dx, dy] of DIRS) { const n = c + dy * W + dx; if (isFloor(n) && !boxes.has(n) && !seen.has(n)) { seen.add(n); q.push(n); } } }
  return { seen, min };
}

function reverseFarthest(room, W, goals, limit = 400000) {
  const isFloor = i => room.floorSet.has(i);
  const key = (p, bs) => p + ':' + bs.join(',');
  const start = [];
  const bset = new Set(goals);
  const done = new Set();
  for (const f of room.floor) if (!bset.has(f)) { const r = reach(W, isFloor, bset, f); if (!done.has(r.min)) { done.add(r.min); start.push([r.min, [...goals].sort((a, b) => a - b)]); } }
  const seen = new Set(start.map(([p, b]) => key(p, b)));
  let frontier = start, depth = 0, last = start;
  while (frontier.length && seen.size < limit) {
    const next = [];
    for (const [p, bs] of frontier) {
      const boxes = new Set(bs), { seen: rs } = reach(W, isFloor, boxes, p);
      for (const c of rs) for (const [dx, dy] of DIRS) {
        const d = dy * W + dx, box = c + d, to = c - d;
        // pull: player at c with a box at c+d steps back to c-d, the box follows to c
        if (!boxes.has(box) || !isFloor(to) || boxes.has(to)) continue;
        const nb = bs.map(b => b === box ? c : b).sort((a, b) => a - b);
        const nbs = new Set(nb), r = reach(W, isFloor, nbs, to);
        const k = key(r.min, nb);
        if (seen.has(k)) continue;
        seen.add(k); next.push([r.min, nb, to]);
      }
    }
    if (!next.length) break;
    depth++; last = next; frontier = next;
  }
  // among the farthest states, prefer ones with no box still sitting on a goal
  const gs = new Set(goals);
  const pick = last.filter(([, bs]) => bs.every(b => !gs.has(b)));
  return { depth, states: pick.length ? pick : last };
}

/** Forward BFS on exact player position: fewest player moves to solve. */
export function solveMoves(W, floorSet, goals, boxes0, player0, limit = 3000000) {
  const gs = new Set(goals);
  const key = (p, bs) => p + ':' + bs.join(',');
  const startB = [...boxes0].sort((a, b) => a - b);
  const seen = new Map([[key(player0, startB), null]]);
  let frontier = [[player0, startB]], depth = 0;
  while (frontier.length && seen.size < limit) {
    const next = [];
    for (const [p, bs] of frontier) {
      if (bs.every(b => gs.has(b))) return depth;
      const boxes = new Set(bs);
      for (const [dx, dy] of DIRS) {
        const d = dy * W + dx, n = p + d;
        if (!floorSet.has(n)) continue;
        let nb = bs;
        if (boxes.has(n)) { const t = n + d; if (!floorSet.has(t) || boxes.has(t)) continue; nb = bs.map(b => b === n ? t : b).sort((a, b) => a - b); }
        const k = key(n, nb); if (seen.has(k)) continue; seen.set(k, 1); next.push([n, nb]);
      }
    }
    frontier = next; depth++;
  }
  return -1;
}

function render(W, H, g, goals, boxes, player) {
  const gs = new Set(goals), bs = new Set(boxes), rows = [];
  for (let y = 0; y < H; y++) {
    let s = '';
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (g[y][x] === '#') s += '#';
      else if (i === player) s += gs.has(i) ? '+' : '@';
      else if (bs.has(i)) s += gs.has(i) ? '*' : '$';
      else s += gs.has(i) ? '.' : ' ';
    }
    rows.push(s);
  }
  // trim rows/cols that are all wall
  return rows;
}

function gen(seed, W, H, nBoxes, blocks, tries) {
  const r = rng(seed);
  let best = null;
  for (let t = 0; t < tries; t++) {
    const room = makeRoom(r, W, H, blocks); if (!room) continue;
    room.floorSet = new Set(room.floor);
    // goals: avoid walls-on-two-sides corners only half the time
    const goals = [];
    while (goals.length < nBoxes) { const c = room.floor[Math.floor(r() * room.floor.length)]; if (!goals.includes(c)) goals.push(c); }
    const { depth, states } = reverseFarthest(room, W, goals);
    if (depth < nBoxes * 3) continue;
    const [pMin, bs] = states[Math.floor(r() * states.length)];
    // the player starts somewhere in that region: choose a reachable cell
    const { seen } = reach(W, i => room.floorSet.has(i), new Set(bs), pMin);
    const cells = [...seen]; const player = cells[Math.floor(r() * cells.length)];
    const moves = solveMoves(W, room.floorSet, goals, bs, player);
    if (moves < 0) continue;
    const score = depth * 3 + moves * 0.3;
    if (!best || score > best.score) best = { score, pushes: depth, moves, rows: render(W, H, room.g, goals, bs, player) };
  }
  return best;
}

const TIERS = [
  // [count, W, H, boxes, wall blocks, tries]
  [3, 6, 6, 1, 2, 40],
  [3, 7, 6, 2, 3, 40],
  [6, 7, 7, 2, 4, 50],
  [6, 8, 7, 3, 5, 40],
  [6, 8, 8, 3, 7, 30],
];
let seed = Number(process.argv[2] || 9001), n = 0;
const out = [];
for (const [count, W, H, nb, blocks, tries] of TIERS) {
  for (let i = 0; i < count; i++) {
    const lv = gen(seed++, W, H, nb, blocks, tries);
    if (!lv) { i--; continue; }
    n++;
    out.push({ rows: lv.rows, par: lv.moves, pushes: lv.pushes });
    process.stderr.write(`level ${n}: ${W}x${H} boxes ${nb} pushes ${lv.pushes} par ${lv.moves}\n`);
  }
}
console.log(JSON.stringify(out, null, 0).replace(/\},\{/g, '},\n{'));
