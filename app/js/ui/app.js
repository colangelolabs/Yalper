import * as audio from '../audio/index.js';
import { Event, Phase, State, Target, hasClip, initialState, transition } from '../game/flow.js';

const Code = audio.AudioErrorCode;

const ERROR_COPY = {
  [Code.DECODE_FAILED]: {
    title: "Couldn't read that",
    text: 'Record it again.',
  },
  [Code.MIC_BUSY]: {
    title: 'Microphone busy',
    text: 'Another app is using it. Close that app, then try again.',
  },
  [Code.MIC_DENIED]: {
    title: 'Microphone blocked',
    text: "Allow the microphone for this site in your browser's settings, then reload the page.",
  },
  [Code.NO_MIC]: {
    title: 'No microphone found',
    text: 'Connect one, then try again.',
  },
  [Code.RECORDER_FAILED]: {
    title: 'Something went wrong',
    text: 'Try again.',
  },
  [Code.TOO_QUIET]: {
    title: "Didn't catch that",
    text: 'Too quiet or too short. Move closer, then try again.',
  },
};

const copyFor = (code) => ERROR_COPY[code] || ERROR_COPY[Code.RECORDER_FAILED];

const READY_COPY = {
  [Target.MIMIC]: 'Your mimic is ready.',
  [Target.WORD]: 'Your word is ready.',
};

const root = document.getElementById('app');
const statusLine = document.getElementById('status');
const startScreen = root.querySelector('[data-screen="start"]');
const gameScreen = root.querySelector('[data-screen="game"]');
const find = (selector) => gameScreen.querySelector(selector);

const tiles = Object.fromEntries(
  [...gameScreen.querySelectorAll('[data-tile]')].map((tile) => [tile.dataset.tile, tile]),
);
const playButtons = [...gameScreen.querySelectorAll('[data-action="play"]')].map((button) => {
  const { clip, way } = button.dataset;
  const idleLabel = button.getAttribute('aria-label');
  return {
    button,
    clip,
    idleLabel,
    sound: `${clip}-${way}`,
    spoken: `Playing the ${clip}${way === 'reversed' ? ' backwards' : ''}`,
    way,
  };
});
const switchButtons = [...gameScreen.querySelectorAll('[data-action="select"]')];
const recordButton = find('[data-action="record"]');
const recordTime = find('[data-record-time]');
const newRoundButton = find('[data-action="new-round"]');
const alertBox = find('[data-alert]');
const alertTitle = find('[data-alert-title]');
const alertText = find('[data-alert-text]');
const arc = find('.ring-arc');
const arcLength = 2 * Math.PI * Number(arc.getAttribute('r'));
arc.setAttribute('stroke-dasharray', String(arcLength));

let state = initialState;
let clips = { [Target.MIMIC]: null, [Target.WORD]: null };
let recording = null;
let stopping = false;
let playing = null;
let ringFrame = 0;

function announce(text) {
  statusLine.textContent = text;
}

function drawRing(fraction) {
  arc.setAttribute('stroke-dashoffset', String(arcLength * (1 - fraction)));
}

function startRing(startedAt) {
  const tick = () => {
    const elapsed = (performance.now() - startedAt) / 1000;
    const left = Math.max(0, Math.ceil(audio.MAX_CLIP_SECONDS - elapsed));
    const text = `${left} s`;
    drawRing(Math.min(1, elapsed / audio.MAX_CLIP_SECONDS));
    if (recordTime.textContent !== text) recordTime.textContent = text;
    if (elapsed < audio.MAX_CLIP_SECONDS) ringFrame = requestAnimationFrame(tick);
  };
  tick();
}

function stopRing() {
  cancelAnimationFrame(ringFrame);
}

function renderTiles(busy) {
  Object.entries(tiles).forEach(([clip, tile]) => {
    tile.classList.toggle('is-processing', state.phase === Phase.PROCESSING && state.target === clip);
  });
  playButtons.forEach(({ button, clip, idleLabel, sound }) => {
    const isPlaying = playing === sound;
    button.disabled = busy || !hasClip(state, clip);
    button.classList.toggle('is-playing', isPlaying);
    button.setAttribute('aria-label', isPlaying ? idleLabel.replace(/^Play/, 'Stop') : idleLabel);
  });
}

function renderDock(busy) {
  const { error, phase, target } = state;
  const live = recording !== null;

  recordButton.classList.toggle('is-recording', live);
  switchButtons.forEach((button) => {
    button.disabled = busy;
    button.setAttribute('aria-pressed', String(button.dataset.target === target));
  });
  newRoundButton.disabled = busy;
  recordButton.disabled = !(phase === Phase.IDLE || (live && !stopping));
  recordButton.setAttribute('aria-label', live ? 'Stop recording' : `Record the ${target}`);
  if (!live) {
    recordTime.textContent = '';
    drawRing(0);
  }

  alertBox.hidden = !error;
  if (error) {
    const copy = copyFor(error);
    alertTitle.textContent = copy.title;
    alertText.textContent = copy.text;
  }
}

function render() {
  const inGame = state.name === State.GAME;
  startScreen.hidden = inGame;
  gameScreen.hidden = !inGame;
  if (!inGame) return;

  const busy = state.phase !== Phase.IDLE;
  renderTiles(busy);
  renderDock(busy);
}

function dispatch(event, detail) {
  const next = transition(state, event, detail);
  if (next === state) return false;
  state = next;
  render();
  return true;
}

function stopPlayback() {
  audio.stop();
  playing = null;
}

function togglePlayback(sound) {
  if (playing === sound) {
    stopPlayback();
    announce('Stopped');
    render();
    return;
  }
  const { clip, spoken, way } = playButtons.find((entry) => entry.sound === sound);
  const buffer = clips[clip] && clips[clip][way];
  if (!buffer) return;
  playing = sound;
  audio.play(buffer, () => {
    playing = null;
    render();
  });
  announce(spoken);
  render();
}

function fail(error) {
  const code = error instanceof audio.AudioError ? error.code : Code.RECORDER_FAILED;
  if (!dispatch(Event.FAIL, code)) return;
  const copy = copyFor(code);
  announce(`${copy.title}. ${copy.text}`);
}

async function processClip(blob, slot) {
  let clip;
  try {
    clip = await audio.processRecording(blob);
  } catch (error) {
    fail(error);
    return;
  }
  clips[slot] = clip;
  if (dispatch(Event.PROCESSED)) announce(READY_COPY[slot]);
}

function onRecorded(handle, blob) {
  if (recording !== handle) return;
  stopRing();
  recording = null;
  stopping = false;
  if (!blob) {
    dispatch(Event.CANCEL);
    announce('Recording cancelled. Tap record when you are ready.');
    return;
  }
  const slot = state.target;
  dispatch(Event.RECORDED);
  announce('Flipping it');
  processClip(blob, slot);
}

function onRecordFailed(handle, error) {
  if (recording !== handle) return;
  stopRing();
  recording = null;
  stopping = false;
  fail(error);
}

async function beginRecording() {
  stopPlayback();
  if (!dispatch(Event.RECORD)) return;
  announce(`Waiting for the microphone to record the ${state.target}`);

  let handle;
  try {
    handle = await audio.startRecording();
  } catch (error) {
    fail(error);
    return;
  }
  recording = handle;
  handle.finished.then(
    (blob) => onRecorded(handle, blob),
    (error) => onRecordFailed(handle, error),
  );
  startRing(handle.startedAt);
  render();
  announce(`Recording the ${state.target}`);
  if (document.hidden) handle.cancel();
}

function onRecordTap() {
  if (!recording) {
    beginRecording();
    return;
  }
  stopping = true;
  render();
  recording.stop();
}

const actions = {
  'new-round': () => {
    stopPlayback();
    if (!dispatch(Event.NEW_ROUND)) return;
    clips = { [Target.MIMIC]: null, [Target.WORD]: null };
    announce('New round. Record the word.');
  },
  play: (button) => togglePlayback(`${button.dataset.clip}-${button.dataset.way}`),
  record: onRecordTap,
  retry: beginRecording,
  select: (button) => {
    if (dispatch(Event.SELECT, button.dataset.target)) announce(`Next recording: the ${state.target}`);
  },
  start: () => {
    if (!dispatch(Event.START)) return;
    find('[data-focus]').focus({ preventScroll: true });
  },
};

root.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  audio.unlock();
  actions[button.dataset.action](button);
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  stopPlayback();
  render();
  if (recording) recording.cancel();
});

if (!audio.isSupported()) {
  startScreen.querySelector('[data-unsupported]').hidden = false;
  startScreen.querySelector('[data-action="start"]').disabled = true;
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

render();
