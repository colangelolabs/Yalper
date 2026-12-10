import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Event, Phase, State, initialState, stepOf, transition } from '../app/js/game/flow.js';

const run = (state, ...events) => events.reduce((current, event) => transition(current, event), state);

const opened = transition(initialState, Event.START);
const recordingWord = transition(opened, Event.RECORD);
const processingWord = transition(recordingWord, Event.RECORDED);
const wordReady = transition(processingWord, Event.PROCESSED);
const recordingMimic = transition(wordReady, Event.RECORD);
const processingMimic = transition(recordingMimic, Event.RECORDED);
const bothReady = transition(processingMimic, Event.PROCESSED);
const revealed = transition(bothReady, Event.REVEAL);

const shape = (state) => ({
  error: state.error,
  hasMimic: state.hasMimic,
  hasWord: state.hasWord,
  phase: state.phase,
  revealed: state.revealed,
});

test('starts on the start page and START opens a clean game', () => {
  assert.equal(initialState.name, State.START);
  assert.equal(opened.name, State.GAME);
  assert.deepEqual(shape(opened), {
    error: null,
    hasMimic: false,
    hasWord: false,
    phase: Phase.IDLE,
    revealed: false,
  });
  assert.equal(stepOf(opened), 1);
});

test('a full round fills the steps in order', () => {
  const expected = [
    [recordingWord, Phase.RECORDING_WORD, false, false, 1],
    [processingWord, Phase.PROCESSING_WORD, false, false, 1],
    [wordReady, Phase.IDLE, true, false, 2],
    [recordingMimic, Phase.RECORDING_MIMIC, true, false, 2],
    [processingMimic, Phase.PROCESSING_MIMIC, true, false, 2],
    [bothReady, Phase.IDLE, true, true, 3],
  ];
  for (const [state, phase, hasWord, hasMimic, step] of expected) {
    assert.equal(state.name, State.GAME);
    assert.equal(state.phase, phase);
    assert.equal(state.hasWord, hasWord);
    assert.equal(state.hasMimic, hasMimic);
    assert.equal(state.revealed, false);
    assert.equal(stepOf(state), step);
  }
  assert.equal(revealed.revealed, true);
  assert.equal(revealed.hasWord, true);
  assert.equal(revealed.hasMimic, true);
  assert.equal(stepOf(revealed), 3);
});

test('replaying changes nothing', () => {
  for (const state of [opened, wordReady, bothReady, revealed]) {
    assert.equal(transition(state, 'replay'), state);
  }
});

test('revealing again stays revealed', () => {
  assert.equal(transition(revealed, Event.REVEAL), revealed);
});

test('redo on step 1 clears both clips and the reveal', () => {
  for (const from of [wordReady, bothReady, revealed]) {
    const redone = transition(from, Event.REDO_WORD);
    assert.deepEqual(shape(redone), shape(opened));
    assert.equal(stepOf(redone), 1);
  }
  assert.equal(run(revealed, Event.REDO_WORD, Event.RECORD).phase, Phase.RECORDING_WORD);
});

test('redo on step 2 keeps the word and clears the mimic and the reveal', () => {
  for (const from of [bothReady, revealed]) {
    const redone = transition(from, Event.REDO_MIMIC);
    assert.deepEqual(shape(redone), shape(wordReady));
    assert.equal(stepOf(redone), 2);
  }
  assert.equal(run(revealed, Event.REDO_MIMIC, Event.RECORD).phase, Phase.RECORDING_MIMIC);
});

test('a new round clears everything and stays in the game', () => {
  for (const from of [bothReady, revealed]) {
    const fresh = transition(from, Event.NEW_ROUND);
    assert.equal(fresh.name, State.GAME);
    assert.deepEqual(shape(fresh), shape(opened));
  }
});

test('the reveal lasts until a redo or a new round', () => {
  assert.equal(transition(revealed, Event.FAIL, 'x'), revealed);
  assert.equal(transition(revealed, Event.RECORD), revealed);
  assert.equal(transition(revealed, Event.REDO_WORD).revealed, false);
  assert.equal(transition(revealed, Event.REDO_MIMIC).revealed, false);
  assert.equal(transition(revealed, Event.NEW_ROUND).revealed, false);
});

test('a failure in each phase returns to idle with the right step ready', () => {
  const cases = [
    [recordingWord, false, 1],
    [processingWord, false, 1],
    [recordingMimic, true, 2],
    [processingMimic, true, 2],
  ];
  for (const [from, hasWord, step] of cases) {
    const failed = transition(from, Event.FAIL, 'mic-denied');
    assert.equal(failed.phase, Phase.IDLE);
    assert.equal(failed.error, 'mic-denied');
    assert.equal(failed.hasWord, hasWord);
    assert.equal(failed.hasMimic, false);
    assert.equal(stepOf(failed), step);
  }
});

test('an error clears on the next successful attempt', () => {
  const failedWord = transition(processingWord, Event.FAIL, 'decode-failed');
  assert.equal(transition(failedWord, Event.RECORD).phase, Phase.RECORDING_WORD);
  const word = run(failedWord, Event.RECORD, Event.RECORDED, Event.PROCESSED);
  assert.equal(word.error, null);
  assert.equal(word.hasWord, true);

  const failedMimic = transition(recordingMimic, Event.FAIL, 'mic-busy');
  assert.equal(transition(failedMimic, Event.RECORD).phase, Phase.RECORDING_MIMIC);
  const mimic = run(failedMimic, Event.RECORD, Event.RECORDED, Event.PROCESSED);
  assert.equal(mimic.error, null);
  assert.equal(mimic.hasMimic, true);
});

test('an error also clears on a redo', () => {
  const failed = transition(recordingMimic, Event.FAIL, 'mic-busy');
  assert.equal(transition(failed, Event.REDO_WORD).error, null);
});

test('cancelling a recording returns to idle without an error', () => {
  const cancelledWord = transition(recordingWord, Event.CANCEL);
  assert.equal(cancelledWord.phase, Phase.IDLE);
  assert.equal(cancelledWord.error, null);
  assert.equal(stepOf(cancelledWord), 1);
  const cancelledMimic = transition(recordingMimic, Event.CANCEL);
  assert.equal(cancelledMimic.phase, Phase.IDLE);
  assert.equal(stepOf(cancelledMimic), 2);
  assert.equal(transition(processingWord, Event.CANCEL), processingWord);
  assert.equal(transition(wordReady, Event.CANCEL), wordReady);
});

test('events that make no sense in a state are ignored', () => {
  const ignored = [
    [initialState, Event.RECORD],
    [initialState, Event.PROCESSED],
    [initialState, Event.FAIL],
    [initialState, Event.NEW_ROUND],
    [initialState, 'unknown'],
    [opened, Event.START],
    [opened, Event.REVEAL],
    [opened, Event.PROCESSED],
    [opened, Event.RECORDED],
    [opened, Event.FAIL],
    [opened, Event.REDO_WORD],
    [opened, Event.REDO_MIMIC],
    [opened, Event.NEW_ROUND],
    [wordReady, Event.REVEAL],
    [wordReady, Event.NEW_ROUND],
    [wordReady, Event.REDO_MIMIC],
    [bothReady, Event.START],
    [bothReady, Event.RECORD],
    [recordingWord, Event.RECORD],
    [recordingWord, Event.PROCESSED],
    [recordingWord, Event.REDO_WORD],
    [processingWord, Event.RECORD],
    [processingWord, Event.RECORDED],
    [processingWord, Event.REVEAL],
    [recordingMimic, Event.NEW_ROUND],
    [recordingMimic, Event.PROCESSED],
    [processingMimic, Event.RECORDED],
    [processingMimic, Event.REDO_MIMIC],
    [processingMimic, 'unknown'],
  ];
  for (const [state, event] of ignored) {
    assert.equal(transition(state, event), state, `${state.name}/${state.phase} ignores ${event}`);
  }
});

test('states are frozen', () => {
  for (const state of [initialState, opened, recordingWord, wordReady, bothReady, revealed]) {
    assert.ok(Object.isFrozen(state));
  }
});
