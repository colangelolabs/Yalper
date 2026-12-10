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

const track = find('[data-track]');
const cards = Object.fromEntries(
  [...track.querySelectorAll('.card[data-card]')].map((el) => {
    const arc = el.querySelector('.ring-arc');
    const part = (selector) => el.querySelector(selector);
    return [
      el.dataset.card,
      {
        alert: part('[data-alert]'),
        alertText: part('[data-alert-text]'),
        alertTitle: part('[data-alert-title]'),
        arc,
        el,
        record: part('[data-action="record"]'),
        time: part('[data-record-time]'),
      },
    ];
  }),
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
const dots = [...gameScreen.querySelectorAll('[data-action="show"]')];
const newRoundButton = find('[data-action="new-round"]');
const arcLength = 2 * Math.PI * Number(cards[Target.WORD].arc.getAttribute('r'));
Object.values(cards).forEach(({ arc }) => arc.setAttribute('stroke-dasharray', String(arcLength)));

let state = initialState;
let clips = { [Target.MIMIC]: null, [Target.WORD]: null };
let recording = null;
let stopping = false;
let playing = null;
let ringFrame = 0;
let showing = Target.WORD;
let showFrame = 0;

function announce(text) {
  statusLine.textContent = text;
}

function drawRing({ arc }, fraction) {
  arc.setAttribute('stroke-dashoffset', String(arcLength * (1 - fraction)));
}

function startRing(startedAt, card) {
  const tick = () => {
    const elapsed = (performance.now() - startedAt) / 1000;
    const left = Math.max(0, Math.ceil(audio.MAX_CLIP_SECONDS - elapsed));
    const text = `${left} s`;
    drawRing(card, Math.min(1, elapsed / audio.MAX_CLIP_SECONDS));
    if (card.time.textContent !== text) card.time.textContent = text;
    if (elapsed < audio.MAX_CLIP_SECONDS) ringFrame = requestAnimationFrame(tick);
  };
  tick();
}

function stopRing() {
  cancelAnimationFrame(ringFrame);
}

function renderCards(busy) {
  const { error, phase } = state;
  const live = recording !== null;

  Object.entries(cards).forEach(([target, card]) => {
    const mine = state.target === target;
    const recordingHere = live && mine;

    card.el.classList.toggle('is-processing', phase === Phase.PROCESSING && mine);
    card.record.classList.toggle('is-recording', recordingHere);
    card.record.disabled = !(phase === Phase.IDLE || (recordingHere && !stopping));
    card.record.setAttribute('aria-label', recordingHere ? 'Stop recording' : `Record the ${target}`);
    if (!recordingHere) {
      card.time.textContent = '';
      drawRing(card, 0);
    }

    card.alert.hidden = !(mine && error);
    card.el.classList.toggle('has-error', !card.alert.hidden);
    if (!card.alert.hidden) {
      const copy = copyFor(error);
      card.alertTitle.textContent = copy.title;
      card.alertText.textContent = copy.text;
    }
  });

  playButtons.forEach(({ button, clip, idleLabel, sound }) => {
    const isPlaying = playing === sound;
    button.disabled = busy || !hasClip(state, clip);
    button.classList.toggle('is-playing', isPlaying);
    button.setAttribute('aria-label', isPlaying ? idleLabel.replace(/^Play/, 'Stop') : idleLabel);
  });

  dots.forEach((dot) => {
    dot.disabled = busy;
    if (dot.dataset.card === showing) dot.setAttribute('aria-current', 'true');
    else dot.removeAttribute('aria-current');
  });
  track.classList.toggle('is-locked', busy);
  newRoundButton.disabled = busy || !(state.hasWord || state.hasMimic || state.error);
}

function render() {
  const inGame = state.name === State.GAME;
  startScreen.hidden = inGame;
  gameScreen.hidden = !inGame;
  if (!inGame) return;

  renderCards(state.phase !== Phase.IDLE);
}

function updateShowing() {
  showFrame = 0;
  if (gameScreen.hidden) return;
  const trackBox = track.getBoundingClientRect();
  const middle = trackBox.left + trackBox.width / 2;
  let nearest = showing;
  let nearestDistance = Infinity;
  Object.entries(cards).forEach(([target, { el }]) => {
    const box = el.getBoundingClientRect();
    const distance = Math.abs(box.left + box.width / 2 - middle);
    if (distance < nearestDistance) {
      nearest = target;
      nearestDistance = distance;
    }
  });
  if (nearest === showing) return;
  showing = nearest;
  render();
}

function showCard(target) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  cards[target].el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
}

function queueShowing() {
  if (!showFrame) showFrame = requestAnimationFrame(updateShowing);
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

async function beginRecording(target) {
  stopPlayback();
  if (!dispatch(Event.RECORD, target)) return;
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
  startRing(handle.startedAt, cards[state.target]);
  render();
  announce(`Recording the ${state.target}`);
  if (document.hidden) handle.cancel();
}

function onRecordTap(target) {
  if (!recording) {
    beginRecording(target);
    return;
  }
  stopping = true;
  render();
  recording.stop();
}

function flashCleared() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  Object.values(cards).forEach(({ el }) => {
    el.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 350, easing: 'ease-out' });
  });
}

const actions = {
  'new-round': () => {
    stopPlayback();
    if (!dispatch(Event.NEW_ROUND)) return;
    clips = { [Target.MIMIC]: null, [Target.WORD]: null };
    showCard(Target.WORD);
    flashCleared();
    announce('New round. Record the word.');
  },
  play: (button) => togglePlayback(`${button.dataset.clip}-${button.dataset.way}`),
  record: (button) => onRecordTap(button.dataset.target),
  retry: () => beginRecording(state.target),
  show: (button) => showCard(button.dataset.card),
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

track.addEventListener('scroll', queueShowing, { passive: true });
window.addEventListener('resize', queueShowing);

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
