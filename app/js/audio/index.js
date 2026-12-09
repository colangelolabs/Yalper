// The audio interface. Screens and game logic import only from here.
import { buildClip } from './clip.js';
import { getContext } from './player.js';

export { AudioError, AudioErrorCode } from './errors.js';
export { play, stop, unlock } from './player.js';
export { MAX_CLIP_SECONDS, isSupported, startRecording } from './recorder.js';

// Blob from a recording -> { forward, reversed } AudioBuffers, trimmed.
export function processRecording(blob) {
  return buildClip(blob, getContext());
}
