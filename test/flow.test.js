import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Event, Phase, State, Target, hasClip, initialState, transition } from '../app/js/game/flow.js';

const run = (state, ...events) => events.reduce((current, event) => transition(current, event), state);

const opened = transition(initialState, Event.START);
const recordingWord = transition(opened, Event.RECORD);
const processingWord = transition(recordingWord, Event.RECORDED);
const wordReady = transition(processingWord, Event.PROCESSED);
const mimicTarget = transition(wordReady, Event.SELECT, Target.MIMIC);
const recordingMimic = transition(mimicTarget, Event.RECORD);
const processingMimic = transition(recordingMimic, Event.RECORDED);
const bothReady = transition(processingMimic, Event.PROCESSED);

const shape = (state) => ({
  error: state.error,
  hasMimic: state.hasMimic,
  hasWord: state.hasWord,
  phase: state.phase,
  target: state.target,
});

const fresh = {
  error: null,
  hasMimic: false,
  hasWord: false,
  phase: Phase.IDLE,
  target: Target.WORD,
};

test('starts on the start page and START opens a clean game aimed at the word', () => {
  assert.equal(initialState.name, State.START);
  assert.equal(opened.name, State.GAME);
  assert.deepEqual(shape(opened), fresh);
});

test('the switch changes the target only when idle', () => {
  assert.equal(transition(opened, Event.SELECT, Target.MIMIC).target, Target.MIMIC);
  assert.equal(run(mimicTarget, Event.SELECT).target, Target.MIMIC);
  assert.equal(transition(mimicTarget, Event.SELECT, Target.WORD).target, Target.WORD);
  assert.equal(transition(opened, Event.SELECT, Target.WORD), opened);
  for (const busy of [recordingWord, processingWord, recordingMimic, processingMimic]) {
    assert.equal(transition(busy, Event.SELECT, busy.target === Target.WORD ? Target.MIMIC : Target.WORD), busy);
  }
});

test('the switch refuses a target that does not exist', () => {
  for (const detail of [undefined, null, '', 'both', 'constructor', 'hasWord']) {
    assert.equal(transition(opened, Event.SELECT, detail), opened);
  }
});

test('recording and processing the word, then the mimic', () => {
  const expected = [
    [recordingWord, Phase.RECORDING, Target.WORD, false, false],
    [processingWord, Phase.PROCESSING, Target.WORD, false, false],
    [wordReady, Phase.IDLE, Target.WORD, true, false],
    [mimicTarget, Phase.IDLE, Target.MIMIC, true, false],
    [recordingMimic, Phase.RECORDING, Target.MIMIC, true, false],
    [processingMimic, Phase.PROCESSING, Target.MIMIC, true, false],
    [bothReady, Phase.IDLE, Target.MIMIC, true, true],
  ];
  for (const [state, phase, target, hasWord, hasMimic] of expected) {
    assert.equal(state.name, State.GAME);
    assert.deepEqual(shape(state), { error: null, hasMimic, hasWord, phase, target });
  }
});

test('hasClip reads the flag of the asked target, not the current one', () => {
  assert.equal(hasClip(opened, Target.WORD), false);
  assert.equal(hasClip(opened, Target.MIMIC), false);
  assert.equal(hasClip(wordReady, Target.WORD), true);
  assert.equal(hasClip(wordReady, Target.MIMIC), false);
  assert.equal(hasClip(mimicTarget, Target.WORD), true);
  assert.equal(hasClip(bothReady, Target.MIMIC), true);
});

test('the target never moves by itself', () => {
  assert.equal(wordReady.target, Target.WORD);
  assert.equal(bothReady.target, Target.MIMIC);
  assert.equal(transition(bothReady, Event.RECORD).target, Target.MIMIC);
});

test('the mimic can be recorded with no word', () => {
  const selected = transition(opened, Event.SELECT, Target.MIMIC);
  const done = run(selected, Event.RECORD, Event.RECORDED, Event.PROCESSED);
  assert.deepEqual(shape(done), { ...fresh, hasMimic: true, target: Target.MIMIC });
});

test('a re-record keeps the clip until the new one is processed', () => {
  const again = transition(bothReady, Event.RECORD);
  assert.equal(again.phase, Phase.RECORDING);
  assert.equal(again.hasMimic, true);
  assert.equal(again.hasWord, true);
  const processing = transition(again, Event.RECORDED);
  assert.equal(processing.hasMimic, true);
  const done = transition(processing, Event.PROCESSED);
  assert.deepEqual(shape(done), shape(bothReady));
});

test('a re-record keeps the clip when it fails or is cancelled', () => {
  const again = transition(bothReady, Event.RECORD);
  const cancelled = transition(again, Event.CANCEL);
  assert.deepEqual(shape(cancelled), shape(bothReady));
  const failedRecording = transition(again, Event.FAIL, 'mic-busy');
  assert.equal(failedRecording.hasMimic, true);
  assert.equal(failedRecording.hasWord, true);
  const failedProcessing = transition(transition(again, Event.RECORDED), Event.FAIL, 'decode-failed');
  assert.equal(failedProcessing.hasMimic, true);
  assert.equal(failedProcessing.hasWord, true);
  assert.equal(failedProcessing.phase, Phase.IDLE);
});

test('re-recording one slot leaves the other alone', () => {
  const reWord = run(transition(bothReady, Event.SELECT, Target.WORD), Event.RECORD, Event.RECORDED, Event.PROCESSED);
  assert.equal(reWord.hasWord, true);
  assert.equal(reWord.hasMimic, true);
  assert.equal(reWord.target, Target.WORD);
});

test('a new round clears both clips and the error and aims at the word', () => {
  const failed = transition(recordingMimic, Event.FAIL, 'mic-denied');
  for (const from of [bothReady, mimicTarget, failed]) {
    const next = transition(from, Event.NEW_ROUND);
    assert.equal(next.name, State.GAME);
    assert.deepEqual(shape(next), fresh);
  }
  assert.deepEqual(shape(transition(opened, Event.NEW_ROUND)), fresh);
});

test('a failure while recording or processing returns to idle on the same target', () => {
  const cases = [
    [recordingWord, Target.WORD, false],
    [processingWord, Target.WORD, false],
    [recordingMimic, Target.MIMIC, true],
    [processingMimic, Target.MIMIC, true],
  ];
  for (const [from, target, hasWord] of cases) {
    const failed = transition(from, Event.FAIL, 'mic-denied');
    assert.equal(failed.phase, Phase.IDLE);
    assert.equal(failed.error, 'mic-denied');
    assert.equal(failed.target, target);
    assert.equal(failed.hasWord, hasWord);
    assert.equal(failed.hasMimic, false);
  }
  assert.equal(transition(recordingWord, Event.FAIL).error, 'unknown');
});

test('an error stays through the switch and clears when the next recording starts', () => {
  const failed = transition(processingWord, Event.FAIL, 'decode-failed');
  assert.equal(transition(failed, Event.SELECT, Target.MIMIC).error, 'decode-failed');
  const retrying = transition(failed, Event.RECORD);
  assert.equal(retrying.error, null);
  assert.equal(retrying.phase, Phase.RECORDING);
  assert.equal(retrying.target, Target.WORD);
  assert.equal(run(retrying, Event.RECORDED, Event.PROCESSED).hasWord, true);
});

test('cancelling a recording returns to idle without an error', () => {
  for (const [from, target] of [[recordingWord, Target.WORD], [recordingMimic, Target.MIMIC]]) {
    const cancelled = transition(from, Event.CANCEL);
    assert.equal(cancelled.phase, Phase.IDLE);
    assert.equal(cancelled.error, null);
    assert.equal(cancelled.target, target);
  }
  assert.equal(transition(processingWord, Event.CANCEL), processingWord);
  assert.equal(transition(wordReady, Event.CANCEL), wordReady);
});

test('events that make no sense in a state are ignored', () => {
  const ignored = [
    [initialState, Event.RECORD],
    [initialState, Event.RECORDED],
    [initialState, Event.PROCESSED],
    [initialState, Event.FAIL],
    [initialState, Event.CANCEL],
    [initialState, Event.SELECT],
    [initialState, Event.NEW_ROUND],
    [initialState, 'unknown'],
    [opened, Event.START],
    [opened, Event.RECORDED],
    [opened, Event.PROCESSED],
    [opened, Event.FAIL],
    [opened, Event.CANCEL],
    [opened, 'unknown'],
    [bothReady, Event.START],
    [recordingWord, Event.START],
    [recordingWord, Event.RECORD],
    [recordingWord, Event.PROCESSED],
    [recordingWord, Event.NEW_ROUND],
    [processingWord, Event.RECORD],
    [processingWord, Event.RECORDED],
    [processingWord, Event.NEW_ROUND],
    [recordingMimic, Event.PROCESSED],
    [recordingMimic, Event.SELECT],
    [processingMimic, Event.RECORDED],
    [processingMimic, Event.CANCEL],
    [processingMimic, 'unknown'],
  ];
  for (const [state, event] of ignored) {
    assert.equal(transition(state, event, Target.MIMIC), state, `${state.name}/${state.phase} ignores ${event}`);
  }
});

test('states are frozen', () => {
  for (const state of [initialState, opened, recordingWord, wordReady, mimicTarget, bothReady]) {
    assert.ok(Object.isFrozen(state));
  }
});
