import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reverseChannels } from '../app/js/audio/reverse.js';

test('reverses sample order', () => {
  const [out] = reverseChannels([Float32Array.of(1, 2, 3, 4)]);
  assert.deepEqual(Array.from(out), [4, 3, 2, 1]);
});

test('reversing twice gives the original', () => {
  const input = [Float32Array.of(0.1, -0.2, 0.3, 0.4, -0.5)];
  const [out] = reverseChannels(reverseChannels(input));
  assert.deepEqual(out, input[0]);
});

test('leaves the input untouched and returns new arrays', () => {
  const input = Float32Array.of(1, 2, 3);
  const [out] = reverseChannels([input]);
  assert.deepEqual(Array.from(input), [1, 2, 3]);
  assert.notEqual(out, input);
  assert.notEqual(out.buffer, input.buffer);
});

test('handles an empty channel', () => {
  const [out] = reverseChannels([new Float32Array(0)]);
  assert.equal(out.length, 0);
});

test('handles a single sample', () => {
  const [out] = reverseChannels([Float32Array.of(0.25)]);
  assert.deepEqual(Array.from(out), [0.25]);
});

test('handles no channels', () => {
  assert.deepEqual(reverseChannels([]), []);
});

test('reverses each channel independently and keeps lengths equal', () => {
  const [left, right] = reverseChannels([Float32Array.of(1, 2, 3), Float32Array.of(7, 8, 9)]);
  assert.deepEqual(Array.from(left), [3, 2, 1]);
  assert.deepEqual(Array.from(right), [9, 8, 7]);
  assert.equal(left.length, right.length);
});
