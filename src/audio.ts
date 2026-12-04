// All sound is synthesised with Web Audio: no audio files.
// Music: an original, calm marimba-and-pad tune in D major.

let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode, verb: ConvolverNode;
const KEY = 'box-pusher';
const prefs = { music: localStorage.getItem(`${KEY}.music`) !== '0', sfx: localStorage.getItem(`${KEY}.sfx`) !== '0' };
const MUSIC_VOL = 0.32;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination);
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.5, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
  verb.buffer = buf;
  const wet = ctx.createGain(); wet.gain.value = 0.4; verb.connect(wet).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.8 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? MUSIC_VOL : 0; musicBus.connect(master); musicBus.connect(verb);
  return ctx;
}
export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
  if (c && !timer) startMusic();
}
export const getPrefs = () => ({ ...prefs });
export function setMusic(on: boolean) {
  prefs.music = on; localStorage.setItem(`${KEY}.music`, on ? '1' : '0');
  if (ctx) musicBus.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ctx.currentTime, 0.1);
}
export function setSfx(on: boolean) {
  prefs.sfx = on; localStorage.setItem(`${KEY}.sfx`, on ? '1' : '0');
  if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05);
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
function tone(bus: AudioNode, t: number, f: number, vol: number, dur: number, type: OscillatorType = 'sine', f2?: number) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
// music-box tine: sine plus a bright, fast-decaying overtone
function tine(bus: AudioNode, t: number, f: number, vol: number) {
  tone(bus, t, f, vol, 1.4, 'sine');
  tone(bus, t, f * 4.02, vol * 0.25, 0.25, 'sine');
}
function noiseHit(t: number, vol: number, dur: number, freq: number) {
  const c = ctx!;
  const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource(); n.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(sfxBus); n.start(t);
}


export type Sfx = 'step' | 'push' | 'goal' | 'off' | 'undo' | 'bump' | 'win' | 'click' | 'stuck';
export function sfx(kind: Sfx, x = 0) {
  const c = ensure(); if (!c || !prefs.sfx) return;
  const t = c.currentTime + 0.005;
  switch (kind) {
    case 'step': tone(sfxBus, t, 180 + (x % 2) * 30, 0.03, 0.05, 'triangle'); break;
    case 'push': noiseHit(t, 0.05, 0.09, 380); tone(sfxBus, t, 110, 0.05, 0.1, 'triangle', 80); break;
    case 'goal': [74, 78, 81].forEach((m, i) => tine(sfxBus, t + i * 0.05, mtof(m + x), 0.06)); break;
    case 'off': tone(sfxBus, t, mtof(69), 0.04, 0.15, 'triangle', mtof(62)); break;
    case 'undo': tone(sfxBus, t, mtof(79), 0.03, 0.08, 'sine', mtof(72)); break;
    case 'bump': tone(sfxBus, t, 90, 0.05, 0.08, 'square', 70); break;
    case 'stuck': tone(sfxBus, t, mtof(58), 0.05, 0.25, 'triangle'); tone(sfxBus, t + 0.18, mtof(55), 0.05, 0.3, 'triangle'); break;
    case 'win': [74, 78, 81, 86, 90].forEach((m, i) => tine(sfxBus, t + i * 0.09, mtof(m), 0.07)); break;
    case 'click': tone(sfxBus, t, mtof(84), 0.04, 0.06, 'square'); break;
  }
}

// ---- music: D major, eighth notes at 92 BPM ----
let timer = 0, step = 0, next = 0, playing = false;
const BPM = 92;
export function setPlaying(on: boolean) { playing = on; }
function marimba(t: number, f: number, vol: number) { tone(musicBus, t, f, vol, 0.5, 'sine'); tone(musicBus, t, f * 3.9, vol * 0.18, 0.08, 'sine'); }
function pad(t: number, f: number, vol: number, dur: number) {
  const c = ctx!, o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
  o.type = 'triangle'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 900;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(lp).connect(g).connect(musicBus); o.start(t); o.stop(t + dur + 0.05);
}
// D – Bm – G – A
const CHORDS = [[50, 54, 57], [47, 50, 54], [43, 47, 50], [45, 49, 52]];
const ARP = [0, 1, 2, 1, 2, 3, 2, 1];
const MEL = [[74, -1, 76, 78, -1, 76, 74, -1], [71, -1, 74, -1, 78, -1, 76, 74], [71, -1, 67, -1, 71, 74, -1, 71], [73, -1, 76, -1, 81, -1, 79, 76]];
function scheduleStep(t: number, s: number) {
  const bar = Math.floor(s / 8) % 4, pos = s % 8, cyc = Math.floor(s / 32);
  const ch = CHORDS[bar];
  if (pos === 0) { pad(t, mtof(ch[0]), 0.03, 2.6); pad(t, mtof(ch[1] + 12), 0.02, 2.6); tone(musicBus, t, mtof(ch[0] - 12), 0.07, 0.9, 'sine'); }
  const a = ARP[pos], n = a === 3 ? ch[0] + 12 : ch[a];
  marimba(t, mtof(n + 12), 0.03);
  const m = MEL[bar][pos];
  if (m > 0 && (playing ? cyc % 2 === 0 : cyc % 4 === 1)) marimba(t, mtof(m), 0.045);
}
function startMusic() {
  const c = ctx!;
  next = c.currentTime + 0.1;
  timer = window.setInterval(() => {
    if (c.state !== 'running') return;
    while (next < c.currentTime + 0.25) { scheduleStep(next, step++); next += 60 / BPM / 2; }
  }, 40);
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else { ctx.resume(); next = ctx.currentTime + 0.1; }
});
