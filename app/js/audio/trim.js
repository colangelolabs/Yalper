export const WINDOW_SECONDS = 0.01;
export const PAD_SECONDS = 0.15;
export const THRESHOLD_FLOOR = 0.005;
export const THRESHOLD_FRACTION = 0.02;
export const MIN_SOUND_SECONDS = 0.07;

// Finds the span of sound in a clip as { start, end } sample indexes (end is
// exclusive), padded and clamped to the clip. Returns null when the clip is
// empty or its sound, before padding, spans less than MIN_SOUND_SECONDS.
//
// The level of each short window is the mean of the per-sample peak across
// channels, so a lone click does not count as sound. The threshold is a
// small fraction of the clip's own peak, never below an absolute floor, and
// the pad is generous: cutting speech costs more than keeping some silence.
export function findTrimBounds(channels, sampleRate) {
  const length = channels.length > 0 ? channels[0].length : 0;
  if (length === 0) return null;

  const peaks = new Float32Array(length);
  let clipPeak = 0;
  for (const channel of channels) {
    for (let i = 0; i < length; i++) {
      const level = Math.abs(channel[i]);
      if (level > peaks[i]) peaks[i] = level;
    }
  }
  for (let i = 0; i < length; i++) {
    if (peaks[i] > clipPeak) clipPeak = peaks[i];
  }

  const threshold = Math.max(THRESHOLD_FLOOR, THRESHOLD_FRACTION * clipPeak);
  if (clipPeak < threshold) return null;

  const windowSize = Math.max(1, Math.round(sampleRate * WINDOW_SECONDS));
  let first = -1;
  let last = -1;
  for (let from = 0; from < length; from += windowSize) {
    const to = Math.min(length, from + windowSize);
    let sum = 0;
    for (let i = from; i < to; i++) sum += peaks[i];
    if (sum / (to - from) >= threshold) {
      if (first === -1) first = from;
      last = to;
    }
  }
  if (first === -1) return null;
  if (last - first < Math.round(sampleRate * MIN_SOUND_SECONDS)) return null;

  const pad = Math.round(sampleRate * PAD_SECONDS);
  return { start: Math.max(0, first - pad), end: Math.min(length, last + pad) };
}

// Cuts every channel to the same bounds. Returns new arrays, or null when
// there is nothing to keep.
export function trimChannels(channels, sampleRate) {
  const bounds = findTrimBounds(channels, sampleRate);
  if (!bounds) return null;
  return channels.map((channel) => channel.slice(bounds.start, bounds.end));
}
