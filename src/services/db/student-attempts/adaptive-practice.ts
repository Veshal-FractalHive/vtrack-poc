/**
 * Pure logic for Practice Mode adaptive question selection with pool-level flow.
 * Exported for unit testing and used by student-attempts service.
 */

export type DifficultyLevel = 'easy' | 'medium' | 'hard';
export type PoolLevel = 1 | 2 | 3;
export type PracticeSetAssignments = Record<PoolLevel, string[][]>;

export type PracticeAdaptiveState = {
  currentPoolLevel: PoolLevel;
  setSize: number;
  passThreshold: number;
  maxSetsPerPool: number;
  setAssignmentsVersion: number;
  setAssignments: PracticeSetAssignments;
  /** Number of answered questions already processed in full sets. */
  questionsSeen: number;
  pool1EasyIndex: number;
  pool1MediumIndex: number;
  pool1HardIndex: number;
  pool2EasyIndex: number;
  pool2MediumIndex: number;
  pool2HardIndex: number;
  pool3EasyIndex: number;
  pool3MediumIndex: number;
  pool3HardIndex: number;
  pool1SetsServed: number;
  pool2SetsServed: number;
  pool3SetsServed: number;
  lastSetScore: number;
  lastSetPassed: boolean;
  masteryAchieved: boolean;
};

export type AdaptiveEvaluationResult = {
  state: PracticeAdaptiveState;
  shouldResetResponses: boolean;
  exhaustedPoolLevel?: 1 | 2 | 3;
};

export const DEFAULT_SET_SIZE = 10;
export const DEFAULT_PASS_THRESHOLD = 7;
export const DEFAULT_MAX_SETS_PER_POOL = 6;
export const DEFAULT_SET_ASSIGNMENTS_VERSION = 1;

function getEmptySetAssignments(): PracticeSetAssignments {
  return {
    1: [],
    2: [],
    3: [],
  };
}

export function getDefaultAdaptiveState(): PracticeAdaptiveState {
  return {
    currentPoolLevel: 1,
    setSize: DEFAULT_SET_SIZE,
    passThreshold: DEFAULT_PASS_THRESHOLD,
    maxSetsPerPool: DEFAULT_MAX_SETS_PER_POOL,
    setAssignmentsVersion: DEFAULT_SET_ASSIGNMENTS_VERSION,
    setAssignments: getEmptySetAssignments(),
    questionsSeen: 0,
    pool1EasyIndex: 0,
    pool1MediumIndex: 0,
    pool1HardIndex: 0,
    pool2EasyIndex: 0,
    pool2MediumIndex: 0,
    pool2HardIndex: 0,
    pool3EasyIndex: 0,
    pool3MediumIndex: 0,
    pool3HardIndex: 0,
    pool1SetsServed: 0,
    pool2SetsServed: 0,
    pool3SetsServed: 0,
    lastSetScore: 0,
    lastSetPassed: false,
    masteryAchieved: false,
  };
}

function getPoolSetsServed(state: PracticeAdaptiveState, poolLevel: PoolLevel) {
  if (poolLevel === 1) return state.pool1SetsServed;
  if (poolLevel === 2) return state.pool2SetsServed;
  return state.pool3SetsServed;
}

function incrementPoolSetsServed(
  state: PracticeAdaptiveState,
  poolLevel: PoolLevel
) {
  if (poolLevel === 1) state.pool1SetsServed += 1;
  else if (poolLevel === 2) state.pool2SetsServed += 1;
  else state.pool3SetsServed += 1;
}

export function getSetsServedInPool(
  state: PracticeAdaptiveState,
  poolLevel: PoolLevel
): number {
  return getPoolSetsServed(state, poolLevel);
}

export function resetPoolStateForRestart(
  state: PracticeAdaptiveState,
  poolLevel: PoolLevel
): PracticeAdaptiveState {
  if (poolLevel === 1) {
    state.pool1EasyIndex = 0;
    state.pool1MediumIndex = 0;
    state.pool1HardIndex = 0;
    state.pool1SetsServed = 0;
  } else if (poolLevel === 2) {
    state.pool2EasyIndex = 0;
    state.pool2MediumIndex = 0;
    state.pool2HardIndex = 0;
    state.pool2SetsServed = 0;
  } else {
    state.pool3EasyIndex = 0;
    state.pool3MediumIndex = 0;
    state.pool3HardIndex = 0;
    state.pool3SetsServed = 0;
  }

  state.lastSetScore = 0;
  state.lastSetPassed = false;
  return state;
}

/**
 * Processes completed 10-question sets and updates adaptive state (mutates state).
 */
export function applyCompletedSetsToAdaptiveState(
  state: PracticeAdaptiveState,
  responses: Array<{ isCorrect: boolean }>
): AdaptiveEvaluationResult {
  const setSize = state.setSize || DEFAULT_SET_SIZE;
  const passThreshold = state.passThreshold || DEFAULT_PASS_THRESHOLD;
  let questionsSeen = state.questionsSeen || 0;
  let shouldResetResponses = false;
  let exhaustedPoolLevel: 1 | 2 | 3 | undefined;

  while (questionsSeen + setSize <= responses.length) {
    const setResponses = responses.slice(
      questionsSeen,
      questionsSeen + setSize
    );
    const correctCount = setResponses.filter(r => r.isCorrect).length;
    const passed = correctCount >= passThreshold;

    state.lastSetScore = correctCount;
    state.lastSetPassed = passed;

    const evaluatedPool = state.currentPoolLevel;
    incrementPoolSetsServed(state, evaluatedPool);

    if (passed) {
      if (state.currentPoolLevel === 1) {
        state.currentPoolLevel = 2;
      } else if (state.currentPoolLevel === 2) {
        state.currentPoolLevel = 3;
      } else {
        state.masteryAchieved = true;
      }
    } else {
      const setsServed = getPoolSetsServed(state, evaluatedPool);
      const maxSets = state.maxSetsPerPool || DEFAULT_MAX_SETS_PER_POOL;
      if (setsServed >= maxSets) {
        shouldResetResponses = true;
        exhaustedPoolLevel = evaluatedPool;
      }
    }

    questionsSeen += setSize;

    if (shouldResetResponses) {
      break;
    }
  }

  state.questionsSeen = questionsSeen;
  return {
    state,
    shouldResetResponses,
    exhaustedPoolLevel,
  };
}
