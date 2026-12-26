// The honest-forecast board's state and every transition, as a pure reducer: what waits for Check (the rules, the chance
// of rain, the Tangent switch and most forecasts), how long a miss stays, and what the log rule does to a forecast of 0 or
// 1. React only stores the result, so scripts/check-boards.mjs checks it. Design and reasoning: decision 0036.
import type { Fraction } from '../boardMath.ts';
import type { LaterSetupId } from '../functionCurve/setups.ts';
import * as guided from '../guided/guided.ts';
import type { Rule } from './forecastModel.ts';
import { FORECAST_SETUP, MAX_CHANCE_INDEX, MAX_FORECAST_INDEX, MIN_CHANCE_INDEX, chanceAt, forecastAt, forecastIndicesFor, guessAt } from './forecastSetups.ts';

export interface ForecastState extends guided.CheckProgress {
	setupId: LaterSetupId;
	rule: Rule;
	/** Twentieths: index 12 is a forecast of 0.6. */
	forecastIndex: number;
	/** Tenths: index 10 is a guess of 1. */
	guessIndex: number;
	/** The chance of rain in tenths, 1 to 9. The question is about the opening one. */
	chanceIndex: number;
	tangentOn: boolean;
	tableOpen: boolean;
	/**
	 * The guess the miss on show is about, in tenths. It stays through slider moves, until the next Check, the shown answer
	 * or Reset: it names its guess, so it stays true, and it tells the reader to move the very slider that would clear it.
	 */
	missedGuess: number | null;
	/** The answer came from "Show the answer", not from a pass. */
	answerShown: boolean;
	/** Said once: the log rule leaves out this end, so the forecast moved off it. */
	notice: 'from-0' | 'from-1' | null;
}

export type ForecastAction =
	| { type: 'guess'; index: number }
	| { type: 'forecast'; index: number }
	| { type: 'chance'; index: number }
	| { type: 'rule'; rule: Rule }
	| { type: 'tangent'; on: boolean }
	| { type: 'check' }
	| { type: 'show-answer' }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

export const forecastCovered = (state: ForecastState): boolean => !state.checked;
export const forecastOf = (state: ForecastState): Fraction => forecastAt(state.forecastIndex);
export const guessOf = (state: ForecastState): Fraction => guessAt(state.guessIndex);
export const chanceOf = (state: ForecastState): Fraction => chanceAt(state.chanceIndex);

/** The forecasts on offer: four before Check, then every one the rule can charge. */
export const allowedForecasts = (state: ForecastState): readonly number[] =>
	forecastCovered(state) ? FORECAST_SETUP.preCheckForecastIndices : forecastIndicesFor(state.rule);

/** Where the forecast stands among those on offer, which is what its slider counts. */
export const forecastPosition = (state: ForecastState): number => allowedForecasts(state).indexOf(state.forecastIndex);

export function initialForecastState(): ForecastState {
	return {
		setupId: FORECAST_SETUP.id,
		checked: false,
		failedChecks: 0,
		rule: FORECAST_SETUP.openingRule,
		forecastIndex: FORECAST_SETUP.openingForecastIndex,
		guessIndex: FORECAST_SETUP.guess.openingIndex,
		chanceIndex: FORECAST_SETUP.openingChanceIndex,
		tangentOn: false,
		tableOpen: false,
		missedGuess: null,
		answerShown: false,
		notice: null,
	};
}

function assertIndex(what: string, index: number, high: number, low = 0): void {
	if (!Number.isInteger(index) || index < low || index > high) throw new Error(`FunctionCurveForecast: ${what} ${index} is outside ${low} to ${high}`);
}

/** Changes the rule and keeps the forecast, unless the new rule can't charge it: then it moves one step in from its end. */
function pickRule(state: ForecastState, rule: Rule): ForecastState {
	const offered = forecastIndicesFor(rule);
	if (offered.includes(state.forecastIndex)) return { ...state, rule };
	const fromZero = state.forecastIndex === 0;
	return { ...state, rule, forecastIndex: fromZero ? offered[0] : offered[offered.length - 1], notice: fromZero ? 'from-0' : 'from-1' };
}

/** A value off its grid throws; what waits for Check is ignored until then, and the guess is ignored after it. */
function step(state: ForecastState, action: ForecastAction): ForecastState {
	switch (action.type) {
		case 'guess':
			assertIndex('guess index', action.index, FORECAST_SETUP.guess.maxIndex);
			return state.checked ? state : { ...state, guessIndex: action.index };
		case 'forecast':
			assertIndex('forecast index', action.index, MAX_FORECAST_INDEX);
			return allowedForecasts(state).includes(action.index) ? { ...state, forecastIndex: action.index } : state;
		case 'chance':
			assertIndex('chance index', action.index, MAX_CHANCE_INDEX, MIN_CHANCE_INDEX);
			return forecastCovered(state) ? state : { ...state, chanceIndex: action.index };
		case 'rule':
			if (!FORECAST_SETUP.rules.includes(action.rule)) throw new Error(`FunctionCurveForecast: no rule "${action.rule}"`);
			return forecastCovered(state) ? state : pickRule(state, action.rule);
		case 'tangent':
			return forecastCovered(state) ? state : { ...state, tangentOn: action.on };
		case 'check': {
			if (state.checked) return state;
			const passed = state.guessIndex === FORECAST_SETUP.guess.answerIndex;
			return { ...state, ...guided.recordCheck(state, passed, FORECAST_SETUP.checkMode), missedGuess: passed ? null : state.guessIndex };
		}
		case 'show-answer':
			if (!guided.canShowAnswer(state)) return state;
			return { ...state, guessIndex: FORECAST_SETUP.guess.answerIndex, checked: true, answerShown: true, missedGuess: null };
		case 'table':
			return { ...state, tableOpen: action.open };
		case 'reset':
			return initialForecastState();
	}
}

const sameState = (a: ForecastState, b: ForecastState): boolean => (Object.keys(a) as (keyof ForecastState)[]).every((key) => a[key] === b[key]);

/**
 * Every action clears a notice but one: a press on the rule already on changes nothing, so the board can answer that the
 * rule is already showing. An action that changes nothing returns the same object.
 */
export function forecastReducer(state: ForecastState, action: ForecastAction): ForecastState {
	if (action.type === 'rule' && action.rule === state.rule) return state;
	const next = step({ ...state, notice: null }, action);
	return sameState(next, state) ? state : next;
}

const indicesUpTo = (high: number, low = 0): readonly number[] => Array.from({ length: high - low + 1 }, (_, offset) => low + offset);

/** Every action the controls can send. */
const allForecastActions = (): readonly ForecastAction[] => [
	...indicesUpTo(FORECAST_SETUP.guess.maxIndex).map((index) => ({ type: 'guess', index }) as const),
	...indicesUpTo(MAX_FORECAST_INDEX).map((index) => ({ type: 'forecast', index }) as const),
	...indicesUpTo(MAX_CHANCE_INDEX, MIN_CHANCE_INDEX).map((index) => ({ type: 'chance', index }) as const),
	...FORECAST_SETUP.rules.map((rule) => ({ type: 'rule', rule }) as const),
	...[true, false].flatMap((on) => [{ type: 'tangent', on } as const, { type: 'table', open: on } as const]),
	{ type: 'check' },
	{ type: 'show-answer' },
	{ type: 'reset' },
];

/**
 * Every state a reader can reach, each once, for the sweeps in scripts/check-boards.mjs: the reducer's own walk from the
 * opening through every action. Misses are counted up to the two that offer the answer, since nothing on the board
 * depends on more.
 */
export function allForecastStates(): ForecastState[] {
	const actions = allForecastActions();
	const opening = initialForecastState();
	const reached = new Map([[JSON.stringify(opening), opening]]);
	// A Map's loop also visits what is added while it runs.
	for (const state of reached.values()) {
		for (const action of actions) {
			const next = forecastReducer(state, action);
			const counted = { ...next, failedChecks: Math.min(next.failedChecks, guided.CHECKS_BEFORE_ANSWER) };
			const key = JSON.stringify(counted);
			if (!reached.has(key)) reached.set(key, counted);
		}
	}
	return [...reached.values()];
}
