import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Event, Phase, State, Target, hasClip, initialState, transition } from '../app/js/game/flow.js';

const run = (state, ...events) => events.reduce((current, event) => transition(current, event), state);
const record = (state, target) => transition(state, Event.RECORD, target);
const recordAndProcess = (state, target) => run(record(state, target), Event.RECORDED, Event.PROCESSED);

const opened = transition(initialState, Event.START);
const recordingWord = record(opened, Target.WORD);
const processingWord = transition(recordingWord, Event.RECORDED);
const wordReady = transition(processingWord, Event.PROCESSED);
const recordingMimic = record(wordReady, Target.MIMIC);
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
  target: null,
};

test('starts on the start page and START opens a clean game with no target yet', () => {
  assert.equal(initialState.name, State.START);
  assert.equal(opened.name, State.GAME);
  assert.deepEqual(shape(opened), fresh);
});

test('a record event carries the target it records', () => {
  assert.deepEqual(shape(record(opened, Target.WORD)), { ...fresh, phase: Phase.RECORDING, target: Target.WORD });
  assert.deepEqual(shape(record(opened, Target.MIMIC)), { ...fresh, phase: Phase.RECORDING, target: Target.MIMIC });
});

test('a record event with no real target is ignored', () => {
  for (const detail of [undefined, null, '', 'both', 'constructor', 'hasWord']) {
    assert.equal(record(opened, detail), opened);
    assert.equal(record(bothReady, detail), bothReady);
  }
});

test('recording and processing the word, then the mimic', () => {
  const expected = [
    [recordingWord, Phase.RECORDING, Target.WORD, false, false],
    [processingWord, Phase.PROCESSING, Target.WORD, false, false],
    [wordReady, Phase.IDLE, Target.WORD, true, false],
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
  assert.equal(hasClip(bothReady, Target.WORD), true);
  assert.equal(hasClip(bothReady, Target.MIMIC), true);
});

test('the target is remembered after the clip is processed', () => {
  assert.equal(wordReady.target, Target.WORD);
  assert.equal(bothReady.target, Target.MIMIC);
});

test('the mimic can be recorded before the word', () => {
  const done = recordAndProcess(opened, Target.MIMIC);
  assert.deepEqual(shape(done), { ...fresh, hasMimic: true, target: Target.MIMIC });
  assert.equal(hasClip(done, Target.WORD), false);
});

test('a record event is ignored while busy, whatever its target', () => {
  for (const busy of [recordingWord, processingWord, recordingMimic, processingMimic]) {
    for (const target of Object.values(Target)) assert.equal(record(busy, target), busy);
  }
});

test('a re-record keeps the clip until the new one is processed', () => {
  const again = record(bothReady, Target.MIMIC);
  assert.equal(again.phase, Phase.RECORDING);
  assert.equal(again.hasMimic, true);
  assert.equal(again.hasWord, true);
  const processing = transition(again, Event.RECORDED);
  assert.equal(processing.hasMimic, true);
  const done = transition(processing, Event.PROCESSED);
  assert.deepEqual(shape(done), shape(bothReady));
});

test('a re-record keeps the clip when it fails or is cancelled', () => {
  const again = record(bothReady, Target.MIMIC);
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

test('re-recording one clip leaves the other alone', () => {
  const reWord = recordAndProcess(bothReady, Target.WORD);
  assert.equal(reWord.hasWord, true);
  assert.equal(reWord.hasMimic, true);
  assert.equal(reWord.target, Target.WORD);
});

test('a new round clears both clips, the error and the target', () => {
  const failed = transition(recordingMimic, Event.FAIL, 'mic-denied');
  for (const from of [bothReady, wordReady, failed, opened]) {
    const next = transition(from, Event.NEW_ROUND);
    assert.equal(next.name, State.GAME);
    assert.deepEqual(shape(next), fresh);
  }
});

test('a failure returns to idle and remembers the target that failed', () => {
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

test('an error clears when the next recording starts, on the same card or the other', () => {
  const failed = transition(processingWord, Event.FAIL, 'decode-failed');
  const retrying = record(failed, failed.target);
  assert.equal(retrying.error, null);
  assert.equal(retrying.phase, Phase.RECORDING);
  assert.equal(retrying.target, Target.WORD);
  assert.equal(run(retrying, Event.RECORDED, Event.PROCESSED).hasWord, true);

  const other = record(failed, Target.MIMIC);
  assert.equal(other.error, null);
  assert.equal(other.target, Target.MIMIC);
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
    [initialState, Event.NEW_ROUND],
    [initialState, 'select'],
    [initialState, 'unknown'],
    [opened, Event.START],
    [opened, Event.RECORDED],
    [opened, Event.PROCESSED],
    [opened, Event.FAIL],
    [opened, Event.CANCEL],
    [opened, 'select'],
    [opened, 'unknown'],
    [bothReady, Event.START],
    [recordingWord, Event.START],
    [recordingWord, Event.PROCESSED],
    [recordingWord, Event.NEW_ROUND],
    [processingWord, Event.RECORDED],
    [processingWord, Event.NEW_ROUND],
    [recordingMimic, Event.PROCESSED],
    [processingMimic, Event.RECORDED],
    [processingMimic, Event.CANCEL],
    [processingMimic, 'unknown'],
  ];
  for (const [state, event] of ignored) {
    assert.equal(transition(state, event, Target.MIMIC), state, `${state.name}/${state.phase} ignores ${event}`);
  }
});

test('states are frozen', () => {
  for (const state of [initialState, opened, recordingWord, wordReady, bothReady]) {
    assert.ok(Object.isFrozen(state));
  }
});
