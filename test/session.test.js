import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIC_SETTLE_MS, settleWaitMs } from '../app/js/audio/session.js';

test('a microphone that was never released needs no wait', () => {
  assert.equal(settleWaitMs(1000, -Infinity), 0);
});

test('just after the release the whole settle time remains', () => {
  assert.equal(settleWaitMs(5000, 5000), MIC_SETTLE_MS);
});

test('part of the settle time has passed', () => {
  assert.equal(settleWaitMs(5100, 5000), MIC_SETTLE_MS - 100);
});

test('exactly the settle time after the release needs no wait', () => {
  assert.equal(settleWaitMs(5000 + MIC_SETTLE_MS, 5000), 0);
});

test('later than the settle time never goes negative', () => {
  assert.equal(settleWaitMs(5000 + MIC_SETTLE_MS + 1, 5000), 0);
  assert.equal(settleWaitMs(60000, 5000), 0);
});
