// After Hours • Redline Fare. All instruments are synthesized here from the score.
// Rendering is an offline authoring step. No samples or synthesizer ship in the JS bundle.
import { spawnSync } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const rate = 48_000;
const beat = 60 / 96;
const bars = 64;
const frames = bars * 4 * beat * rate;
const music = new Float32Array(frames * 2);
const percussion = new Float32Array(music.length);
const tau = 2 * Math.PI;
let seed = 571;
function noise() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
}
function synth(at, seconds, note, level, pan, instrument, track = music) {
  const start = Math.round(at * beat * rate);
  const hz = 440 * 2 ** ((note - 69) / 12);
  const left = level * Math.sqrt((1 - pan) / 2);
  const right = level * Math.sqrt((1 + pan) / 2);
  for (let n = 0; n < seconds * rate; n++) {
    const t = n / rate;
    const sample = instrument(t, t * hz * tau) * Math.min(1, (seconds - t) * 40);
    const index = ((start + n) % frames) * 2;
    track[index] += sample * left;
    track[index + 1] += sample * right;
  }
}
const { sin, cos, exp, tanh } = Math;
function keys(t, x) {
  const tine = 1.41 * exp(-9 * t) * sin(x * 2.001) + 0.29 * exp(-6 * t) * cos(x * 6.976);
  const body = sin(x + tine) + 0.45 * sin(x * 1.0021 + 0.47 * tine);
  return tanh(0.8 * body) * (1 - exp(-630 * t)) * exp(-1.8 * t);
}
function bass(t, x) {
  const fundamental = sin(x - 0.46 * exp(-140 * t));
  const pluck = 0.27 * sin(2 * x) + 0.24 * sin(3 * x) + 0.09 * sin(4 * x);
  return tanh(fundamental + pluck * exp(-4 * t)) * (1 - exp(-295 * t)) * exp(-1.65 * t);
}
function bell(t, x) {
  const strike = 0.48 * exp(-8 * t) * sin(3.02 * x) + 0.17 * exp(-27 * t) * cos(x * 5.24);
  return (
    (sin(x + strike) + 0.36 * sin(x * 1.997)) *
    (1 - exp(-195 * t)) *
    exp(-2.92 * t) *
    (0.88 + 0.12 * sin(tau * t * 5.7))
  );
}
function strings(t, x) {
  const v = sin(29 * t) * 0.16;
  return (
    (sin(1.004 * x + v) + sin(x * 0.998 - v) + 0.18 * sin(2 * x + v)) *
    (1 - exp(-3.4 * t)) *
    exp(-0.92 * t)
  );
}
function kick(t) {
  return (
    tanh(1.6 * sin(tau * (49 * t - 2.6 * exp(-33 * t))) + 0.16 * noise() * exp(-500 * t)) *
    exp(-10.8 * t)
  );
}
function snare(t) {
  const skin = 0.83 * sin(tau * 186 * t - 0.67 * exp(-85 * t)) + 0.37 * sin(tau * 338 * t);
  return (
    skin * exp(-29 * t) +
    0.74 * noise() * (exp(-16 * t) + (t > 0.021 ? 0.46 * exp(-48 * (t - 0.021)) : 0))
  );
}
function hat(at, strength, open) {
  let previous = 0;
  synth(
    at,
    open ? 0.29 : 0.108,
    0,
    strength,
    0.36,
    (t) => {
      const white = noise();
      const s = (white - previous) * 0.83 + 0.23 * sin(tau * 7814 * t) * sin(tau * 3351 * t);
      previous = white;
      return s * exp(-(open ? 17 : 53) * t);
    },
    percussion,
  );
}

// Bass roots, close electric piano voicings, and passing bass tones.
const verse = [
  [38, [53, 60, 64, 69], 33],
  [31, [53, 59, 62, 69], 35],
  [36, [52, 59, 62, 67], 35],
  [29, [52, 57, 60, 67], 33],
  [34, [53, 57, 60, 65], 36],
  [33, [52, 55, 60, 64], 31],
  [28, [50, 55, 59, 66], 35],
  [33, [49, 55, 58, 64], 37],
];
const bridge = [
  [41, [57, 60, 64, 67], 36],
  [40, [55, 59, 62, 67], 35],
  [33, [55, 60, 64, 71], 35],
  [36, [55, 58, 62, 67], 40],
  [29, [52, 57, 60, 67], 33],
  [31, [53, 59, 64, 69], 35],
  [28, [50, 55, 59, 64], 35],
  [33, [49, 55, 58, 64], 37],
];
// Onset (beats within the bar), MIDI pitch, accent.
const motif = [
  [
    [0.55, 76, 1],
    [1.28, 79, 0.74],
    [1.79, 81, 1],
    [3.04, 77, 0.82],
  ],
  [
    [0.29, 76, 0.7],
    [0.78, 74, 1],
    [2.55, 71, 0.79],
    [3.51, 69, 0.63],
  ],
  [
    [0.06, 67, 0.86],
    [1.55, 71, 0.76],
    [2.04, 74, 1],
    [2.8, 76, 0.66],
  ],
  [
    [0.53, 72, 0.95],
    [1.78, 69, 0.74],
  ],
  [
    [0.08, 69, 0.9],
    [0.8, 72, 0.73],
    [1.55, 77, 0.96],
    [2.82, 76, 0.72],
  ],
  [
    [0.31, 72, 0.6],
    [0.78, 69, 1],
    [2.57, 67, 0.8],
  ],
  [
    [0.04, 66, 0.68],
    [0.55, 67, 0.74],
    [1.28, 71, 1],
    [2.81, 74, 0.95],
  ],
  [
    [0.52, 73, 0.86],
    [1.55, 76, 0.93],
    [2.28, 70, 0.65],
    [3.07, 69, 0.82],
  ],
];
for (let bar = 0; bar < bars; bar++) {
  const block = bar >> 3;
  const b = bar % 8;
  const start = bar * 4;
  const lift = block === 3 || block === 6;
  const spare = (block === 0 && b < 4) || (block === 4 && b < 4) || bar >= 60;
  const [root, chord, pass] = (lift ? bridge : verse)[b];
  const accents = spare
    ? [
        [0, 1],
        [2.79, 0.58],
      ]
    : b % 2
      ? [
          [0.03, 0.9],
          [1.54, 0.62],
          [2.79, 0.8],
        ]
      : [
          [0, 1],
          [1.77, 0.62],
          [3.52, 0.64],
        ];
  for (const [offset, velocity] of accents) {
    for (const [i, pitch] of chord.entries())
      synth(
        start + offset + 0.011 * i,
        offset === 0 || spare ? 2.35 : 1.03,
        pitch,
        0.119 * velocity,
        i % 2 ? 0.29 : -0.4,
        keys,
      );
  }
  if (lift || block === 0 || block === 2 || block === 5 || bar >= 60) {
    for (const [i, pitch] of chord.entries())
      synth(start + 0.013 * i, 3.25, pitch + 12, 0.029, i % 2 ? 0.72 : -0.68, strings);
  }
  if (!spare || bar > 1) {
    synth(start, 0.71, root, 0.51, 0, bass);
    if (!spare) {
      synth(start + 1.53, 0.33, root + 12, 0.24, 0, bass);
      synth(start + (b % 2 ? 2.78 : 2.05), 0.46, root + 7, 0.34, 0, bass);
    }
    synth(start + 3.54, 0.275, pass, 0.34, 0, bass);
  }
  if (!spare) {
    for (const at of b % 2 ? [0, 1.54, 2.78] : [0, 1.78, 2.54, 3.78])
      synth(start + at, 0.39, 0, at === 0 ? 0.71 : 0.49, 0, kick, percussion);
    for (const at of [1.026, 3.025]) synth(start + at, 0.31, 0, 0.243, -0.13, snare, percussion);
    if (b % 2 === 1) synth(start + 2.3, 0.19, 0, 0.067, 0.18, snare, percussion);
    if (b === 7) synth(start + 3.534, 0.19, 0, 0.115, -0.23, snare, percussion);
  }
  if (bar >= 2 && bar < 63) {
    for (let i = 0; i < 8; i++)
      hat(
        start + 0.5 * i + (i % 2 ? 0.038 : 0.009),
        (i % 2 ? 0.073 : 0.038) * (spare ? 0.66 : 1),
        i === 5 && b % 2,
      );
    if (!spare && b % 2) hat(start + 3.785, 0.038, false);
  }
  if (block === 1 || block === 5 || block === 7 || (block === 2 && b >= 4)) {
    for (const [onset, note, acc] of motif[b]) {
      const pitch = note - (block === 7 ? 12 : 0);
      synth(start + onset, 1.43, pitch, 0.137 * acc, 0.09, bell);
      synth(start + onset + 0.75, 1.22, pitch, 0.042 * acc, -0.51, bell);
      if (block === 5) synth(start + onset + 0.024, 1.49, pitch - 12, 0.09 * acc, 0.5, keys);
    }
  } else if (lift || block === 2 || (block === 4 && b > 3)) {
    for (const [i, slot] of [3, 2, 1, 2, 0].entries()) {
      const at = [0.54, 1.28, 1.78, 2.56, 3.52][i];
      synth(start + at, 1.37, chord[slot] + 12, 0.087, 0.38, keys);
      synth(start + at + 0.75, 1.15, chord[slot] + 12, 0.038, -0.53, bell);
    }
  }
}

// Cross-channel reflections wrap over the loop boundary, as do the note tails.
const pcm = new Float32Array(music.length);
let peak = 0;
for (let i = 0; i < music.length; i++) {
  const tap = (delay) => music[((music.length + i - delay * 2) % music.length) ^ 1];
  const sample =
    music[i] +
    0.18 * tap(2541) +
    0.112 * tap(4431) +
    0.072 * tap(7237) +
    0.038 * tap(11025) +
    percussion[i];
  pcm[i] = 0.91 * tanh(1.42 * sample);
  peak = Math.max(peak, Math.abs(pcm[i]));
}
const folder = new URL('../public/audio/', import.meta.url);
mkdirSync(folder, { recursive: true });
const result = spawnSync(
  'ffmpeg',
  [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'f32le',
    '-ar',
    String(rate),
    '-ac',
    '2',
    '-i',
    'pipe:0',
    '-c:a',
    'libopus',
    '-b:a',
    '96k',
    '-vbr',
    'constrained',
    '-application',
    'audio',
    '-fflags',
    '+bitexact',
    '-metadata',
    'title=After Hours',
    '-metadata',
    'artist=Redline Fare contributors',
    '-metadata',
    'license=MIT',
    fileURLToPath(new URL('after-hours.ogg', folder)),
  ],
  { input: Buffer.from(pcm.buffer), stdio: ['pipe', 'ignore', 'inherit'] },
);
if (result.error) throw result.error;
if (result.status !== 0) throw Error('Opus encoding failed');
console.log(
  'After Hours, ' +
    frames / rate +
    ' s stereo, peak ' +
    (20 * Math.log10(peak)).toFixed(1) +
    ' dBFS',
);
