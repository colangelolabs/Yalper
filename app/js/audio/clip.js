import { AudioError, AudioErrorCode } from './errors.js';
import { reverseChannels } from './reverse.js';
import { MIN_CLIP_SECONDS, trimChannels } from './trim.js';

function toBuffer(context, channels, sampleRate) {
  const buffer = context.createBuffer(channels.length, channels[0].length, sampleRate);
  channels.forEach((data, index) => buffer.getChannelData(index).set(data));
  return buffer;
}

// Turns a recorded Blob into { forward, reversed } AudioBuffers with the
// leading and trailing silence cut off before reversing.
export async function buildClip(blob, context) {
  let decoded;
  try {
    // decodeAudioData detaches the buffer it is given, so it gets a fresh one.
    decoded = await context.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new AudioError(AudioErrorCode.DECODE_FAILED);
  }

  const channels = [];
  for (let i = 0; i < decoded.numberOfChannels; i++) channels.push(decoded.getChannelData(i));

  const trimmed = trimChannels(channels, decoded.sampleRate);
  if (!trimmed || trimmed[0].length < decoded.sampleRate * MIN_CLIP_SECONDS) {
    throw new AudioError(AudioErrorCode.TOO_QUIET);
  }

  return {
    forward: toBuffer(context, trimmed, decoded.sampleRate),
    reversed: toBuffer(context, reverseChannels(trimmed), decoded.sampleRate),
  };
}
