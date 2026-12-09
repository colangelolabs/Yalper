// Returns new channel arrays in reverse order. The input is left untouched.
export function reverseChannels(channels) {
  return channels.map((channel) => channel.slice().reverse());
}
