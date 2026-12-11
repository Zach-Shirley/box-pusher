import { describe, it, expect } from 'vitest';
import { Puzzle, solve } from '../src/engine';
import { LEVELS } from '../src/levels';

const tiny = { id: 0, par: 3, pushes: 1, rows: ['#####', '#@$.#', '#####'] };
describe('Box Pusher', () => {
  it('walking, pushing a box onto a goal wins', () => {
    const p = new Puzzle(tiny);
    expect(p.won).toBe(false);
    const r = p.move('right');
    expect(r.moved).toBe(true); expect(r.pushed).toBe(0);
    expect(p.won).toBe(true); expect(p.moves).toBe(1); expect(p.pushes).toBe(1);
  });
  it('walls and a second box block a push', () => {
    const p = new Puzzle({ id: 0, par: 1, pushes: 1, rows: ['######', '#@$$.#', '######'] });
    expect(p.move('right').moved).toBe(false);
    expect(p.move('up').moved).toBe(false);
    expect(p.moves).toBe(0);
  });
  it('undo and restart put everything back', () => {
    const p = new Puzzle(LEVELS[5]);
    const start = [p.player, ...p.boxes].join();
    for (const d of ['up', 'left', 'down', 'right', 'right'] as const) p.move(d);
    while (p.undo()) { /* all the way back */ }
    expect([p.player, ...p.boxes].join()).toBe(start);
    p.move('down'); p.move('left'); p.restart();
    expect([p.player, ...p.boxes].join()).toBe(start); expect(p.moves).toBe(0); expect(p.canUndo).toBe(false);
  });
  it('a box in a corner off the goals is reported stuck', () => {
    const p = new Puzzle({ id: 0, par: 9, pushes: 1, rows: ['#####', '#  .#', '# $@#', '#####'] });
    p.move('left');
    expect(p.stuckBoxes().length).toBe(1);
  });
  it('the walking path avoids boxes and walls', () => {
    const p = new Puzzle({ id: 0, par: 9, pushes: 1, rows: ['#####', '#@  #', '# $ #', '#  .#', '#####'] });
    const path = p.pathTo(3 * 5 + 1)!;
    expect(path.length).toBe(2);
    for (const d of path) p.move(d);
    expect(p.player).toBe(16); expect(p.pushes).toBe(0);
  });
  it('every level is solvable and its par is the true fewest moves', () => {
    expect(LEVELS.length).toBe(28);
    expect(new Set(LEVELS.map(l => l.id)).size).toBe(28);
    for (let i = 1; i < LEVELS.length; i++) expect(LEVELS[i].par).toBeGreaterThanOrEqual(LEVELS[i - 1].par);
    for (const [i, lv] of LEVELS.entries()) expect(solve(lv), `level ${i + 1}`).toBe(lv.par);
  }, 120000);
  it('stars: par = 3, within 1.5x = 2, else 1', () => {
    const p = new Puzzle(LEVELS[0]);
    expect(p.stars(LEVELS[0].par)).toBe(3); expect(p.stars(Math.floor(LEVELS[0].par * 1.5))).toBe(2); expect(p.stars(999)).toBe(1);
  });
});
describe('solution', () => {
  it('playing the solver path wins in exactly par moves', async () => {
    const { solution } = await import('../src/engine');
    for (const i of [0, 7, 15, 23]) {
      const p = new Puzzle(LEVELS[i]);
      for (const d of solution(LEVELS[i])!) p.move(d);
      expect(p.won).toBe(true); expect(p.moves).toBe(LEVELS[i].par);
    }
  });
});
