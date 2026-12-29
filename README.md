# Box Pusher

**Status: Finished (v1.1, December 2026).** Playable on desktop and phones, installable, plays offline.

A box-pushing puzzle game. Help a little robot push every crate onto a glowing pad in 28 warehouse puzzles. You can only push, never pull, so every move counts. Each level is checked solvable by a computer search, which also gives the par (the fewest possible moves) for three stars.

**Play:** https://zach-shirley.github.io/box-pusher/

![Box Pusher: a blue robot in a purple warehouse with orange crates and glowing pads](docs/screenshot.png)

## How to play

- The first four levels explain moving, pushing, Undo and Hint as you play; the full rules are behind How to play.
- Move the robot with the arrow keys or WASD. On a phone, swipe, or tap a floor square to walk there (tap a crate next to you to push it).
- Walk into a crate to push it. One crate at a time, and never pull.
- Get every crate onto a glowing pad to finish the level.
- A crate pushed into a corner can never come out. It turns red and a "stuck" note appears. Undo (Z, U or Backspace) or Restart (R).
- Hint (H) points at the next crate to push, from any position. If the level can no longer be finished, it takes you back to the last spot that still works. A solve with a hint earns up to ★★.
- A dead end that isn't a corner is flagged too, after six more moves, so there is time to spot it yourself.
- Finish in par moves for ★★★, or within 1.5× par (rounded down) for ★★.
- Finishing a level opens the next ones, and you can skip up to three levels ahead. Esc or P pauses.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5641
npm test
npm run build      # base "/"
BASE_PATH=/play/box-pusher/ npm run build   # or: npx vite build --base=/play/box-pusher/
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before passing `BASE_PATH`. When previewing a base-path build, pass the same `BASE_PATH` to `vite preview`.

## How it works

Vite and TypeScript with no runtime dependencies, drawn on a 2D canvas.

- `src/engine.ts` holds the rules: moving and pushing, undo history, restart, stars, stuck-corner detection, and the shortest walking path for tap-to-walk. It also has a breadth-first solver that finds the fewest-moves solution.
- `src/guide.ts` works backwards from the finished positions when a level starts, so it knows the fewest moves left from every position. Hints and dead-end warnings read from that table.
- `scripts/gen-levels.mjs` made 24 of the 28 levels; the first four are hand-made warm-ups.
  1. It builds a random little room and places goals in it.
  2. Starting from the solved position, it searches backwards with "pull" moves to find the start that needs the most pushes.
  3. A forward search then gives the exact par.
  4. Levels are sorted by crates and pushes, from 1 crate up to 3.
- The robot and crates slide between squares, and pads glow. A crate turns teal on a pad and red when it's stuck.

All music and sound effects are synthesised in code with Web Audio (`src/audio.ts`): a calm original marimba-and-pad tune in D major, plus footsteps, crate scrapes and chimes. The live site is built and published to GitHub Pages by `.github/workflows/pages.yml` (tests, then a build with base path `/box-pusher/`). `build/pwa-plugin.ts` writes a service worker that precaches the build relative to its own scope.

## Verification

- `npm test` (12 tests):
  - pushing onto a goal wins;
  - walls and a second crate block a push;
  - undo and restart;
  - corner-stuck detection;
  - tap-to-walk paths avoid crates;
  - all 28 levels re-solved with par equal to the true fewest moves;
  - stars;
  - playing the solver's path wins in exactly par moves;
  - on all 28 levels the guide agrees with par and following hints wins in par;
  - a hint for a straight run of pushes, dead ends away from corners, and undo making a level finishable again.
- Headless Chromium (Playwright):
  - how-to, menu, play and level select at 1280×720, 390×844 and 844×390;
  - level 1 solved with real arrow keys in par (★★★, saved), and Enter goes to the next level;
  - undo and restart;
  - pause;
  - on phones, level 1 solved by real swipes, and tap-to-walk;
  - the service worker registers;
  - no console errors.
- A separate AI play-test of the live game solved the original 24 levels in par, by keys and by taps.
  - It found that an undo pressed within about 0.4 s of the winning push still counted the level as solved. Fixed in v1.1: input is locked while the winning push plays out.
  - It found that fast key presses were dropped beyond 3 queued moves. Fixed in v1.1: a whole 14-move solution typed at 0 ms spacing now plays out in full.
  - Also fixed: moves typed before a pause no longer run on resume; ★★ now means at most 1.5× par, rounded down; a perfect clear offers "Play again"; the level banner sits higher in landscape.
- Not tested: real phones and how the music sounds on phone speakers.

## Known limitations

- 28 fixed levels. Best moves per level are stored per device (localStorage).

## Story

Part of Foundry's Arcade Classics set: quick, original takes on well-known genres for the Foundry Arcade, a hub of browser games aimed at roughly 11 to 13 year olds. Box-pushing puzzles are a familiar genre. This game's own pieces are the robot-and-glowing-pads look, the computer-generated levels with exact par, tap-to-walk, the stuck-crate warning, and the music.

## AI assistance and Zach's role

Claude Code (Anthropic) wrote the code, art, level generator, synthesised audio and tests. Zach Shirley chose to build a quick set of original genre games for his arcade, set the rules for originality and publication, and owns the project.

## Attribution

- No third-party assets. Fonts come from the visitor's own system. The levels were generated for this game.

## License

All rights reserved; source is public to read.
