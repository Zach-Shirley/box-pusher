// Box Pusher rules: walk around a little warehouse and push every box onto a goal.
// You can only push (never pull), one box at a time.
import type { LevelDef } from './levels';

export type Dir = 'up' | 'down' | 'left' | 'right';
export const DIRS: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export interface MoveResult { moved: boolean; pushed: number | null; from: number; to: number; boxTo?: number; won: boolean }

export class Puzzle {
  W: number; H: number;
  walls: boolean[] = [];
  goals = new Set<number>();
  boxes: number[] = [];
  player = 0;
  moves = 0;
  pushes = 0;
  private history: { player: number; boxes: number[]; moves: number; pushes: number }[] = [];
  private start: { player: number; boxes: number[] };
  constructor(public def: LevelDef) {
    this.H = def.rows.length; this.W = Math.max(...def.rows.map(r => r.length));
    for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) {
      const c = def.rows[y][x] ?? ' ', i = y * this.W + x;
      this.walls[i] = c === '#';
      if (c === '.' || c === '*' || c === '+') this.goals.add(i);
      if (c === '$' || c === '*') this.boxes.push(i);
      if (c === '@' || c === '+') this.player = i;
    }
    this.start = { player: this.player, boxes: [...this.boxes] };
  }
  /** Cells outside the walls (not reachable floor) are drawn as empty space. */
  inside(): boolean[] {
    const seen: boolean[] = Array(this.W * this.H).fill(false), q = [this.start.player];
    seen[this.start.player] = true;
    while (q.length) {
      const c = q.pop()!;
      for (const [dx, dy] of Object.values(DIRS)) {
        const x = c % this.W + dx, y = Math.floor(c / this.W) + dy, n = y * this.W + x;
        if (x < 0 || y < 0 || x >= this.W || y >= this.H || seen[n] || this.walls[n]) continue;
        seen[n] = true; q.push(n);
      }
    }
    return seen;
  }
  boxAt(i: number) { return this.boxes.indexOf(i); }
  get won() { return this.boxes.every(b => this.goals.has(b)); }
  get onGoal() { return this.boxes.filter(b => this.goals.has(b)).length; }
  move(dir: Dir): MoveResult {
    const [dx, dy] = DIRS[dir], from = this.player;
    const x = from % this.W + dx, y = Math.floor(from / this.W) + dy, to = y * this.W + x;
    const none: MoveResult = { moved: false, pushed: null, from, to: from, won: this.won };
    if (this.won || x < 0 || y < 0 || x >= this.W || y >= this.H || this.walls[to]) return none;
    const b = this.boxAt(to);
    if (b >= 0) {
      const bx = x + dx, by = y + dy, bt = by * this.W + bx;
      if (bx < 0 || by < 0 || bx >= this.W || by >= this.H || this.walls[bt] || this.boxAt(bt) >= 0) return none;
      this.snapshot();
      this.boxes[b] = bt; this.player = to; this.moves++; this.pushes++;
      return { moved: true, pushed: b, from, to, boxTo: bt, won: this.won };
    }
    this.snapshot();
    this.player = to; this.moves++;
    return { moved: true, pushed: null, from, to, won: this.won };
  }
  private snapshot() { this.history.push({ player: this.player, boxes: [...this.boxes], moves: this.moves, pushes: this.pushes }); if (this.history.length > 2000) this.history.shift(); }
  get canUndo() { return this.history.length > 0; }
  undo() {
    const h = this.history.pop(); if (!h) return false;
    this.player = h.player; this.boxes = h.boxes; this.moves = h.moves; this.pushes = h.pushes;
    return true;
  }
  restart() { this.player = this.start.player; this.boxes = [...this.start.boxes]; this.moves = 0; this.pushes = 0; this.history = []; }
  /** Stars: at or under par = 3, within 1.5× par = 2, otherwise 1. */
  stars(moves = this.moves) { return moves <= this.def.par ? 3 : moves <= Math.floor(this.def.par * 1.5) ? 2 : 1; }
  /** A box stuck in a corner that isn't a goal can never be moved again. */
  stuckBoxes(): number[] {
    const out: number[] = [];
    const wall = (x: number, y: number) => x < 0 || y < 0 || x >= this.W || y >= this.H || this.walls[y * this.W + x];
    for (const b of this.boxes) {
      if (this.goals.has(b)) continue;
      const x = b % this.W, y = Math.floor(b / this.W);
      const h = wall(x - 1, y) || wall(x + 1, y), v = wall(x, y - 1) || wall(x, y + 1);
      if (h && v) out.push(b);
    }
    return out;
  }
  /** Shortest walk (no pushing) from the player to a cell, as a list of directions; null if unreachable. */
  pathTo(target: number): Dir[] | null {
    if (target === this.player) return [];
    const prev = new Map<number, [number, Dir]>(), q = [this.player], seen = new Set([this.player]);
    while (q.length) {
      const c = q.shift()!;
      for (const [d, [dx, dy]] of Object.entries(DIRS) as [Dir, [number, number]][]) {
        const x = c % this.W + dx, y = Math.floor(c / this.W) + dy, n = y * this.W + x;
        if (x < 0 || y < 0 || x >= this.W || y >= this.H || this.walls[n] || this.boxAt(n) >= 0 || seen.has(n)) continue;
        seen.add(n); prev.set(n, [c, d]);
        if (n === target) {
          const path: Dir[] = []; let k = n;
          while (k !== this.player) { const [p, dd] = prev.get(k)!; path.unshift(dd); k = p; }
          return path;
        }
        q.push(n);
      }
    }
    return null;
  }
}

/** Fewest player moves to solve (breadth-first search). Returns -1 if unsolvable within the limit. */
export function solve(def: LevelDef, limit = 2_000_000): number {
  const p = new Puzzle(def), W = p.W;
  const floor = (i: number) => i >= 0 && i < p.walls.length && !p.walls[i];
  const key = (pl: number, bs: number[]) => pl + ':' + bs.join(',');
  const startB = [...p.boxes].sort((a, b) => a - b);
  const seen = new Set([key(p.player, startB)]);
  let frontier: [number, number[]][] = [[p.player, startB]], depth = 0;
  const steps = [1, -1, W, -W];
  while (frontier.length && seen.size < limit) {
    const next: [number, number[]][] = [];
    for (const [pl, bs] of frontier) {
      if (bs.every(b => p.goals.has(b))) return depth;
      const boxes = new Set(bs);
      for (const d of steps) {
        const n = pl + d; if (!floor(n)) continue;
        let nb = bs;
        if (boxes.has(n)) { const t = n + d; if (!floor(t) || boxes.has(t)) continue; nb = bs.map(b => b === n ? t : b).sort((a, b) => a - b); }
        const k = key(n, nb); if (seen.has(k)) continue; seen.add(k); next.push([n, nb]);
      }
    }
    frontier = next; depth++;
  }
  return -1;
}

/** The fewest-moves solution as a list of directions (used by the tests). */
export function solution(def: LevelDef, limit = 2_000_000): Dir[] | null {
  const p = new Puzzle(def), W = p.W;
  const floor = (i: number) => i >= 0 && i < p.walls.length && !p.walls[i];
  const key = (pl: number, bs: number[]) => pl + ':' + bs.join(',');
  const startB = [...p.boxes].sort((a, b) => a - b);
  const prev = new Map<string, [string, Dir] | null>([[key(p.player, startB), null]]);
  let frontier: [number, number[]][] = [[p.player, startB]];
  const steps: [number, Dir][] = [[1, 'right'], [-1, 'left'], [W, 'down'], [-W, 'up']];
  while (frontier.length && prev.size < limit) {
    const next: [number, number[]][] = [];
    for (const [pl, bs] of frontier) {
      const k0 = key(pl, bs);
      if (bs.every(b => p.goals.has(b))) {
        const out: Dir[] = []; let k: string = k0;
        for (let e = prev.get(k); e; e = prev.get(k)) { out.unshift(e[1]); k = e[0]; }
        return out;
      }
      const boxes = new Set(bs);
      for (const [d, dir] of steps) {
        const n = pl + d; if (!floor(n)) continue;
        let nb = bs;
        if (boxes.has(n)) { const t = n + d; if (!floor(t) || boxes.has(t)) continue; nb = bs.map(b => b === n ? t : b).sort((a, b) => a - b); }
        const k = key(n, nb); if (prev.has(k)) continue; prev.set(k, [k0, dir]); next.push([n, nb]);
      }
    }
    frontier = next;
  }
  return null;
}
