// The game as a pure state machine: no DOM, no audio. A state is a frozen
// object; transition() returns the next one, or the same object when the
// event means nothing in the current state.
//
// START: { name }
// GAME:  { name, target, phase, hasWord, hasMimic, error }
//   target  what the next recording is: the word or the mimic; only SELECT
//           and NEW_ROUND change it
//   phase   what is in progress; recording includes opening the microphone
//   error   the reason of the last failure, or null
//
// A clip flag turns on when its recording has been processed and stays on
// through later failures and cancels, so a re-record keeps the old clip.

export const State = Object.freeze({
  GAME: 'game',
  START: 'start',
});

export const Target = Object.freeze({
  MIMIC: 'mimic',
  WORD: 'word',
});

export const Phase = Object.freeze({
  IDLE: 'idle',
  PROCESSING: 'processing',
  RECORDING: 'recording',
});

export const Event = Object.freeze({
  CANCEL: 'cancel',
  FAIL: 'fail',
  NEW_ROUND: 'newRound',
  PROCESSED: 'processed',
  RECORD: 'record',
  RECORDED: 'recorded',
  SELECT: 'select',
  START: 'start',
});

const freshRound = Object.freeze({
  error: null,
  hasMimic: false,
  hasWord: false,
  phase: Phase.IDLE,
  target: Target.WORD,
});

export const initialState = Object.freeze({ name: State.START });

const firstRound = Object.freeze({ name: State.GAME, ...freshRound });

const update = (state, changes) => Object.freeze({ ...state, ...changes });

const clipFlag = {
  [Target.MIMIC]: 'hasMimic',
  [Target.WORD]: 'hasWord',
};

export const hasClip = (state, target) => state[clipFlag[target]];

function whenIdle(state, event, detail) {
  switch (event) {
    case Event.NEW_ROUND:
      return update(state, freshRound);
    case Event.RECORD:
      return update(state, { error: null, phase: Phase.RECORDING });
    case Event.SELECT:
      return Object.values(Target).includes(detail) && detail !== state.target
        ? update(state, { target: detail })
        : state;
    default:
      return state;
  }
}

function whenBusy(state, event, detail) {
  switch (event) {
    case Event.CANCEL:
      return state.phase === Phase.RECORDING ? update(state, { phase: Phase.IDLE }) : state;
    case Event.FAIL:
      return update(state, { error: detail || 'unknown', phase: Phase.IDLE });
    case Event.PROCESSED:
      return state.phase === Phase.PROCESSING
        ? update(state, { [clipFlag[state.target]]: true, error: null, phase: Phase.IDLE })
        : state;
    case Event.RECORDED:
      return state.phase === Phase.RECORDING ? update(state, { phase: Phase.PROCESSING }) : state;
    default:
      return state;
  }
}

// detail is the reason for FAIL (an opaque string kept as error) and the
// target for SELECT.
export function transition(state, event, detail) {
  if (state.name === State.START) return event === Event.START ? firstRound : state;
  return state.phase === Phase.IDLE ? whenIdle(state, event, detail) : whenBusy(state, event, detail);
}
