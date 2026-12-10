import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reverseChannels } from '../app/js/audio/reverse.js';
import {
  MIN_SOUND_SECONDS,
  PAD_SECONDS,
  WINDOW_SECONDS,
  findTrimBounds,
  trimChannels,
} from '../app/js/audio/trim.js';

const RATE = 4000;
const WINDOW = Math.round(RATE * WINDOW_SECONDS);
const PAD = Math.round(RATE * PAD_SECONDS);
// A rate where one click is a small share of a window.
const HIGH_RATE = 16000;
const HIGH_PAD = Math.round(HIGH_RATE * PAD_SECONDS);

// Alternating +level and -level: a steady signal whose every window has the same level.
const tone = (length, level = 0.5) =>
  Float32Array.from({ length }, (_, i) => (i % 2 === 0 ? level : -level));
const silence = (length) => new Float32Array(length);
const join = (...parts) => {
  const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

// 2400 silent, 1200 of tone, 2400 silent: sound spans samples 2400 to 3600.
const base = () => join(silence(2400), tone(1200), silence(2400));

test('window, pad and minimum sound suit the sample rate used here', () => {
  assert.equal(WINDOW, 40);
  assert.equal(PAD_SECONDS, 0.15);
  assert.equal(PAD, 600);
  assert.equal(Math.round(RATE * MIN_SOUND_SECONDS), 280);
});

test('silence, tone, silence is cut to the tone plus pad', () => {
  assert.deepEqual(findTrimBounds([base()], RATE), { start: 2400 - PAD, end: 3600 + PAD });
  const [out] = trimChannels([base()], RATE);
  assert.equal(out.length, 1200 + 2 * PAD);
});

test('sound at the first sample keeps the start clamped to zero', () => {
  const clip = join(tone(1200), silence(2400));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 0, end: 1200 + PAD });
});

test('sound at the last sample keeps the end clamped to the clip', () => {
  const clip = join(silence(2400), tone(1200));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 2400 - PAD, end: 3600 });
});

test('silence shorter than the pad clamps both ends to the clip', () => {
  const clip = join(silence(200), tone(1200), silence(200));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 0, end: 1600 });
});

test('sound in a short last window is kept', () => {
  const clip = join(silence(2400), tone(1205));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 2400 - PAD, end: 3605 });
});

test('a loud tone followed by a soft tail at 3 percent keeps the tail', () => {
  const clip = join(silence(2400), tone(1200, 1), tone(800, 0.03), silence(2400));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 2400 - PAD, end: 4400 + PAD });
});

test('a soft lead-in at 3 percent before a loud tone is kept', () => {
  const clip = join(silence(2400), tone(800, 0.03), tone(1200, 1), silence(2400));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 2400 - PAD, end: 4400 + PAD });
});

test('a noise floor at 0.2 percent of the peak is trimmed to within the pad', () => {
  const clip = join(tone(2400, 0.002), tone(1200, 1), tone(2400, 0.002));
  const bounds = findTrimBounds([clip], RATE);
  assert.deepEqual(bounds, { start: 2400 - PAD, end: 3600 + PAD });
  assert.ok(bounds.end - bounds.start <= 1200 + 2 * PAD);
});

test('a level between the floor and 2 percent of the peak is trimmed', () => {
  const clip = join(tone(2400, 0.015), tone(1200, 1), tone(2400, 0.015));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 2400 - PAD, end: 3600 + PAD });
});

test('noise under the absolute floor is trimmed and the loud part stays', () => {
  const clip = join(tone(2400, 0.004), tone(1200, 0.5), tone(2400, 0.004));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 2400 - PAD, end: 3600 + PAD });
});

test('a quiet clip above the floor is kept, one below it is not', () => {
  assert.deepEqual(findTrimBounds([join(silence(2400), tone(1200, 0.05))], RATE), {
    start: 2400 - PAD,
    end: 3600,
  });
  assert.equal(findTrimBounds([tone(6000, 0.004)], RATE), null);
});

test('an all-silent clip has nothing', () => {
  assert.equal(findTrimBounds([silence(6000)], RATE), null);
  assert.equal(trimChannels([silence(6000)], RATE), null);
});

test('an empty clip has nothing', () => {
  assert.equal(findTrimBounds([], RATE), null);
  assert.equal(findTrimBounds([new Float32Array(0)], RATE), null);
  assert.equal(trimChannels([new Float32Array(0)], RATE), null);
});

test('sound spanning less than the minimum has nothing, exactly the minimum is kept', () => {
  assert.equal(findTrimBounds([join(silence(2400), tone(240), silence(2400))], RATE), null);
  assert.deepEqual(findTrimBounds([join(silence(800), tone(280), silence(800))], RATE), {
    start: 200,
    end: 1080 + PAD,
  });
  assert.equal(findTrimBounds([Float32Array.of(0.5)], RATE), null);
});

test('a blip of a few windows in silence does not count', () => {
  assert.equal(findTrimBounds([join(silence(2400), tone(3 * WINDOW), silence(2400))], RATE), null);
});

test('a single-sample click in silence does not count', () => {
  const clip = silence(8000);
  clip[4000] = 1;
  assert.equal(findTrimBounds([clip], HIGH_RATE), null);
});

test('a click before the speech does not move the start', () => {
  const clip = join(silence(3200), tone(4800), silence(3200));
  clip[800] = 1;
  assert.deepEqual(findTrimBounds([clip], HIGH_RATE), {
    start: 3200 - HIGH_PAD,
    end: 8000 + HIGH_PAD,
  });
});

test('several channels are judged by the loudest and cut identically', () => {
  const left = join(silence(2400), tone(1200), silence(4800));
  const right = join(silence(4800), tone(1200), silence(2400));
  const bounds = findTrimBounds([left, right], RATE);
  assert.deepEqual(bounds, { start: 2400 - PAD, end: 6000 + PAD });
  const [outLeft, outRight] = trimChannels([left, right], RATE);
  assert.equal(outLeft.length, outRight.length);
  assert.equal(outLeft.length, bounds.end - bounds.start);
});

test('a silent channel next to a loud one does not widen or empty the cut', () => {
  const [outLeft, outRight] = trimChannels([silence(6000), base()], RATE);
  assert.equal(outLeft.length, 1200 + 2 * PAD);
  assert.equal(outRight.length, 1200 + 2 * PAD);
});

test('the input is not mutated', () => {
  const clip = base();
  const copy = clip.slice();
  trimChannels([clip], RATE);
  assert.deepEqual(clip, copy);
});

test('trim then reverse starts with sound within the pad', () => {
  const [reversed] = reverseChannels(trimChannels([base()], RATE));
  const firstSound = reversed.findIndex((sample) => Math.abs(sample) > 0.1);
  assert.ok(firstSound >= 0);
  assert.ok(firstSound <= PAD);
});
