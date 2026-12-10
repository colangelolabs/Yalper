import { msUntilSettled, setSessionType } from './session.js';

let context = null;
let current = null;

// One AudioContext serves recording playback and decoding for the whole page.
export function getContext() {
  if (!context) context = new window.AudioContext();
  return context;
}

// Call from a user gesture. iOS starts audio only from a context that was
// created or resumed inside one.
export function unlock() {
  if (typeof window.AudioContext !== 'function') return;
  getContext().resume().catch(() => {});
}

// A source scheduled for the instant it is created can lose its first moment
// while the output is still starting up.
const START_LEAD_SECONDS = 0.1;

// Incremented by every play() and stop(); a play still waiting for the output
// gives up when the number it started with is no longer current.
let playId = 0;

// Longest play() waits for resume() to settle; a context that runs while the
// promise stays pending still plays.
const RESUME_WAIT_MS = 500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function startWhenReady(id, buffer, onEnded) {
  const ctx = getContext();
  // iOS suspends the context after recording and after backgrounding.
  await Promise.race([ctx.resume().catch(() => {}), sleep(RESUME_WAIT_MS)]);
  if (id !== playId) return;
  const wait = msUntilSettled();
  if (wait > 0) await sleep(wait);
  if (id !== playId) return;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.onended = () => {
    if (current !== source) return;
    current = null;
    if (onEnded) onEnded();
  };
  current = source;
  source.start(ctx.currentTime + START_LEAD_SECONDS);
}

// Plays one buffer, stopping the one already playing. The clip starts once the
// context is running and the microphone has been closed for MIC_SETTLE_MS; a
// stop() or newer play() before then means it never starts. onEnded runs only
// when the buffer plays to its end, not when stop() or another play() cuts it
// off.
export function play(buffer, onEnded) {
  stop();
  setSessionType('playback');
  startWhenReady(playId, buffer, onEnded);
}

export function stop() {
  playId += 1;
  if (!current) return;
  const source = current;
  current = null;
  source.onended = null;
  source.stop();
  source.disconnect();
}
