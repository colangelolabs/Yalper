import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reverseChannels } from '../app/js/audio/reverse.js';
import {
  PAD_SECONDS,
  WINDOW_SECONDS,
  findTrimBounds,
  trimChannels,
} from '../app/js/audio/trim.js';

const RATE = 4000;
const WINDOW = Math.round(RATE * WINDOW_SECONDS);
const PAD = Math.round(RATE * PAD_SECONDS);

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

test('window and pad suit the sample rate used here', () => {
  assert.equal(WINDOW, 40);
  assert.equal(PAD, 160);
});

test('silence, tone, silence is cut to the tone plus pad', () => {
  const clip = join(silence(800), tone(400), silence(800));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 800 - PAD, end: 1200 + PAD });
  const [out] = trimChannels([clip], RATE);
  assert.equal(out.length, 400 + 2 * PAD);
});

test('sound at the first sample keeps the start clamped to zero', () => {
  const clip = join(tone(400), silence(800));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 0, end: 400 + PAD });
});

test('sound at the last sample keeps the end clamped to the clip', () => {
  const clip = join(silence(800), tone(400));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 800 - PAD, end: 1200 });
});

test('sound in a short last window is kept', () => {
  const clip = join(silence(800), tone(5));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 800 - PAD, end: 805 });
});

test('an all-silent clip has nothing', () => {
  assert.equal(findTrimBounds([silence(2000)], RATE), null);
  assert.equal(trimChannels([silence(2000)], RATE), null);
});

test('an empty clip has nothing', () => {
  assert.equal(findTrimBounds([], RATE), null);
  assert.equal(findTrimBounds([new Float32Array(0)], RATE), null);
  assert.equal(trimChannels([new Float32Array(0)], RATE), null);
});

test('a single-sample clip is kept when loud and has nothing when silent', () => {
  assert.deepEqual(findTrimBounds([Float32Array.of(0.5)], RATE), { start: 0, end: 1 });
  assert.equal(findTrimBounds([Float32Array.of(0)], RATE), null);
});

test('a single-sample click in silence does not count', () => {
  const clip = silence(2000);
  clip[1000] = 1;
  assert.equal(findTrimBounds([clip], RATE), null);
});

test('a click before the speech does not move the start', () => {
  const clip = join(silence(800), tone(400), silence(800));
  clip[100] = 1;
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 800 - PAD, end: 1200 + PAD });
});

test('noise under the absolute floor is trimmed and the loud part stays', () => {
  const clip = join(tone(800, 0.01), tone(400, 0.5), tone(800, 0.01));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 800 - PAD, end: 1200 + PAD });
});

test('noise above the floor but under a fraction of the peak is trimmed', () => {
  const clip = join(tone(800, 0.03), tone(400, 1), tone(800, 0.03));
  assert.deepEqual(findTrimBounds([clip], RATE), { start: 800 - PAD, end: 1200 + PAD });
});

test('a quiet clip above the floor is kept, one below it is not', () => {
  assert.deepEqual(findTrimBounds([join(silence(800), tone(400, 0.05))], RATE), {
    start: 800 - PAD,
    end: 1200,
  });
  assert.equal(findTrimBounds([tone(2000, 0.01)], RATE), null);
});

test('several channels are judged by the loudest and cut identically', () => {
  const left = join(silence(800), tone(400), silence(1600));
  const right = join(silence(1600), tone(400), silence(800));
  const bounds = findTrimBounds([left, right], RATE);
  assert.deepEqual(bounds, { start: 800 - PAD, end: 2000 + PAD });
  const [outLeft, outRight] = trimChannels([left, right], RATE);
  assert.equal(outLeft.length, outRight.length);
  assert.equal(outLeft.length, bounds.end - bounds.start);
});

test('a silent channel next to a loud one does not widen or empty the cut', () => {
  const [outLeft, outRight] = trimChannels(
    [silence(2000), join(silence(800), tone(400), silence(800))],
    RATE,
  );
  assert.equal(outLeft.length, 400 + 2 * PAD);
  assert.equal(outRight.length, 400 + 2 * PAD);
});

test('the input is not mutated', () => {
  const clip = join(silence(800), tone(400), silence(800));
  const copy = clip.slice();
  trimChannels([clip], RATE);
  assert.deepEqual(clip, copy);
});

test('trim then reverse starts with sound within the pad', () => {
  const clip = join(silence(800), tone(400), silence(800));
  const [reversed] = reverseChannels(trimChannels([clip], RATE));
  const firstSound = reversed.findIndex((sample) => Math.abs(sample) > 0.1);
  assert.ok(firstSound >= 0);
  assert.ok(firstSound <= PAD);
});
