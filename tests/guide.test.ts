import { describe, it, expect } from 'vitest';
import { DIRS, Puzzle } from '../src/engine';
import { Guide } from '../src/guide';
import { LEVELS } from '../src/levels';

const level = (rows: string[]) => new Puzzle({ id: 0, par: 1, pushes: 0, rows });
describe('guide', () => {
  it('knows the par of every level, and following its hints wins in par', () => {
    for (const [i, lv] of LEVELS.entries()) {
      const p = new Puzzle(lv), g = new Guide(p);
      expect(g.movesLeft(), `level ${i + 1}`).toBe(lv.par);
      while (!p.won) {
        const h = g.hint()!, [dx, dy] = DIRS[h.dir];
        for (const d of p.pathTo(h.cells[0] - dx - dy * p.W)!) p.move(d);
        for (let k = 1; k < h.cells.length; k++) expect(p.move(h.dir).boxTo).toBe(h.cells[k]);
      }
      expect(p.moves, `level ${i + 1}`).toBe(lv.par);
    }
  });
  it('a straight run of pushes is one hint', () => {
    const p = level(['#######', '#@$  .#', '#######']);
    expect(new Guide(p).hint()).toEqual({ dir: 'right', cells: [9, 10, 11, 12] });
  });
  it('spots a dead end that is not a corner, and undo makes it fine again', () => {
    const p = level(['######', '#    #', '# $@ #', '#    #', '#   .#', '######']), g = new Guide(p);
    p.move('left');
    expect(p.stuckBoxes().length).toBe(0);
    expect(g.movesLeft()).toBe(-1); expect(g.hint()).toBeNull();
    p.undo();
    expect(g.movesLeft()).toBeGreaterThan(0);
  });
  it('a finished level has nothing left to hint', () => {
    const p = level(['#####', '#@$.#', '#####']), g = new Guide(p);
    p.move('right');
    expect(g.movesLeft()).toBe(0); expect(g.hint()).toBeNull();
  });
});
