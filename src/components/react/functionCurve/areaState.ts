// The area boards' state and every transition, as a pure reducer: what waits for Check (8 strips and more, Middle,
// the Area stage, the presets) and that Reset returns to the opening. React only stores the result, so
// scripts/check-boards.mjs checks it. area-so-far's state joins this module with its own setup. Design and reasoning:
// decision 0026.
import * as guided from '../guided/guided.ts';
import type { StripRule } from './area.ts';
import { AREA_PRESETS, PRE_CHECK_STRIPS, STRIPS_GUESS, STRIPS_OPENING, STRIP_COUNTS, STRIP_RULES, type AreaPreset, type AreaPresetId } from './areaSetups.ts';

export type AreaSetupId = 'strips-to-area';
export type AreaStage = 'strips' | 'area';

export interface StripsState extends guided.CheckProgress {
	setupId: 'strips-to-area';
	preset: AreaPresetId;
	/** An index on STRIP_COUNTS, before Check too, so Check never moves the strips. */
	stripIndex: number;
	rule: StripRule;
	/** Sixteenths: index 5 is 0.3125. */
	guessIndex: number;
	/** Strips, or after Check the shaded area. */
	stage: AreaStage;
	tableOpen: boolean;
	/** A wrong Check's verdict is on show; any change of value clears it. */
	missShown: boolean;
	/** The answer came from "Show the answer", not from a pass. */
	answerShown: boolean;
}

export type AreaState = StripsState;

export type AreaAction =
	| { type: 'strips'; index: number }
	| { type: 'rule'; rule: StripRule }
	| { type: 'guess'; index: number }
	| { type: 'stage'; stage: AreaStage }
	| { type: 'preset'; id: AreaPresetId }
	| { type: 'check' }
	| { type: 'show-answer' }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

export type AreaSliderKey = 'guess' | 'strips';

export const stripsCovered = (state: AreaState): boolean => !state.checked;
export const areaPresetOf = (state: AreaState): AreaPreset => AREA_PRESETS[state.preset];
export const stripCountOf = (state: AreaState): number => STRIP_COUNTS[state.stripIndex];

/** Throws unless the setup is one this module has built: area-so-far's state lands with its own setup. */
export function assertAreaSetup(setupId: string): asserts setupId is AreaSetupId {
	if (setupId !== 'strips-to-area') throw new Error(`FunctionCurveArea: setup "${setupId}" is not built yet`);
}

export function initialAreaState(setupId: string): AreaState {
	assertAreaSetup(setupId);
	return {
		setupId,
		checked: false,
		failedChecks: 0,
		preset: STRIPS_OPENING.preset,
		stripIndex: STRIPS_OPENING.stripIndex,
		rule: STRIPS_OPENING.rule,
		guessIndex: STRIPS_GUESS.openingIndex,
		stage: 'strips',
		tableOpen: false,
		missShown: false,
		answerShown: false,
	};
}

const PRE_CHECK_INDICES: readonly number[] = PRE_CHECK_STRIPS.map((n) => STRIP_COUNTS.indexOf(n));
const ALL_INDICES: readonly number[] = STRIP_COUNTS.map((_, index) => index);

/** The strip counts the reader may pick now, as indices on STRIP_COUNTS: 1, 2 and 4 before Check, all 7 after. */
export const allowedStrips = (state: AreaState): readonly number[] => (stripsCovered(state) ? PRE_CHECK_INDICES : ALL_INDICES);
/** Where the Strips slider sits: its position among the allowed counts. */
export const stripsPosition = (state: AreaState): number => allowedStrips(state).indexOf(state.stripIndex);
/** The strip heights on offer: left and right edges, and middles after Check. */
export const allowedRules = (state: AreaState): readonly StripRule[] => (stripsCovered(state) ? STRIP_RULES.filter((rule) => rule !== 'middle') : STRIP_RULES);

function assertIndex(what: string, index: number, low: number, high: number): void {
	if (!Number.isInteger(index) || index < low || index > high) throw new Error(`FunctionCurveArea: ${what} ${index} is outside ${low} to ${high}`);
}

/** Every value change clears a stale miss; what waits for Check is ignored until then. */
function step(state: AreaState, action: AreaAction): AreaState {
	switch (action.type) {
		case 'strips':
			assertIndex('strip index', action.index, 0, STRIP_COUNTS.length - 1);
			if (!allowedStrips(state).includes(action.index)) return state;
			return { ...state, stripIndex: action.index, missShown: false };
		case 'rule':
			if (!allowedRules(state).includes(action.rule)) return state;
			return { ...state, rule: action.rule, missShown: false };
		case 'guess':
			if (state.checked) return state;
			assertIndex('guess index', action.index, 0, STRIPS_GUESS.maxIndex);
			return { ...state, guessIndex: action.index, missShown: false };
		case 'stage':
			return stripsCovered(state) ? state : { ...state, stage: action.stage };
		case 'preset':
			if (stripsCovered(state)) return state;
			if (!Object.hasOwn(AREA_PRESETS, action.id)) throw new Error(`FunctionCurveArea: no preset "${action.id}"`);
			return { ...state, preset: action.id };
		case 'check': {
			if (state.checked) return state;
			const passed = state.guessIndex === STRIPS_GUESS.answerIndex;
			return { ...state, ...guided.recordCheck(state, passed, 'retry'), missShown: !passed };
		}
		case 'show-answer':
			if (!guided.canShowAnswer(state)) return state;
			return { ...state, guessIndex: STRIPS_GUESS.answerIndex, checked: true, answerShown: true, missShown: false };
		case 'table':
			return { ...state, tableOpen: action.open };
		case 'reset':
			return initialAreaState(state.setupId);
	}
}

const sameState = (a: AreaState, b: AreaState): boolean => (Object.keys(a) as (keyof AreaState)[]).every((key) => a[key] === b[key]);

export function areaReducer(state: AreaState, action: AreaAction): AreaState {
	const next = step(state, action);
	// An action that changes nothing returns the same object, so React skips the render.
	return sameState(next, state) ? state : next;
}
