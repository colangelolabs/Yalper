import * as audio from '../audio/index.js';
import { Event, State, initialState, transition } from '../game/flow.js';

const Code = audio.AudioErrorCode;

const SCREEN_OF = {
  [State.ERROR]: 'error',
  [State.HOME]: 'home',
  [State.LISTEN]: 'listen',
  [State.PROCESSING_ATTEMPT]: 'processing',
  [State.PROCESSING_ORIGINAL]: 'processing',
  [State.RECORD_ATTEMPT]: 'record-attempt',
  [State.RECORD_ORIGINAL]: 'record-original',
  [State.RESULT_HIDDEN]: 'result',
  [State.RESULT_REVEALED]: 'result',
};

const RECORD_STATES = new Set([State.RECORD_ATTEMPT, State.RECORD_ORIGINAL]);

// Failures to get the microphone: "Try again" asks for it again straight away.
const MIC_ERRORS = new Set([Code.MIC_BUSY, Code.MIC_DENIED, Code.NO_MIC]);

const ERROR_COPY = {
  [Code.DECODE_FAILED]: {
    title: "Couldn't read that",
    message: 'The recording could not be turned into sound.',
    hint: 'Record it again.',
  },
  [Code.MIC_BUSY]: {
    title: 'Microphone busy',
    message: 'Another app or tab is using the microphone.',
    hint: 'Close it, then try again.',
  },
  [Code.MIC_DENIED]: {
    title: 'Microphone blocked',
    message: "Yalper can't hear you because microphone access was refused.",
    hint: "Allow the microphone for this site in your browser's site settings, usually behind the icon at the left of the address bar. On iPhone, also check Settings, Safari, Microphone. Then tap Try again. If nothing changes, reload the page.",
  },
  [Code.NO_MIC]: {
    title: 'No microphone found',
    message: 'This device has no microphone that the browser can use.',
    hint: 'Connect one, then try again.',
  },
  [Code.RECORDER_FAILED]: {
    title: 'Something went wrong',
    message: 'The recording could not be finished.',
    hint: 'Try again.',
  },
  [Code.TOO_QUIET]: {
    title: "Didn't catch that",
    message: 'The recording was silent or too short.',
    hint: 'Move closer to the microphone and try again.',
  },
  [Code.UNSUPPORTED]: {
    title: "This browser can't run Yalper",
    message: 'Recording needs a secure page and a browser with microphone and Web Audio support.',
    hint: 'Open the https address of this page in current Safari (iOS 14.5 or later) or Chrome.',
  },
};

const root = document.getElementById('app');
const statusLine = document.getElementById('status');
const sections = {};
root.querySelectorAll('[data-screen]').forEach((section) => {
  sections[section.dataset.screen] = section;
});

let state = initialState;
let original = null;
let attempt = null;
let recording = null;
let starting = false;
let ringFrame = 0;

function announce(text) {
  statusLine.textContent = text;
}

function currentSection() {
  return sections[SCREEN_OF[state.name]];
}

function setPlaying(on) {
  root.classList.toggle('is-playing', on);
  if (on) announce('Playing');
}

function play(buffer) {
  audio.play(buffer, () => setPlaying(false));
  setPlaying(true);
}

function ringLength(arc) {
  return 2 * Math.PI * Number(arc.getAttribute('r'));
}

function drawRing(section, fraction) {
  const arc = section.querySelector('.ring-arc');
  const length = ringLength(arc);
  arc.setAttribute('stroke-dasharray', String(length));
  arc.setAttribute('stroke-dashoffset', String(length * (1 - fraction)));
}

function startRing(section, startedAt) {
  const countdown = section.querySelector('[data-countdown]');
  const tick = () => {
    const elapsed = (performance.now() - startedAt) / 1000;
    drawRing(section, Math.min(1, elapsed / audio.MAX_CLIP_SECONDS));
    countdown.textContent = `${Math.max(0, Math.ceil(audio.MAX_CLIP_SECONDS - elapsed))} s left`;
    if (elapsed < audio.MAX_CLIP_SECONDS) ringFrame = requestAnimationFrame(tick);
  };
  tick();
}

function stopRing() {
  cancelAnimationFrame(ringFrame);
}

function setLive(section, live) {
  section.classList.toggle('is-recording', live);
  section.querySelector('.record-label').textContent = live ? 'Tap to stop' : 'Tap to record';
  section.querySelectorAll('[data-locks-with-recording]').forEach((button) => {
    button.disabled = live;
  });
}

function resetRecorder(section) {
  stopRing();
  setLive(section, false);
  section.querySelector('.record-btn').disabled = false;
  section.querySelector('[data-countdown]').textContent = `Up to ${audio.MAX_CLIP_SECONDS} seconds`;
  drawRing(section, 0);
}

function renderError(section) {
  const copy = ERROR_COPY[state.reason] || ERROR_COPY[Code.RECORDER_FAILED];
  section.querySelector('[data-error-title]').textContent = copy.title;
  section.querySelector('[data-error-message]').textContent = copy.message;
  section.querySelector('[data-error-hint]').textContent = copy.hint;
  section.querySelector('[data-action="retry"]').hidden = state.reason === Code.UNSUPPORTED;
  announce(copy.message);
}

function render(moveFocus) {
  audio.stop();
  setPlaying(false);
  stopRing();

  const section = currentSection();
  Object.values(sections).forEach((other) => {
    other.hidden = other !== section;
  });

  if (RECORD_STATES.has(state.name)) resetRecorder(section);
  if (state.name === State.ERROR) renderError(section);
  if (section === sections.result) {
    const revealed = state.name === State.RESULT_REVEALED;
    section.querySelector('[data-reveal-panel]').hidden = !revealed;
    section.querySelector('[data-action="reveal"]').hidden = revealed;
  }

  if (!moveFocus) return;
  const target =
    state.name === State.RESULT_REVEALED
      ? section.querySelector('[data-action="play-original"]')
      : section.querySelector('[data-focus]');
  target.focus({ preventScroll: true });
}

function dispatch(event, reason) {
  const nextState = transition(state, event, reason);
  if (nextState === state) return false;
  state = nextState;
  render(true);
  return true;
}

function fail(error) {
  const code = error instanceof audio.AudioError ? error.code : Code.RECORDER_FAILED;
  dispatch(Event.FAIL, code);
}

async function processClip(blob, kind) {
  let clip;
  try {
    clip = await audio.processRecording(blob);
  } catch (error) {
    fail(error);
    return;
  }
  if (kind === 'original') original = clip;
  else attempt = clip;
  if (dispatch(Event.PROCESSED)) play(clip.reversed);
}

function onRecorded(handle, blob) {
  if (recording !== handle) return;
  recording = null;
  if (!blob) {
    resetRecorder(currentSection());
    announce('Recording stopped. Tap to record again.');
    return;
  }
  const kind = state.name === State.RECORD_ORIGINAL ? 'original' : 'attempt';
  dispatch(Event.RECORDED);
  announce('Flipping it');
  processClip(blob, kind);
}

function onRecordFailed(handle, error) {
  if (recording !== handle) return;
  recording = null;
  fail(error);
}

async function beginRecording() {
  if (starting || recording) return;
  starting = true;
  audio.stop();
  setPlaying(false);
  const section = currentSection();
  const button = section.querySelector('.record-btn');
  button.disabled = true;
  section.querySelectorAll('[data-locks-with-recording]').forEach((other) => {
    other.disabled = true;
  });
  announce('Waiting for the microphone');

  let handle;
  try {
    handle = await audio.startRecording();
  } catch (error) {
    starting = false;
    fail(error);
    return;
  }
  starting = false;
  recording = handle;
  handle.finished.then(
    (blob) => onRecorded(handle, blob),
    (error) => onRecordFailed(handle, error),
  );
  button.disabled = false;
  setLive(section, true);
  startRing(section, handle.startedAt);
  announce('Recording');
  if (document.hidden) handle.cancel();
}

function onRecordTap() {
  if (recording) {
    currentSection().querySelector('.record-btn').disabled = true;
    recording.stop();
  } else {
    beginRecording();
  }
}

function resetGame() {
  original = null;
  attempt = null;
  dispatch(Event.PLAY_AGAIN);
}

const actions = {
  mimic: () => dispatch(Event.MIMIC),
  'mimic-again': () => dispatch(Event.MIMIC_AGAIN),
  'play-again': resetGame,
  'play-original': () => play(original.forward),
  quit: () => dispatch(Event.QUIT),
  record: onRecordTap,
  'replay-attempt': () => play(attempt.reversed),
  'replay-original': () => play(original.reversed),
  rerecord: () => dispatch(Event.RERECORD),
  retry: () => {
    const reason = state.reason;
    dispatch(Event.RETRY);
    if (MIC_ERRORS.has(reason) && RECORD_STATES.has(state.name)) beginRecording();
  },
  reveal: () => {
    if (dispatch(Event.REVEAL)) play(original.forward);
  },
  start: () => {
    if (audio.isSupported()) dispatch(Event.START);
    else dispatch(Event.FAIL, Code.UNSUPPORTED);
  },
};

root.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  audio.unlock();
  actions[button.dataset.action]();
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  audio.stop();
  setPlaying(false);
  if (recording) recording.cancel();
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

render(false);
