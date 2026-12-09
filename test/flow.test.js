import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Event, State, initialState, transition } from '../app/js/game/flow.js';

const run = (state, ...events) => events.reduce((current, event) => transition(current, event), state);

test('starts at home', () => {
  assert.equal(initialState.name, State.HOME);
});

test('the happy path runs through all five steps', () => {
  const steps = [
    [Event.START, State.RECORD_ORIGINAL],
    [Event.RECORDED, State.PROCESSING_ORIGINAL],
    [Event.PROCESSED, State.LISTEN],
    [Event.MIMIC, State.RECORD_ATTEMPT],
    [Event.RECORDED, State.PROCESSING_ATTEMPT],
    [Event.PROCESSED, State.RESULT_HIDDEN],
    [Event.REVEAL, State.RESULT_REVEALED],
  ];
  let state = initialState;
  for (const [event, expected] of steps) {
    state = transition(state, event);
    assert.equal(state.name, expected);
  }
});

test('record again on the listen screen returns to recording the original', () => {
  const listen = run(initialState, Event.START, Event.RECORDED, Event.PROCESSED);
  assert.equal(transition(listen, Event.RERECORD).name, State.RECORD_ORIGINAL);
});

test('replaying changes nothing: the state stays put', () => {
  const listen = run(initialState, Event.START, Event.RECORDED, Event.PROCESSED);
  assert.equal(transition(listen, 'replay'), listen);
  const result = run(listen, Event.MIMIC, Event.RECORDED, Event.PROCESSED);
  assert.equal(transition(result, 'replay'), result);
  const revealed = transition(result, Event.REVEAL);
  assert.equal(transition(revealed, 'replay'), revealed);
});

test('revealing twice stays revealed', () => {
  const result = run(initialState, Event.START, Event.RECORDED, Event.PROCESSED, Event.MIMIC, Event.RECORDED, Event.PROCESSED);
  const revealed = transition(result, Event.REVEAL);
  assert.equal(transition(revealed, Event.REVEAL), revealed);
});

test('mimic again returns to the attempt from before and after the reveal', () => {
  const result = run(initialState, Event.START, Event.RECORDED, Event.PROCESSED, Event.MIMIC, Event.RECORDED, Event.PROCESSED);
  assert.equal(transition(result, Event.MIMIC_AGAIN).name, State.RECORD_ATTEMPT);
  const revealed = transition(result, Event.REVEAL);
  assert.equal(transition(revealed, Event.MIMIC_AGAIN).name, State.RECORD_ATTEMPT);
});

test('a second mimic reaches the result again', () => {
  const again = run(
    initialState,
    Event.START, Event.RECORDED, Event.PROCESSED,
    Event.MIMIC, Event.RECORDED, Event.PROCESSED,
    Event.MIMIC_AGAIN, Event.RECORDED, Event.PROCESSED,
  );
  assert.equal(again.name, State.RESULT_HIDDEN);
});

test('play again resets to recording the original', () => {
  const result = run(initialState, Event.START, Event.RECORDED, Event.PROCESSED, Event.MIMIC, Event.RECORDED, Event.PROCESSED);
  assert.equal(transition(result, Event.PLAY_AGAIN).name, State.RECORD_ORIGINAL);
  assert.equal(transition(transition(result, Event.REVEAL), Event.PLAY_AGAIN).name, State.RECORD_ORIGINAL);
});

test('a failure returns to the step it came from', () => {
  const recordOriginal = transition(initialState, Event.START);
  const processingOriginal = transition(recordOriginal, Event.RECORDED);
  const recordAttempt = run(processingOriginal, Event.PROCESSED, Event.MIMIC);
  const processingAttempt = transition(recordAttempt, Event.RECORDED);

  const cases = [
    [recordOriginal, State.RECORD_ORIGINAL],
    [processingOriginal, State.RECORD_ORIGINAL],
    [recordAttempt, State.RECORD_ATTEMPT],
    [processingAttempt, State.RECORD_ATTEMPT],
    [initialState, State.HOME],
  ];
  for (const [from, returnsTo] of cases) {
    const failed = transition(from, Event.FAIL, 'mic-denied');
    assert.equal(failed.name, State.ERROR);
    assert.equal(failed.reason, 'mic-denied');
    assert.equal(failed.retry, returnsTo);
    assert.equal(transition(failed, Event.RETRY).name, returnsTo);
  }
});

test('quitting from an error goes home', () => {
  const failed = transition(transition(initialState, Event.START), Event.FAIL, 'no-mic');
  assert.equal(transition(failed, Event.QUIT).name, State.HOME);
});

test('events that make no sense in a state are ignored', () => {
  const recordOriginal = transition(initialState, Event.START);
  const listen = run(recordOriginal, Event.RECORDED, Event.PROCESSED);
  const result = run(listen, Event.MIMIC, Event.RECORDED, Event.PROCESSED);
  const failed = transition(recordOriginal, Event.FAIL, 'x');

  assert.equal(transition(initialState, Event.REVEAL), initialState);
  assert.equal(transition(initialState, Event.PROCESSED), initialState);
  assert.equal(transition(recordOriginal, Event.REVEAL), recordOriginal);
  assert.equal(transition(recordOriginal, Event.MIMIC), recordOriginal);
  assert.equal(transition(listen, Event.START), listen);
  assert.equal(transition(listen, Event.REVEAL), listen);
  assert.equal(transition(result, Event.START), result);
  assert.equal(transition(result, Event.RECORDED), result);
  assert.equal(transition(failed, Event.FAIL, 'y'), failed);
  assert.equal(transition(failed, Event.START), failed);
  assert.equal(transition(recordOriginal, 'unknown'), recordOriginal);
});

test('a failure while listening or viewing a result is ignored', () => {
  const listen = run(initialState, Event.START, Event.RECORDED, Event.PROCESSED);
  assert.equal(transition(listen, Event.FAIL, 'x'), listen);
  const result = run(listen, Event.MIMIC, Event.RECORDED, Event.PROCESSED);
  assert.equal(transition(result, Event.FAIL, 'x'), result);
});

test('retry outside an error is ignored', () => {
  assert.equal(transition(initialState, Event.RETRY), initialState);
});
