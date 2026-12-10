// The game as a pure state machine: no DOM, no audio. A state is a frozen
// object; transition() returns the next one, or the same object when the
// event means nothing in the current state.
//
// START: { name }
// GAME:  { name, phase, hasWord, hasMimic, revealed, error }
//   phase  what is in progress; recording includes opening the microphone
//   error  the reason of the last failure, or null

export const State = Object.freeze({
  GAME: 'game',
  START: 'start',
});

export const Phase = Object.freeze({
  IDLE: 'idle',
  PROCESSING_MIMIC: 'processingMimic',
  PROCESSING_WORD: 'processingWord',
  RECORDING_MIMIC: 'recordingMimic',
  RECORDING_WORD: 'recordingWord',
});

export const Event = Object.freeze({
  CANCEL: 'cancel',
  FAIL: 'fail',
  NEW_ROUND: 'newRound',
  PROCESSED: 'processed',
  RECORD: 'record',
  RECORDED: 'recorded',
  REDO_MIMIC: 'redoMimic',
  REDO_WORD: 'redoWord',
  REVEAL: 'reveal',
  START: 'start',
});

const freshRound = { error: null, hasMimic: false, hasWord: false, revealed: false };

export const initialState = Object.freeze({ name: State.START });

const firstRound = Object.freeze({ name: State.GAME, phase: Phase.IDLE, ...freshRound });

const update = (state, changes) => Object.freeze({ ...state, ...changes });

const processingAfter = {
  [Phase.RECORDING_MIMIC]: Phase.PROCESSING_MIMIC,
  [Phase.RECORDING_WORD]: Phase.PROCESSING_WORD,
};

const clipAfter = {
  [Phase.PROCESSING_MIMIC]: { hasMimic: true },
  [Phase.PROCESSING_WORD]: { hasWord: true },
};

// The step that needs the player: 1 say a word, 2 mimic it, 3 guess and reveal.
export function stepOf(state) {
  if (!state.hasWord) return 1;
  return state.hasMimic ? 3 : 2;
}

function whenIdle(state, event) {
  switch (event) {
    case Event.NEW_ROUND:
      return state.hasMimic ? update(state, freshRound) : state;
    case Event.RECORD:
      if (state.hasMimic) return state;
      return update(state, {
        error: null,
        phase: state.hasWord ? Phase.RECORDING_MIMIC : Phase.RECORDING_WORD,
      });
    case Event.REDO_MIMIC:
      return state.hasMimic ? update(state, { error: null, hasMimic: false, revealed: false }) : state;
    case Event.REDO_WORD:
      return state.hasWord ? update(state, freshRound) : state;
    case Event.REVEAL:
      return state.hasMimic && !state.revealed ? update(state, { error: null, revealed: true }) : state;
    default:
      return state;
  }
}

function whenBusy(state, event, reason) {
  const { phase } = state;
  switch (event) {
    case Event.CANCEL:
      return processingAfter[phase] ? update(state, { phase: Phase.IDLE }) : state;
    case Event.FAIL:
      return update(state, { error: reason || 'unknown', phase: Phase.IDLE });
    case Event.PROCESSED:
      return clipAfter[phase] ? update(state, { ...clipAfter[phase], error: null, phase: Phase.IDLE }) : state;
    case Event.RECORDED:
      return processingAfter[phase] ? update(state, { phase: processingAfter[phase] }) : state;
    default:
      return state;
  }
}

// reason is an opaque string for FAIL; the state carries it as error.
export function transition(state, event, reason) {
  if (state.name === State.START) return event === Event.START ? firstRound : state;
  return state.phase === Phase.IDLE ? whenIdle(state, event) : whenBusy(state, event, reason);
}
