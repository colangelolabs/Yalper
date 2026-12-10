import * as audio from '../audio/index.js';
import { Event, Phase, State, initialState, stepOf, transition } from '../game/flow.js';

const Code = audio.AudioErrorCode;

const ERROR_COPY = {
  [Code.DECODE_FAILED]: {
    title: "Couldn't read that",
    text: 'The recording could not be turned into sound. Record it again.',
  },
  [Code.MIC_BUSY]: {
    title: 'Microphone busy',
    text: 'Another app or tab is using the microphone. Close it, then try again.',
  },
  [Code.MIC_DENIED]: {
    title: 'Microphone blocked',
    text: 'Allow the microphone for this site in your browser settings, then try again. On iPhone, also check Settings, Safari, Microphone. If nothing changes, reload the page.',
  },
  [Code.NO_MIC]: {
    title: 'No microphone found',
    text: 'This device has no microphone the browser can use. Connect one, then try again.',
  },
  [Code.RECORDER_FAILED]: {
    title: 'Something went wrong',
    text: 'The recording could not be finished. Try again.',
  },
  [Code.TOO_QUIET]: {
    title: "Didn't catch that",
    text: 'The recording was silent or too short. Move closer to the microphone and try again.',
  },
};

const copyFor = (code) => ERROR_COPY[code] || ERROR_COPY[Code.RECORDER_FAILED];

const STATUS = {
  [Phase.PROCESSING_MIMIC]: 'Flipping your mimic…',
  [Phase.PROCESSING_WORD]: 'Flipping it…',
  [Phase.RECORDING_MIMIC]: 'Listening…',
  [Phase.RECORDING_WORD]: 'Listening…',
};

const root = document.getElementById('app');
const statusLine = document.getElementById('status');
const startScreen = root.querySelector('[data-screen="start"]');
const gameScreen = root.querySelector('[data-screen="game"]');
const find = (selector) => gameScreen.querySelector(selector);

const steps = [...gameScreen.querySelectorAll('[data-step]')].map((item) => ({
  actions: item.querySelector('[data-actions]'),
  item,
  note: item.querySelector('[data-note]'),
}));
const actionButtons = [...gameScreen.querySelectorAll('button[data-action]')];
const lockedWhileBusy = [...gameScreen.querySelectorAll('[data-locks]')];
const revealButton = find('[data-reveal]');
const recordArea = find('[data-record-area]');
const recordButton = find('[data-action="record"]');
const recordLabel = find('[data-record-label]');
const recordTime = find('[data-record-time]');
const newRoundButton = find('[data-action="new-round"]');
const dock = find('.dock');
const alertBox = find('[data-alert]');
const alertTitle = find('[data-alert-title]');
const alertText = find('[data-alert-text]');
const arc = find('.ring-arc');
const arcLength = 2 * Math.PI * Number(arc.getAttribute('r'));
arc.setAttribute('stroke-dasharray', String(arcLength));

let state = initialState;
let original = null;
let mimic = null;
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
    const text = `${left} s left`;
    drawRing(Math.min(1, elapsed / audio.MAX_CLIP_SECONDS));
    if (recordTime.textContent !== text) recordTime.textContent = text;
    if (elapsed < audio.MAX_CLIP_SECONDS) ringFrame = requestAnimationFrame(tick);
  };
  tick();
}

function stopRing() {
  cancelAnimationFrame(ringFrame);
}

function stepNotes() {
  const { hasMimic, hasWord, phase, revealed } = state;
  let guess = '';
  if (hasMimic) guess = revealed ? 'Was your guess right?' : 'Pass the phone. Guess out loud, then reveal.';
  return [
    hasWord ? '' : STATUS[phase] || 'Tap record, then say a word or a short phrase.',
    hasWord && !hasMimic ? STATUS[phase] || 'Copy the backwards sound, weird bits and all.' : '',
    guess,
  ];
}

function renderSteps() {
  const { hasMimic, hasWord } = state;
  const current = stepOf(state);
  const notes = stepNotes();
  const hasClip = [hasWord, hasMimic, hasMimic];
  steps.forEach(({ actions, item, note }, index) => {
    const number = index + 1;
    item.classList.toggle('is-current', number === current);
    item.classList.toggle('is-done', number < current);
    item.classList.toggle('is-inactive', number > current);
    if (number === current) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
    note.textContent = notes[index];
    note.hidden = !notes[index];
    actions.hidden = !hasClip[index];
  });
}

function renderDock() {
  const { error, hasMimic, hasWord, phase } = state;
  const live = recording !== null;

  recordArea.hidden = hasMimic;
  newRoundButton.hidden = !hasMimic;
  dock.classList.toggle('is-recording', live);
  recordButton.disabled = !(phase === Phase.IDLE || (live && !stopping));
  recordLabel.textContent = live ? 'Tap to stop' : hasWord ? 'Record your mimic' : 'Record your word';
  if (!live) {
    recordTime.textContent = `Up to ${audio.MAX_CLIP_SECONDS} s`;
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
  renderSteps();
  renderDock();
  lockedWhileBusy.forEach((button) => {
    button.disabled = busy;
  });
  revealButton.textContent = state.revealed ? 'Play the original' : 'Reveal';
  revealButton.classList.toggle('btn-primary', !state.revealed);
  revealButton.classList.toggle('btn-secondary', state.revealed);
  actionButtons.forEach((button) => {
    button.classList.toggle('is-playing', button.dataset.action === playing);
  });
}

function dispatch(event, reason) {
  const next = transition(state, event, reason);
  if (next === state) return false;
  state = next;
  render();
  return true;
}

function stopPlayback() {
  audio.stop();
  playing = null;
}

function playClip(action, buffer, text) {
  playing = action;
  audio.play(buffer, () => {
    playing = null;
    render();
  });
  announce(text);
  render();
}

function canPlay() {
  return state.name === State.GAME && state.phase === Phase.IDLE;
}

function fail(error) {
  const code = error instanceof audio.AudioError ? error.code : Code.RECORDER_FAILED;
  if (!dispatch(Event.FAIL, code)) return;
  const copy = copyFor(code);
  announce(`${copy.title}. ${copy.text}`);
}

async function processClip(blob, isWord) {
  let clip;
  try {
    clip = await audio.processRecording(blob);
  } catch (error) {
    fail(error);
    return;
  }
  if (isWord) original = clip;
  else mimic = clip;
  if (dispatch(Event.PROCESSED)) {
    playClip(isWord ? 'play-word' : 'play-mimic', clip.reversed, isWord ? 'Playing your word backwards' : 'Playing your mimic backwards');
  }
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
  const isWord = state.phase === Phase.RECORDING_WORD;
  dispatch(Event.RECORDED);
  announce('Flipping it');
  processClip(blob, isWord);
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
  announce('Waiting for the microphone');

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
  announce('Recording');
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
    if (!canPlay()) return;
    stopPlayback();
    if (!dispatch(Event.NEW_ROUND)) return;
    original = null;
    mimic = null;
    announce('New round. Record your word.');
  },
  'play-mimic': () => {
    if (canPlay() && mimic) playClip('play-mimic', mimic.reversed, 'Playing your mimic backwards');
  },
  'play-word': () => {
    if (canPlay() && original) playClip('play-word', original.reversed, 'Playing your word backwards');
  },
  record: onRecordTap,
  'redo-mimic': () => {
    if (!canPlay()) return;
    stopPlayback();
    if (!dispatch(Event.REDO_MIMIC)) return;
    mimic = null;
    announce('Mimic cleared. Record your mimic.');
  },
  'redo-word': () => {
    if (!canPlay()) return;
    stopPlayback();
    if (!dispatch(Event.REDO_WORD)) return;
    original = null;
    mimic = null;
    announce('Word cleared. Record your word.');
  },
  retry: beginRecording,
  reveal: () => {
    if (!canPlay() || !state.hasMimic) return;
    dispatch(Event.REVEAL);
    playClip('reveal', original.forward, 'Playing the original');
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
  actions[button.dataset.action]();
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
