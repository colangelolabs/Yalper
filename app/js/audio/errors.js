// Failure codes shared by the audio modules. Screens map each code to copy.
export const AudioErrorCode = Object.freeze({
  DECODE_FAILED: 'decode-failed',
  MIC_BUSY: 'mic-busy',
  MIC_DENIED: 'mic-denied',
  NO_MIC: 'no-mic',
  RECORDER_FAILED: 'recorder-failed',
  TOO_QUIET: 'too-quiet',
  UNSUPPORTED: 'unsupported',
});

export class AudioError extends Error {
  constructor(code) {
    super(code);
    this.name = 'AudioError';
    this.code = code;
  }
}
