// Phones need a moment after the microphone closes before playback is heard in
// full; a clip started inside this window loses its first moment.
export const MIC_SETTLE_MS = 400;

let micReleasedAt = -Infinity;

// navigator.audioSession exists in Safari 16.4 and later. Setting its type lets
// Web Audio play with the iPhone silent switch on; elsewhere this does nothing.
export function setSessionType(type) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = type;
  } catch {
    // An unknown type or a locked session must not stop recording or playback.
  }
}

// Called when the microphone is released: the session switches to playback at
// once so the switch is over by the time a clip plays.
export function noteMicReleased() {
  micReleasedAt = performance.now();
  setSessionType('playback');
}

// Milliseconds until MIC_SETTLE_MS have passed since `releasedAt`, never
// negative; 0 when the microphone was never released.
export function settleWaitMs(now, releasedAt) {
  return Math.max(0, releasedAt + MIC_SETTLE_MS - now);
}

export function msUntilSettled() {
  return settleWaitMs(performance.now(), micReleasedAt);
}
