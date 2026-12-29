// Knows, for every position a level can reach, how many moves are left to the end.
// It works backwards from the finished positions once when a level starts, so asking
// "can this still be finished?" or "what next?" is instant afterwards.
import { DIRS, type Dir, type Puzzle } from './engine';

/** One straight run of pushes: the crate's cells from where it stands to where it should go. */
export interface Hint { dir: Dir; cells: number[] }

export class Guide {
  private n = 0;                    // floor squares
  private at: Int16Array;           // board cell -> floor index, -1 for walls
  private left: Int16Array;         // moves left from each position, -1 when it can't be finished
  constructor(private p: Puzzle) {
    const { W, H } = p, floor: number[] = [], inside = p.inside();
    this.at = new Int16Array(W * H).fill(-1);
    inside.forEach((ok, i) => { if (ok) { this.at[i] = floor.length; floor.push(i); } });
    const n = this.n = floor.length, k = p.boxes.length;
    this.left = new Int16Array(n ** (k + 1)).fill(-1);
    // the four neighbours of every floor square, as floor indexes
    const steps = Object.values(DIRS).map(([dx, dy]) => floor.map(c => {
      const x = c % W + dx, y = Math.floor(c / W) + dy;
      return x < 0 || y < 0 || x >= W || y >= H ? -1 : this.at[y * W + x];
    }));
    let edge: number[] = [];
    const goals = [...p.goals].map(c => this.at[c]).sort((a, b) => a - b);
    // finished positions: every way to fill the pads, with the robot on any free square
    const fill = (from: number, chosen: number[]) => {
      if (chosen.length === k) {
        for (let r = 0; r < n; r++) if (!chosen.includes(r)) { const s = this.key(r, chosen); this.left[s] = 0; edge.push(s); }
        return;
      }
      for (let i = from; i < goals.length; i++) fill(i + 1, [...chosen, goals[i]]);
    };
    fill(0, []);
    const boxes: number[] = Array(k), moved: number[] = Array(k);
    for (let far = 1; edge.length; far++) {
      const next: number[] = [];
      const reach = (robot: number, bs: number[]) => { const s = this.key(robot, bs); if (this.left[s] < 0) { this.left[s] = far; next.push(s); } };
      for (const s of edge) {
        let v = s;
        for (let i = k - 1; i >= 0; i--) { boxes[i] = v % n; v = Math.floor(v / n); }
        const robot = v;
        for (let d = 0; d < 4; d++) {
          const back = steps[d ^ 1][robot];           // up/down and left/right are pairs
          if (back < 0 || boxes.includes(back)) continue;
          reach(back, boxes);                          // the robot walked here
          const ahead = steps[d][robot], b = ahead < 0 ? -1 : boxes.indexOf(ahead);
          if (b < 0) continue;
          for (let i = 0; i < k; i++) moved[i] = i === b ? robot : boxes[i];
          moved.sort((x, y) => x - y);
          reach(back, moved);                          // or it pushed that crate here
        }
      }
      edge = next;
    }
  }
  private key(robot: number, boxes: number[]) { let s = robot; for (const b of boxes) s = s * this.n + b; return s; }
  /** Fewest moves to the end from a position, or -1 if it can't be finished any more. */
  movesLeft(player = this.p.player, boxes = this.p.boxes): number {
    return this.left[this.key(this.at[player], boxes.map(b => this.at[b]).sort((a, b) => a - b))];
  }
  /** The next push on a shortest way to the end, carried on while it stays one straight run. */
  hint(): Hint | null {
    let player = this.p.player, boxes = [...this.p.boxes], todo = this.movesLeft();
    let out: Hint | null = null;
    while (todo > 0) {
      // when several moves are as good, keep going the way the hint already points
      const order = (Object.keys(DIRS) as Dir[]).sort((a, b) => Number(b === out?.dir) - Number(a === out?.dir));
      let went = false;
      for (const dir of order) {
        const [dx, dy] = DIRS[dir], to = player + dx + dy * this.p.W, b = boxes.indexOf(to), beyond = to + dx + dy * this.p.W;
        if (this.at[to] < 0 || (b >= 0 && (this.at[beyond] < 0 || boxes.includes(beyond)))) continue;
        const nb = b < 0 ? boxes : boxes.map((c, i) => (i === b ? beyond : c));
        if (this.movesLeft(to, nb) !== todo - 1) continue;
        if (out && (b < 0 || dir !== out.dir)) return out;
        if (b >= 0) { if (out) out.cells.push(beyond); else out = { dir, cells: [to, beyond] }; }
        player = to; boxes = nb; todo--; went = true;
        break;
      }
      if (!went) return out;
    }
    return out;
  }
}
