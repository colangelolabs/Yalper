import { setSessionType } from './session.js';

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

// Plays one buffer, stopping the one already playing. onEnded runs only when
// the buffer plays to its end, not when stop() or another play() cuts it off.
export function play(buffer, onEnded) {
  stop();
  setSessionType('playback');
  const ctx = getContext();
  // iOS suspends the context after recording and after backgrounding. The
  // source is scheduled now and sounds once the context is running again.
  ctx.resume().catch(() => {});
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.onended = () => {
    if (current !== source) return;
    current = null;
    if (onEnded) onEnded();
  };
  current = source;
  source.start();
}

export function stop() {
  if (!current) return;
  const source = current;
  current = null;
  source.onended = null;
  source.stop();
  source.disconnect();
}
