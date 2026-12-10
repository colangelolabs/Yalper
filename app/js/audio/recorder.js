import { AudioError, AudioErrorCode } from './errors.js';
import { setSessionType } from './session.js';

export const MAX_CLIP_SECONDS = 10;

// iOS Safari records audio/mp4 and Android Chrome audio/webm; with neither
// supported the browser picks its own container.
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/mp4'];

// Echo cancellation and noise suppression mangle non-speech mimicry.
const RAW_CONSTRAINTS = { audio: { echoCancellation: false, noiseSuppression: false } };
const PLAIN_CONSTRAINTS = { audio: true };

export function isSupported() {
  return (
    window.isSecureContext === true &&
    !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
    typeof window.MediaRecorder === 'function' &&
    typeof window.AudioContext === 'function'
  );
}

async function openStream() {
  try {
    return await navigator.mediaDevices.getUserMedia(RAW_CONSTRAINTS);
  } catch (error) {
    if (error && error.name === 'OverconstrainedError') {
      return navigator.mediaDevices.getUserMedia(PLAIN_CONSTRAINTS);
    }
    throw error;
  }
}

function micErrorCode(error) {
  switch (error && error.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return AudioErrorCode.MIC_DENIED;
    case 'NotFoundError':
      return AudioErrorCode.NO_MIC;
    case 'NotReadableError':
      return AudioErrorCode.MIC_BUSY;
    default:
      return AudioErrorCode.RECORDER_FAILED;
  }
}

function releaseStream(stream) {
  stream.getTracks().forEach((track) => track.stop());
}

// Starts recording and resolves once the microphone is live. The returned
// handle has:
//   startedAt  performance.now() when recording began
//   finished   a promise of the recorded Blob, or null after cancel(); it
//              settles after stop(), cancel() or the MAX_CLIP_SECONDS cap
//   stop()     ends the recording and keeps it
//   cancel()   ends the recording and discards it
// The microphone is released as soon as recording ends, so the next
// recording asks for the stream again (iOS keeps playback quiet while the
// microphone is open).
export async function startRecording() {
  setSessionType('play-and-record');

  let stream;
  try {
    stream = await openStream();
  } catch (error) {
    throw new AudioError(micErrorCode(error));
  }

  let recorder;
  try {
    const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  } catch {
    releaseStream(stream);
    throw new AudioError(AudioErrorCode.RECORDER_FAILED);
  }

  const chunks = [];
  let cancelled = false;
  let capTimer = null;

  const stop = () => {
    if (recorder.state === 'recording') recorder.stop();
  };

  const finished = new Promise((resolve, reject) => {
    const settle = () => {
      clearTimeout(capTimer);
      releaseStream(stream);
    };
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };
    recorder.onerror = () => {
      settle();
      reject(new AudioError(AudioErrorCode.RECORDER_FAILED));
    };
    recorder.onstop = () => {
      settle();
      if (cancelled) {
        resolve(null);
      } else {
        resolve(new Blob(chunks, { type: recorder.mimeType || (chunks[0] && chunks[0].type) || '' }));
      }
    };
  });

  try {
    recorder.start();
  } catch {
    releaseStream(stream);
    throw new AudioError(AudioErrorCode.RECORDER_FAILED);
  }
  capTimer = setTimeout(stop, MAX_CLIP_SECONDS * 1000);

  return {
    startedAt: performance.now(),
    finished,
    stop,
    cancel: () => {
      cancelled = true;
      stop();
    },
  };
}
