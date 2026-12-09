// navigator.audioSession exists in Safari 16.4 and later. Setting its type lets
// Web Audio play with the iPhone silent switch on; elsewhere this does nothing.
export function setSessionType(type) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = type;
  } catch {
    // An unknown type or a locked session must not stop recording or playback.
  }
}
