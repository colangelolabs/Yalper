// The loop as a pure state machine: no DOM, no audio. A state is a frozen
// object { name, ... }; transition() returns the next one, or the same object
// when the event means nothing in the current state.

export const State = Object.freeze({
  ERROR: 'error',
  HOME: 'home',
  LISTEN: 'listen',
  PROCESSING_ATTEMPT: 'processingAttempt',
  PROCESSING_ORIGINAL: 'processingOriginal',
  RECORD_ATTEMPT: 'recordAttempt',
  RECORD_ORIGINAL: 'recordOriginal',
  RESULT_HIDDEN: 'resultHidden',
  RESULT_REVEALED: 'resultRevealed',
});

export const Event = Object.freeze({
  FAIL: 'fail',
  MIMIC: 'mimic',
  MIMIC_AGAIN: 'mimicAgain',
  PLAY_AGAIN: 'playAgain',
  PROCESSED: 'processed',
  QUIT: 'quit',
  RECORDED: 'recorded',
  RERECORD: 'rerecord',
  RETRY: 'retry',
  REVEAL: 'reveal',
  START: 'start',
});

const at = (name) => Object.freeze({ name });

export const initialState = at(State.HOME);

const next = {
  [State.ERROR]: { [Event.QUIT]: State.HOME },
  [State.HOME]: { [Event.START]: State.RECORD_ORIGINAL },
  [State.LISTEN]: {
    [Event.MIMIC]: State.RECORD_ATTEMPT,
    [Event.RERECORD]: State.RECORD_ORIGINAL,
  },
  [State.PROCESSING_ATTEMPT]: { [Event.PROCESSED]: State.RESULT_HIDDEN },
  [State.PROCESSING_ORIGINAL]: { [Event.PROCESSED]: State.LISTEN },
  [State.RECORD_ATTEMPT]: { [Event.RECORDED]: State.PROCESSING_ATTEMPT },
  [State.RECORD_ORIGINAL]: { [Event.RECORDED]: State.PROCESSING_ORIGINAL },
  [State.RESULT_HIDDEN]: {
    [Event.MIMIC_AGAIN]: State.RECORD_ATTEMPT,
    [Event.PLAY_AGAIN]: State.RECORD_ORIGINAL,
    [Event.REVEAL]: State.RESULT_REVEALED,
  },
  [State.RESULT_REVEALED]: {
    [Event.MIMIC_AGAIN]: State.RECORD_ATTEMPT,
    [Event.PLAY_AGAIN]: State.RECORD_ORIGINAL,
  },
};

// Where "try again" goes after a failure in each state that can fail.
const retryTarget = {
  [State.HOME]: State.HOME,
  [State.PROCESSING_ATTEMPT]: State.RECORD_ATTEMPT,
  [State.PROCESSING_ORIGINAL]: State.RECORD_ORIGINAL,
  [State.RECORD_ATTEMPT]: State.RECORD_ATTEMPT,
  [State.RECORD_ORIGINAL]: State.RECORD_ORIGINAL,
};

// reason is an opaque string for FAIL; the error state carries it for the screen.
export function transition(state, event, reason) {
  if (event === Event.FAIL) {
    const retry = retryTarget[state.name];
    return retry ? Object.freeze({ name: State.ERROR, reason, retry }) : state;
  }
  if (event === Event.RETRY && state.name === State.ERROR) return at(state.retry);
  const target = next[state.name] && next[state.name][event];
  return target ? at(target) : state;
}
