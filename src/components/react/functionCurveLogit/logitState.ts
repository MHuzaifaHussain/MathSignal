// The sigmoid-logit board's state and every transition, as a pure reducer: what waits for Check (short rulers,
// Probability p, the stages and the outcome), what clears a miss, and that Reset returns to the opening. React only
// stores the result, so scripts/check-boards.mjs checks it. Design and reasoning: decision 0034.
import * as guided from '../guided/guided.ts';
import type { LogitSetupId } from '../functionCurve/setups.ts';
import type { LogitOutcome } from './logitModel.ts';
import { LOGIT_SETUP, type LogitStage } from './logitSetups.ts';

export interface LogitState extends guided.CheckProgress {
	setupId: LogitSetupId;
	/** On PROBABILITY_LADDER; the question's p = 0.75 until Check. */
	pIndex: number;
	/** On H_LADDER, before Check too, so Check never moves the ruler. Kept across stages and points. */
	hIndex: number;
	/** Sixteenths: index 3 is 0.1875. */
	guessIndex: number;
	stage: LogitStage;
	/** The y of the Loss stage, kept while another stage shows. */
	outcome: LogitOutcome;
	tableOpen: boolean;
	/** A wrong Check's verdict is on show; any change of value clears it. */
	missShown: boolean;
	/** The answer came from "Show the answer", not from a pass. */
	answerShown: boolean;
}

export type LogitAction =
	| { type: 'guess'; index: number }
	| { type: 'h'; index: number }
	| { type: 'point'; pIndex: number }
	| { type: 'stage'; stage: LogitStage }
	| { type: 'outcome'; outcome: LogitOutcome }
	| { type: 'check' }
	| { type: 'show-answer' }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

const indicesOf = (length: number): readonly number[] => Array.from({ length }, (_, index) => index);
const ALL_LOGIT_H = indicesOf(LOGIT_SETUP.hLadder.length);

export const logitCovered = (state: LogitState): boolean => !state.checked;

/** The ruler lengths the reader may pick now: the 6 long ones before Check, all 12 after. */
export const allowedLogitH = (state: LogitState): readonly number[] => (logitCovered(state) ? LOGIT_SETUP.preCheckHIndices : ALL_LOGIT_H);
/** Where the h slider sits: its position among the allowed rulers. */
export const logitHPosition = (state: LogitState): number => allowedLogitH(state).indexOf(state.hIndex);

/** The stages on offer: Ruler alone before Check, all four after. */
export const logitStageAllowed = (state: LogitState, stage: LogitStage): boolean =>
	guided.stageAllowed(stage, { stages: true, waitsForCheck: LOGIT_SETUP.waitsForCheck, covered: logitCovered(state) });

export function initialLogitState(): LogitState {
	return {
		setupId: LOGIT_SETUP.id,
		checked: false,
		failedChecks: 0,
		pIndex: LOGIT_SETUP.questionPIndex,
		hIndex: LOGIT_SETUP.openingHIndex,
		guessIndex: LOGIT_SETUP.guess.openingIndex,
		stage: LOGIT_SETUP.openingStage,
		outcome: LOGIT_SETUP.openingOutcome,
		tableOpen: false,
		missShown: false,
		answerShown: false,
	};
}

function assertIndex(what: string, index: number, high: number): void {
	if (!Number.isInteger(index) || index < 0 || index > high) throw new Error(`FunctionCurveLogit: ${what} ${index} is outside 0 to ${high}`);
}

function assertOneOf<T extends string | number>(what: string, value: T, offered: readonly T[]): void {
	if (!offered.includes(value)) throw new Error(`FunctionCurveLogit: no ${what} "${value}"`);
}

/** A changed value clears a stale miss. The value the board already has is no change, so the miss stays on show. */
function withValue<K extends 'guessIndex' | 'hIndex' | 'pIndex' | 'stage' | 'outcome'>(state: LogitState, key: K, value: LogitState[K]): LogitState {
	return state[key] === value ? state : { ...state, [key]: value, missShown: false };
}

/** A value off its grid throws; what waits for Check is ignored until then, and the guess is ignored after it. */
function step(state: LogitState, action: LogitAction): LogitState {
	switch (action.type) {
		case 'guess':
			assertIndex('guess index', action.index, LOGIT_SETUP.guess.maxIndex);
			return state.checked ? state : withValue(state, 'guessIndex', action.index);
		case 'h':
			assertIndex('h index', action.index, LOGIT_SETUP.hLadder.length - 1);
			return allowedLogitH(state).includes(action.index) ? withValue(state, 'hIndex', action.index) : state;
		case 'point':
			assertIndex('point index', action.pIndex, LOGIT_SETUP.probabilities.length - 1);
			return logitCovered(state) ? state : withValue(state, 'pIndex', action.pIndex);
		case 'stage':
			assertOneOf('stage', action.stage, LOGIT_SETUP.stages);
			return logitStageAllowed(state, action.stage) ? withValue(state, 'stage', action.stage) : state;
		case 'outcome':
			assertOneOf('outcome', action.outcome, LOGIT_SETUP.outcomes);
			return logitCovered(state) ? state : withValue(state, 'outcome', action.outcome);
		case 'check': {
			if (state.checked) return state;
			const passed = state.guessIndex === LOGIT_SETUP.guess.answerIndex;
			return { ...state, ...guided.recordCheck(state, passed, LOGIT_SETUP.checkMode), missShown: !passed };
		}
		case 'show-answer':
			if (!guided.canShowAnswer(state)) return state;
			return { ...state, guessIndex: LOGIT_SETUP.guess.answerIndex, checked: true, answerShown: true, missShown: false };
		case 'table':
			return { ...state, tableOpen: action.open };
		case 'reset':
			return initialLogitState();
	}
}

const sameState = (a: LogitState, b: LogitState): boolean => (Object.keys(a) as (keyof LogitState)[]).every((key) => a[key] === b[key]);

export function logitReducer(state: LogitState, action: LogitAction): LogitState {
	const next = step(state, action);
	// An action that changes nothing returns the same object, so React skips the render.
	return sameState(next, state) ? state : next;
}

const OFF_AND_ON: readonly boolean[] = [false, true];

/**
 * Every state a reader can reach, each once, for the sweeps in scripts/check-boards.mjs. Misses are counted up to the two
 * that offer the answer, since nothing on the board depends on more. A miss shows only on a wrong guess, and once
 * checked the guess is always the answer.
 */
export function allLogitStates(): LogitState[] {
	const { guess, hLadder, outcomes, preCheckHIndices, probabilities, stages } = LOGIT_SETUP;
	const opening = initialLogitState();
	const missCounts = indicesOf(guided.CHECKS_BEFORE_ANSWER + 1);
	const states: LogitState[] = [];
	for (const tableOpen of OFF_AND_ON) {
		for (const hIndex of preCheckHIndices) {
			for (const guessIndex of indicesOf(guess.maxIndex + 1)) {
				for (const failedChecks of missCounts) {
					const canShowMiss = failedChecks > 0 && guessIndex !== guess.answerIndex;
					for (const missShown of canShowMiss ? OFF_AND_ON : [false]) states.push({ ...opening, tableOpen, hIndex, guessIndex, failedChecks, missShown });
				}
			}
		}
		const answered = [
			...missCounts.map((failedChecks) => ({ failedChecks, answerShown: false })),
			{ failedChecks: guided.CHECKS_BEFORE_ANSWER, answerShown: true },
		].map((history) => ({ ...opening, ...history, tableOpen, checked: true, guessIndex: guess.answerIndex }));
		for (const state of answered) {
			for (const pIndex of indicesOf(probabilities.length)) {
				for (const hIndex of indicesOf(hLadder.length)) {
					for (const stage of stages) for (const outcome of outcomes) states.push({ ...state, pIndex, hIndex, stage, outcome });
				}
			}
		}
	}
	return states;
}
