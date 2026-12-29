import './style.css';
import { DIRS, Puzzle, solution, type Dir } from './engine';
import { Guide, type Hint } from './guide';
import { LEVELS } from './levels';
import { getPrefs, setMusic, setPlaying, setSfx, sfx, unlock } from './audio';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('scene');
const g = cv.getContext('2d')!;
const KEY = 'box-pusher';
const store = {
  get best(): number[] { try { const v = JSON.parse(localStorage.getItem(`${KEY}.best`) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } },
  set best(v: number[]) { localStorage.setItem(`${KEY}.best`, JSON.stringify(v)); },
  /** ids of levels whose best was made with a hint: those show two stars at most */
  get hinted(): number[] { try { const v = JSON.parse(localStorage.getItem(`${KEY}.hinted`) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } },
  set hinted(v: number[]) { localStorage.setItem(`${KEY}.hinted`, JSON.stringify(v)); },
};
const SKIP = 3;   // how many unsolved levels ahead are open
const bestOf = (i: number) => store.best[LEVELS[i].id] || 0;
const helped = (i: number) => store.hinted.includes(LEVELS[i].id);
const starsOf = (i: number) => bestOf(i) ? Math.min(helped(i) ? 2 : 3, new Puzzle(LEVELS[i]).stars(bestOf(i))) : 0;
const solvedCount = () => LEVELS.filter((_, i) => bestOf(i)).length;
// the warm-ups (ids 24 and up) came later: someone who already solved puzzles isn't sent back to them
const pending = (i: number) => !bestOf(i) && !(LEVELS[i].id >= 24 && store.best.slice(0, 24).some(Boolean));
const isOpen = (i: number) => !pending(i) || LEVELS.slice(0, i).filter((_, j) => pending(j)).length < SKIP;

type State = 'menu' | 'play' | 'paused' | 'won';
let state = 'menu' as State;
let levelIdx = 0;
let pz = new Puzzle(LEVELS[0]);
let inside: boolean[] = pz.inside();
let guide = new Guide(pz);
let hint: Hint | null = null;    // the push being pointed at, until it's made or the crates move some other way
let hinted = false;              // a hint was used this try, so it earns two stars at most
let lostAt = -1;                 // the move after which the level could no longer be finished
let rewind = 0;                  // > 0 while Hint is taking the player back to a spot that works
const LOST_AFTER = 6;            // moves to spot it yourself before the game says so
let W = 0, H = 0, dpr = 1, C = 40, ox = 0, oy = 0, clock = 0, last = performance.now();
// animation: robot and crates slide from their old cells
let anim = { t: 1, from: 0, boxFrom: -1, boxTo: -1 };
let facing: Dir = 'down';
let bumpT = 0;
const queue: Dir[] = [];
const QMAX = 30;   // moves typed ahead are kept, so fast key presses aren't lost
let winTimer = 0; // the winning push plays out briefly before the clear screen; input is locked meanwhile
const sparkles: { x: number; y: number; t: number; c: string }[] = [];

function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = `${W}px`; cv.style.height = `${H}px`;
  layout();
}
function layout() {
  const top = 70, bottom = 76;
  C = Math.floor(Math.min((W - 24) / pz.W, (H - top - bottom) / pz.H, 76));
  ox = Math.floor((W - C * pz.W) / 2); oy = Math.floor(top + (H - top - bottom - C * pz.H) / 2);
}
addEventListener('resize', resize); resize();

// ---------- drawing ----------
const cellXY = (i: number) => [ox + (i % pz.W) * C, oy + Math.floor(i / pz.W) * C] as const;
const ease = (t: number) => 1 - (1 - t) * (1 - t);
function lerpCell(a: number, b: number, t: number) { const [ax, ay] = cellXY(a), [bx, by] = cellXY(b); return [ax + (bx - ax) * t, ay + (by - ay) * t] as const; }
function drawCrate(x: number, y: number, onGoal: boolean, stuck: boolean) {
  const p = C * 0.08, s = C - p * 2;
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.roundRect(x + p + 3, y + p + 5, s, s, C * 0.12); g.fill();
  g.fillStyle = onGoal ? '#3fc9a8' : stuck ? '#c0566a' : '#e89a4a'; g.beginPath(); g.roundRect(x + p, y + p, s, s, C * 0.12); g.fill();
  g.fillStyle = onGoal ? '#7ef0c8' : stuck ? '#e07a8c' : '#f5b867'; g.beginPath(); g.roundRect(x + p * 2, y + p * 2, s - p * 2, s - p * 2, C * 0.08); g.fill();
  g.strokeStyle = onGoal ? '#2a9a80' : stuck ? '#94374a' : '#c97a30'; g.lineWidth = Math.max(2, C * 0.08); g.lineCap = 'round';
  g.beginPath(); g.moveTo(x + p * 3, y + p * 3); g.lineTo(x + C - p * 3, y + C - p * 3); g.moveTo(x + C - p * 3, y + p * 3); g.lineTo(x + p * 3, y + C - p * 3); g.stroke();
  if (onGoal) { g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(x + C * 0.5, y + C * 0.5, C * 0.1, 0, 7); g.fill(); }
}
function drawRobot(x: number, y: number) {
  const cx = x + C / 2, cy = y + C / 2 + Math.sin(clock * 5) * C * 0.02, r = C * 0.33;
  const [fx, fy] = facing === 'left' ? [-1, 0] : facing === 'right' ? [1, 0] : facing === 'up' ? [0, -1] : [0, 1];
  const bx = bumpT > 0 ? fx * Math.sin(bumpT * Math.PI) * C * 0.08 : 0, by = bumpT > 0 ? fy * Math.sin(bumpT * Math.PI) * C * 0.08 : 0;
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(cx, y + C * 0.86, r * 0.9, r * 0.3, 0, 0, 7); g.fill();
  g.save(); g.translate(bx, by);
  g.strokeStyle = '#9ad0ff'; g.lineWidth = Math.max(2, C * 0.05); g.beginPath(); g.moveTo(cx, cy - r); g.lineTo(cx, cy - r * 1.45); g.stroke();
  g.fillStyle = '#ff7aa8'; g.beginPath(); g.arc(cx, cy - r * 1.5, C * 0.07, 0, 7); g.fill();
  const grd = g.createRadialGradient(cx - r * 0.4, cy - r * 0.4, r * 0.2, cx, cy, r);
  grd.addColorStop(0, '#d6ecff'); grd.addColorStop(1, '#7ab8f0');
  g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
  // eyes look the way it's facing
  if (facing !== 'up') {
    g.fillStyle = '#1d1830';
    const ex = fx * r * 0.35, ey = fy * r * 0.25 - r * 0.1;
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(cx + ex + s * r * 0.32 * (fx ? 0.6 : 1), cy + ey, C * 0.05, C * 0.075, 0, 0, 7); g.fill(); }
  } else { g.fillStyle = '#5a92c8'; g.beginPath(); g.arc(cx, cy, r * 0.45, 0, 7); g.fill(); }
  g.restore();
}
/** Points at the crate to push next: a ring on it, an arrow to where it should go, and a dot where to stand. */
function drawHint(h: Hint) {
  const [dx, dy] = DIRS[h.dir], pulse = 0.5 + 0.5 * Math.sin(clock * 5);
  const mid = (i: number) => { const [x, y] = cellXY(i); return [x + C / 2, y + C / 2] as const; };
  const [ax, ay] = mid(h.cells[0]), [bx, by] = mid(h.cells[h.cells.length - 1]);
  const stand = h.cells[0] - dx - dy * pz.W;
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (pz.player !== stand) {
    const [sx, sy] = mid(stand);
    g.fillStyle = `rgba(255, 240, 160, ${0.45 + 0.4 * pulse})`; g.beginPath(); g.arc(sx, sy, C * 0.13, 0, 7); g.fill();
  }
  g.strokeStyle = `rgba(255, 240, 160, ${0.6 + 0.4 * pulse})`; g.lineWidth = Math.max(3, C * 0.08);
  g.beginPath(); g.roundRect(ax - C * 0.44, ay - C * 0.44, C * 0.88, C * 0.88, C * 0.14); g.stroke();
  const tip = C * 0.12, w = C * 0.2, ex = bx + dx * tip, ey = by + dy * tip;
  const line = () => { g.beginPath(); g.moveTo(ax + dx * C * 0.1, ay + dy * C * 0.1); g.lineTo(ex, ey); g.moveTo(ex - dx * w - dy * w, ey - dy * w - dx * w); g.lineTo(ex, ey); g.lineTo(ex - dx * w + dy * w, ey - dy * w + dx * w); g.stroke(); };
  g.strokeStyle = 'rgba(40, 24, 60, 0.75)'; g.lineWidth = Math.max(7, C * 0.19); line();
  g.strokeStyle = '#fff0a0'; g.lineWidth = Math.max(3, C * 0.09); line();
}
function draw() {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, '#2b2440'); grd.addColorStop(1, '#1a1428');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  // floor
  for (let i = 0; i < pz.W * pz.H; i++) {
    if (!inside[i]) continue;
    const [x, y] = cellXY(i), cx = i % pz.W, cy = Math.floor(i / pz.W);
    g.fillStyle = (cx + cy) % 2 ? '#4a3f68' : '#51456f'; g.fillRect(x, y, C + 0.5, C + 0.5);
  }
  // goals
  for (const gi of pz.goals) {
    const [x, y] = cellXY(gi), pulse = 0.5 + 0.5 * Math.sin(clock * 3 + gi);
    g.fillStyle = `rgba(126, 240, 200, ${0.16 + 0.12 * pulse})`; g.beginPath(); g.roundRect(x + C * 0.12, y + C * 0.12, C * 0.76, C * 0.76, C * 0.14); g.fill();
    g.strokeStyle = `rgba(126, 240, 200, ${0.6 + 0.3 * pulse})`; g.lineWidth = Math.max(2, C * 0.05); g.beginPath(); g.arc(x + C / 2, y + C / 2, C * 0.22, 0, 7); g.stroke();
  }
  // walls (only those touching the floor), drawn as raised blocks
  for (let i = 0; i < pz.W * pz.H; i++) {
    if (!pz.walls[i]) continue;
    const cx = i % pz.W, cy = Math.floor(i / pz.W);
    let near = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < pz.W && y < pz.H && inside[y * pz.W + x]) near = true; }
    if (!near) continue;
    const [x, y] = cellXY(i);
    const wallAt = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < pz.W && yy < pz.H && pz.walls[yy * pz.W + xx];
    // top face; a darker front face only where the wall meets floor below, so joined walls look like one block
    g.fillStyle = '#7a6aa8'; g.fillRect(x, y, C + 0.5, C + 0.5);
    if (!wallAt(cx, cy + 1)) { g.fillStyle = '#4b3f72'; g.fillRect(x, y + C * 0.72, C + 0.5, C * 0.28 + 0.5); }
    if (!wallAt(cx, cy - 1)) { g.fillStyle = '#9585c4'; g.fillRect(x, y, C + 0.5, C * 0.08); }
  }
  const t = ease(Math.min(1, anim.t));
  const stuck = new Set(pz.stuckBoxes());
  pz.boxes.forEach(b => {
    const [x, y] = b === anim.boxTo && anim.t < 1 ? lerpCell(anim.boxFrom, anim.boxTo, t) : cellXY(b);
    drawCrate(x, y, pz.goals.has(b) && !(b === anim.boxTo && anim.t < 1), stuck.has(b));
  });
  if (hint) drawHint(hint);
  const [rx, ry] = anim.t < 1 ? lerpCell(anim.from, pz.player, t) : cellXY(pz.player);
  drawRobot(rx, ry);
  for (const s of sparkles) {
    const a = Math.max(0, 1 - s.t);
    g.fillStyle = s.c.replace('A', String(a)); g.beginPath(); g.arc(s.x, s.y - s.t * C * 0.6, C * 0.06 * a + 1, 0, 7); g.fill();
  }
}

// ---------- loop ----------
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
  if (anim.t < 1) anim.t += dt / 0.11;
  if (bumpT > 0) bumpT = Math.max(0, bumpT - dt * 5);
  for (const s of sparkles) s.t += dt * 1.4;
  while (sparkles.length && sparkles[0].t >= 1) sparkles.shift();
  if (rewind > 0 && state === 'play' && (rewind -= dt) <= 0) stepBack();
  if (anim.t >= 1 && queue.length && state === 'play' && !rewind) doMove(queue.shift()!);
  draw();
  requestAnimationFrame(frame);
}

function doMove(d: Dir) {
  facing = d;
  const before = pz.onGoal;
  const r = pz.move(d);
  if (!r.moved) { bumpT = 1; sfx('bump'); queue.length = 0; return; }
  anim = { t: 0, from: r.from, boxFrom: r.pushed !== null ? r.to : -1, boxTo: r.boxTo ?? -1 };
  if (r.pushed !== null) {
    const after = pz.onGoal;
    if (after > before) { sfx('goal', after * 2); burst(r.boxTo!); }
    else if (after < before) sfx('off');
    else sfx('push');
    const st = pz.stuckBoxes();
    if (st.length && st.includes(r.boxTo!)) sfx('stuck');
    followHint(r.pushed!, r.boxTo!);
    if (lostAt < 0 && guide.movesLeft() < 0) lostAt = pz.moves;
  } else sfx('step', pz.moves);
  hud();
  if (r.won) { queue.length = 0; winTimer = window.setTimeout(win, 380); }
}
/** After a push: shorten the arrow if it was the hinted one, otherwise put the hint away. */
function followHint(box: number, to: number) {
  if (!hint) return;
  if (hint.cells[1] === to && pz.boxes[box] === to && pz.player === hint.cells[0]) hint.cells.shift(); else hint = null;
  if (hint && hint.cells.length < 2) hint = null;
}
/** Undo one move at a time, quickly, until the level can be finished again. */
function stepBack() {
  if (guide.movesLeft() < 0 && pz.undo()) { anim.t = 1; sfx('undo'); rewind = 0.06; }
  else rewind = 0;
  if (guide.movesLeft() >= 0) { rewind = 0; lostAt = -1; }
  hud();
}
function askHint() {
  if (state !== 'play' || winTimer || rewind || hint) return;
  queue.length = 0;
  if (guide.movesLeft() < 0) { rewind = 0.001; return; }
  hint = guide.hint(); hinted = true; sfx('click'); hud();
}
/** After an undo or a restart: the arrow may no longer fit, and the level may be fine again. */
function tookBack() {
  queue.length = 0; anim.t = 1; hint = null; if (guide.movesLeft() >= 0) lostAt = -1;
  sfx('undo'); hud();
}
function burst(cell: number) {
  const [x, y] = cellXY(cell);
  for (let i = 0; i < 10; i++) sparkles.push({ x: x + C * (0.2 + Math.random() * 0.6), y: y + C * (0.3 + Math.random() * 0.5), t: Math.random() * 0.3, c: 'rgba(160, 255, 220, A)' });
}
const coarse = matchMedia('(pointer: coarse)').matches;
const TIPS = [
  coarse ? 'Swipe to move. Go right to push the crate onto the ring' : 'Move with the arrow keys. Press → to push the crate onto the ring',
  coarse ? 'You can only push. Tap the floor to walk behind the crate.' : 'You can only push. Walk around to get behind the crate.',
  'Pushed it the wrong way? Undo takes back one move at a time.',
  'Stuck? Hint shows the next push.',
];
function hud() {
  $('h-level').textContent = W < 460 ? `Lv ${levelIdx + 1}` : `Level ${levelIdx + 1}`;
  $('h-moves').textContent = String(pz.moves);
  $('h-par').textContent = `par ${pz.def.par}`;
  $('h-crates').textContent = `${pz.onGoal}/${pz.boxes.length}`;
  $<HTMLButtonElement>('undo').disabled = !pz.canUndo;
  // a crate in a corner is flagged at once; other dead ends after a few more moves
  const corner = pz.stuckBoxes().length > 0, lost = corner || (lostAt >= 0 && pz.moves - lostAt >= LOST_AFTER);
  $('stuck').hidden = !lost;
  $('stuck').textContent = corner ? 'A crate is stuck in a corner. Undo!' : 'You can\'t finish from here. Hint takes you back.';
  $<HTMLButtonElement>('hint-btn').disabled = !!hint;
  $('hint-btn').classList.toggle('glow', lost);
  // the first two levels explain themselves
  const n = hint ? hint.cells.length - 1 : 0;
  const tip = hint ? `Push this crate ${hint.dir}${n > 1 ? ` ${n} squares` : ''}. A hint limits you to ★★.` : !bestOf(levelIdx) && TIPS[levelIdx];
  $('tip').hidden = !tip || state !== 'play' || winTimer > 0;
  if (tip) $('tip').textContent = tip;
}
function banner(text: string) { const b = $('banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }

// ---------- states ----------
function start(i: number) {
  clearTimeout(winTimer); winTimer = 0;
  levelIdx = i; pz = new Puzzle(LEVELS[i]); inside = pz.inside(); guide = new Guide(pz); layout();
  hint = null; hinted = false; lostAt = -1; rewind = 0;
  anim = { t: 1, from: pz.player, boxFrom: -1, boxTo: -1 }; facing = 'down'; queue.length = 0;
  state = 'play'; hideAll(); $('hud').hidden = false; $('tools').hidden = false;
  setPlaying(true); hud();
  banner(`Level ${i + 1}`);
  localStorage.setItem(`${KEY}.last`, String(i));
}
function win() {
  winTimer = 0;
  if (state !== 'play' || pz.onGoal !== pz.boxes.length) return;
  state = 'won'; setPlaying(false); sfx('win');
  const best = store.best, prev = bestOf(levelIdx);
  const id = LEVELS[levelIdx].id, moves = pz.moves, wasHelped = helped(levelIdx);
  const record = !prev || moves < prev;
  if (record) { best[id] = moves; store.best = best; }
  // a best keeps its hint mark until it is beaten, or matched without one
  if (record && hinted) store.hinted = [...new Set([...store.hinted, id])];
  else if (wasHelped && !hinted && moves <= prev) store.hinted = store.hinted.filter(x => x !== id);
  const s = Math.min(hinted ? 2 : 3, pz.stars());   // three stars are for working it out yourself
  $('end-title').textContent = levelIdx === LEVELS.length - 1 && solvedCount() === LEVELS.length ? 'Every level done!' : 'Level clear!';
  $('end-stars').innerHTML = '★'.repeat(s) + `<i style="color:rgba(255,255,255,.25);font-style:normal">${'★'.repeat(3 - s)}</i>`;
  $('end-text').textContent = `${pz.moves} moves (${pz.pushes} pushes). Par is ${pz.def.par}.` +
    (hinted && s === 2 ? ' Finish in par without a hint for ★★★.' : s === 3 ? ' Perfect: that\'s the fewest possible!' : ` Finish in ${s === 2 ? pz.def.par : Math.floor(pz.def.par * 1.5)} moves for ${s === 2 ? '★★★' : '★★'}.`) +
    (prev && record ? (hinted ? '' : ` New best (was ${prev}).`) : prev ? ` Your best is ${prev}.` : '');
  $('end-next').hidden = levelIdx >= LEVELS.length - 1;
  $('end-retry').textContent = s === 3 ? 'Play again' : hinted ? 'Try without a hint' : 'Try for fewer moves';
  $('tools').hidden = true; $('stuck').hidden = true; $('tip').hidden = true;
  show('end');
}
function pause() { if (state !== 'play' || winTimer) return; state = 'paused'; queue.length = 0; setPlaying(false); show('paused'); (document.activeElement as HTMLElement | null)?.blur(); }
function resume() { if (state !== 'paused') return; state = 'play'; hideAll(); setPlaying(true); }

const OVERLAYS = ['menu', 'levels', 'how', 'paused', 'end'];
function show(id: string) {
  for (const o of OVERLAYS) $(o).hidden = o !== id;
  $(id).querySelector<HTMLElement>('.btn.primary, .level:not(:disabled), .btn')?.focus({ preventScroll: true });
}
function hideAll() { for (const o of OVERLAYS) $(o).hidden = true; }

function syncToggles() { const p = getPrefs(); $('music-btn').setAttribute('aria-pressed', String(p.music)); $('sfx-btn').setAttribute('aria-pressed', String(p.sfx)); }
function nextLevel() { const i = LEVELS.findIndex((_, j) => pending(j)); return i < 0 ? Math.max(0, LEVELS.findIndex((_, j) => !bestOf(j))) : i; }
function openMenu() {
  state = 'menu'; setPlaying(false);
  $('hud').hidden = true; $('tools').hidden = true; $('stuck').hidden = true; $('tip').hidden = true;
  const n = solvedCount(), stars = LEVELS.reduce((a, _, i) => a + starsOf(i), 0);
  $('records').textContent = n ? `Solved ${n}/${LEVELS.length} · ${stars}/${LEVELS.length * 3} ★` : '';
  $('play').textContent = n ? (n === LEVELS.length ? 'Play again' : `Continue: level ${nextLevel() + 1}`) : 'Play';
  // a calm demo board behind the menu
  hint = null; rewind = 0;
  pz = new Puzzle(LEVELS[Math.min(nextLevel(), LEVELS.length - 1)]); inside = pz.inside(); layout();
  syncToggles(); show('menu');
}
function openLevels() {
  $('level-grid').innerHTML = LEVELS.map((lv, i) => {
    const open = isOpen(i), m = bestOf(i), s = starsOf(i);
    const boxes = lv.rows.join('').split('').filter(c => c === '$' || c === '*').length;
    return `<button class="level" type="button" data-i="${i}" ${open ? '' : 'disabled'}><b>${i + 1}</b><span>${boxes} crate${boxes > 1 ? 's' : ''}</span>${open ? `<span class="st">${'★'.repeat(s)}<i>${'★'.repeat(3 - s)}</i></span><em>${m ? `best ${m} · par ${lv.par}` : `par ${lv.par}`}</em>` : '<span class="lock">🔒</span>'}</button>`;
  }).join('');
  $('level-grid').querySelectorAll<HTMLButtonElement>('.level').forEach(b => b.addEventListener('click', () => { unlock(); sfx('click'); start(Number(b.dataset.i)); }));
  show('levels');
}

const click = (id: string, fn: () => void) => $(id).addEventListener('click', () => { unlock(); sfx('click'); fn(); });
click('play', () => start(solvedCount() === LEVELS.length ? 0 : nextLevel()));
click('levels-btn', openLevels);
click('levels-back', openMenu);
click('how-btn', () => show('how'));
click('how-close', openMenu);
click('pause', pause);
click('resume', resume);
click('to-levels', openLevels);
click('quit', openMenu);
click('end-next', () => start(Math.min(LEVELS.length - 1, levelIdx + 1)));
click('end-retry', () => start(levelIdx));
click('end-levels', openLevels);
click('music-btn', () => { setMusic(!getPrefs().music); syncToggles(); });
click('sfx-btn', () => { setSfx(!getPrefs().sfx); syncToggles(); });
$('undo').addEventListener('click', () => { unlock(); if (state === 'play' && !winTimer && !rewind && pz.undo()) tookBack(); });
$('reset').addEventListener('click', () => { unlock(); if (state === 'play' && !winTimer && !rewind && pz.moves) { pz.restart(); hinted = false; tookBack(); } });
$('hint-btn').addEventListener('click', () => { unlock(); askHint(); });

const KEYS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
addEventListener('keydown', e => {
  unlock();
  if (e.code === 'Escape' || e.code === 'KeyP') { if (state === 'play') return pause(); if (state === 'paused') return resume(); if (!$('how').hidden || !$('levels').hidden) return openMenu(); }
  if (state === 'play') {
    const d = KEYS[e.code];
    if (d) { e.preventDefault(); if (queue.length < QMAX && !winTimer) queue.push(d); return; }
    if (e.code === 'KeyZ' || e.code === 'KeyU' || e.code === 'Backspace') { e.preventDefault(); $('undo').click(); return; }
    if (e.code === 'KeyR') { $('reset').click(); return; }
    if (e.code === 'KeyH') { askHint(); return; }
  }
  if (state === 'won' && (e.code === 'Enter' || e.code === 'Space') && document.activeElement === document.body) { e.preventDefault(); $('end-next').hidden ? $('end-retry').click() : $('end-next').click(); }
});

// touch / mouse: swipe to move one step, tap a floor square to walk there, tap next to a crate to push it
let down: { x: number; y: number; t: number } | null = null;
cv.addEventListener('pointerdown', e => { unlock(); down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
cv.addEventListener('pointerup', e => {
  if (!down || state !== 'play') { down = null; return; }
  const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null;
  if (Math.hypot(dx, dy) > 24) {
    const d: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    if (queue.length < QMAX && !winTimer) queue.push(d);
    return;
  }
  const cx = Math.floor((e.clientX - ox) / C), cy = Math.floor((e.clientY - oy) / C);
  if (winTimer || cx < 0 || cy < 0 || cx >= pz.W || cy >= pz.H) return;
  const target = cy * pz.W + cx, px = pz.player % pz.W, py = Math.floor(pz.player / pz.W);
  // tapping a crate right next to you pushes it
  if (pz.boxAt(target) >= 0 && Math.abs(cx - px) + Math.abs(cy - py) === 1) { queue.push(cx > px ? 'right' : cx < px ? 'left' : cy > py ? 'down' : 'up'); return; }
  const path = pz.pathTo(target);
  if (path) { queue.length = 0; queue.push(...path); }
});
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});

(window as unknown as Record<string, unknown>).__box = { get state() { return state; }, get puzzle() { return pz; }, get layout() { return { C, ox, oy }; }, get hint() { return hint; }, movesLeft: () => guide.movesLeft(), start, solution: (i: number) => solution(LEVELS[i]) };

openMenu();
requestAnimationFrame(frame);
