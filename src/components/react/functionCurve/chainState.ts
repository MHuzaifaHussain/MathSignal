// The chain board's state and every transition, as a pure reducer: what waits for Check (short rulers, Point x, the
// presets, the Tangent switch), what a preset keeps, and that Reset returns to the pinned opening. React only stores
// the result, so scripts/check-boards.mjs checks it. Design and reasoning: decision 0026.
import type { Fraction } from '../boardMath.ts';
import * as guided from '../guided/guided.ts';
import { ALL_CHAIN_H, CHAIN_GUESS, CHAIN_LADDER, CHAIN_OPENING, CHAIN_PRE_CHECK, CHAIN_PRESETS, chainRulers, type ChainLink, type ChainPreset, type ChainPresetId, type ChainRulers } from './chainSetups.ts';
import { pointValue } from './setups.ts';

export interface ChainState extends guided.CheckProgress {
	setupId: 'chain-of-rulers';
	preset: ChainPresetId;
	/** 2x as a signed integer. */
	xIndex: number;
	/** An index on CHAIN_LADDER, before Check too, so Check never moves the ruler. */
	hIndex: number;
	/** Half steps: index 16 is slope 8. */
	guessIndex: number;
	/** The view: the inner link, the outer link or the whole chain. */
	link: ChainLink;
	/** The Tangent switch, after Check: draws the current link's tangent. */
	tangentOn: boolean;
	tableOpen: boolean;
	/** A wrong Check's verdict is on show; any change of value clears it. */
	missShown: boolean;
	/** The answer came from "Show the answer", not from a pass. */
	answerShown: boolean;
}

export type ChainSliderKey = 'guess' | 'h' | 'point';

export type ChainAction =
	| { type: 'guess'; index: number }
	| { type: 'h'; index: number }
	| { type: 'point'; xIndex: number }
	| { type: 'link'; link: ChainLink }
	| { type: 'tangent'; on: boolean }
	| { type: 'preset'; id: ChainPresetId }
	| { type: 'check' }
	| { type: 'show-answer' }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

export const chainCovered = (state: ChainState): boolean => !state.checked;
export const chainPresetOf = (state: ChainState): ChainPreset => CHAIN_PRESETS[state.preset];
export const chainPointOf = (state: ChainState): Fraction => pointValue(state.xIndex);
export const chainHOf = (state: ChainState): Fraction => CHAIN_LADDER[state.hIndex];
export const chainRulersOf = (state: ChainState): ChainRulers => chainRulers(chainPresetOf(state), chainPointOf(state), chainHOf(state));
/** True when the switch draws the tangent: it is on, and Check has uncovered it. */
export const drawsChainTangent = (state: ChainState): boolean => state.tangentOn && !chainCovered(state);

export function initialChainState(): ChainState {
	const preset = CHAIN_PRESETS[CHAIN_OPENING.preset];
	return {
		setupId: 'chain-of-rulers',
		checked: false,
		failedChecks: 0,
		preset: preset.id,
		xIndex: preset.xIndex,
		hIndex: CHAIN_OPENING.hIndex,
		guessIndex: CHAIN_GUESS.openingIndex,
		link: CHAIN_OPENING.link,
		tangentOn: false,
		tableOpen: false,
		missShown: false,
		answerShown: false,
	};
}

/** The ruler lengths the reader may pick now: the 6 long ones before Check, all 10 after. */
export const allowedChainH = (state: ChainState): readonly number[] => (chainCovered(state) ? CHAIN_PRE_CHECK : ALL_CHAIN_H);
/** Where the h slider sits: its position among the allowed rulers. */
export const chainHPosition = (state: ChainState): number => allowedChainH(state).indexOf(state.hIndex);

/** The preset the board shows now, drawn pressed, or null once the point has moved off its preset. */
export function activeChainPresetOf(state: ChainState): ChainPresetId | null {
	return chainPresetOf(state).xIndex === state.xIndex ? state.preset : null;
}

function assertIndex(what: string, index: number, low: number, high: number): void {
	if (!Number.isInteger(index) || index < low || index > high) throw new Error(`FunctionCurveChain: ${what} ${index} is outside ${low} to ${high}`);
}

/** Every value change clears a stale miss; what waits for Check is ignored until then. */
function step(state: ChainState, action: ChainAction): ChainState {
	switch (action.type) {
		case 'guess':
			if (state.checked) return state;
			assertIndex('guess index', action.index, 0, CHAIN_GUESS.maxIndex);
			return { ...state, guessIndex: action.index, missShown: false };
		case 'h':
			assertIndex('h index', action.index, 0, CHAIN_LADDER.length - 1);
			if (!allowedChainH(state).includes(action.index)) return state;
			return { ...state, hIndex: action.index, missShown: false };
		case 'point': {
			if (chainCovered(state)) return state;
			const [low, high] = chainPresetOf(state).xIndexRange;
			assertIndex('point index', action.xIndex, low, high);
			return { ...state, xIndex: action.xIndex, missShown: false };
		}
		case 'link':
			return { ...state, link: action.link };
		case 'tangent':
			return chainCovered(state) ? state : { ...state, tangentOn: action.on };
		case 'preset':
			if (chainCovered(state)) return state;
			if (!Object.hasOwn(CHAIN_PRESETS, action.id)) throw new Error(`FunctionCurveChain: no preset "${action.id}"`);
			return { ...state, preset: action.id, xIndex: CHAIN_PRESETS[action.id].xIndex };
		case 'check': {
			if (state.checked) return state;
			const passed = state.guessIndex === CHAIN_GUESS.answerIndex;
			return { ...state, ...guided.recordCheck(state, passed, 'retry'), missShown: !passed };
		}
		case 'show-answer':
			if (!guided.canShowAnswer(state)) return state;
			return { ...state, guessIndex: CHAIN_GUESS.answerIndex, checked: true, answerShown: true, missShown: false };
		case 'table':
			return { ...state, tableOpen: action.open };
		case 'reset':
			return initialChainState();
	}
}

const sameState = (a: ChainState, b: ChainState): boolean => (Object.keys(a) as (keyof ChainState)[]).every((key) => a[key] === b[key]);

export function chainReducer(state: ChainState, action: ChainAction): ChainState {
	const next = step(state, action);
	// An action that changes nothing returns the same object, so React skips the render.
	return sameState(next, state) ? state : next;
}
