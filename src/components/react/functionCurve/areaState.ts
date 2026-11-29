// The area boards' state and every transition, as a pure reducer: what waits for Check (on strips-to-area 8 strips
// and more, Middle, the Area stage and the presets; on area-so-far To past 1 and the Area-so-far curve stage) and that
// Reset returns to the opening. React only stores the result, so scripts/check-boards.mjs checks it. Design and
// reasoning: decision 0026.
import type { Fraction } from '../boardMath.ts';
import * as guided from '../guided/guided.ts';
import type { StripRule } from './area.ts';
import {
	AREA_PRESETS,
	FASTEST_ANSWER,
	FASTEST_CHOICES,
	PRE_CHECK_STRIPS,
	PRE_CHECK_TO,
	STRIPS_GUESS,
	STRIPS_OPENING,
	STRIP_COUNTS,
	STRIP_RULES,
	TO_OPENING_INDEX,
	TO_STOPS,
	type AreaPreset,
	type AreaPresetId,
	type FastestChoice,
} from './areaSetups.ts';

export type AreaSetupId = 'strips-to-area' | 'area-so-far';
export type StripsStage = 'strips' | 'area';
export type ToStage = 'area' | 'area-so-far';
export type AreaStage = StripsStage | ToStage;

export interface StripsState extends guided.CheckProgress {
	setupId: 'strips-to-area';
	preset: AreaPresetId;
	/** An index on STRIP_COUNTS, before Check too, so Check never moves the strips. */
	stripIndex: number;
	rule: StripRule;
	/** Sixteenths: index 5 is 0.3125. */
	guessIndex: number;
	/** Strips, or after Check the shaded area. */
	stage: StripsStage;
	tableOpen: boolean;
	/** A wrong Check's verdict is on show; any change of value clears it. */
	missShown: boolean;
	/** The answer came from "Show the answer", not from a pass. */
	answerShown: boolean;
}

export interface ToState extends guided.CheckProgress {
	setupId: 'area-so-far';
	/** An index on TO_STOPS, before Check too, so Check never moves To. */
	toIndex: number;
	choice: FastestChoice | null;
	/** The shaded area, or after Check the area-so-far curve in the lower panel too. */
	stage: ToStage;
	tableOpen: boolean;
	/** Check was pressed with no choice; picking one clears it. */
	refused: boolean;
}

export type AreaState = StripsState | ToState;

export type AreaAction =
	| { type: 'strips'; index: number }
	| { type: 'rule'; rule: StripRule }
	| { type: 'guess'; index: number }
	| { type: 'to'; index: number }
	| { type: 'choice'; choice: FastestChoice }
	| { type: 'stage'; stage: AreaStage }
	| { type: 'preset'; id: AreaPresetId }
	| { type: 'check' }
	| { type: 'show-answer' }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

export type AreaSliderKey = 'guess' | 'strips' | 'to';

export const stripsCovered = (state: AreaState): boolean => !state.checked;
export const areaPresetOf = (state: StripsState): AreaPreset => AREA_PRESETS[state.preset];
export const stripCountOf = (state: StripsState): number => STRIP_COUNTS[state.stripIndex];
export const toOf = (state: ToState): Fraction => TO_STOPS[state.toIndex];

/** Throws unless the setup is one of this module's. */
export function assertAreaSetup(setupId: string): asserts setupId is AreaSetupId {
	if (setupId !== 'strips-to-area' && setupId !== 'area-so-far') throw new Error(`FunctionCurveArea: no area setup "${setupId}"`);
}

const initialToState = (): ToState => ({ setupId: 'area-so-far', checked: false, failedChecks: 0, toIndex: TO_OPENING_INDEX, choice: null, stage: 'area', tableOpen: false, refused: false });

const initialStripsState = (): StripsState => ({
	setupId: 'strips-to-area',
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
});

export function initialAreaState(setupId: string): AreaState {
	assertAreaSetup(setupId);
	return setupId === 'area-so-far' ? initialToState() : initialStripsState();
}

const PRE_CHECK_INDICES: readonly number[] = PRE_CHECK_STRIPS.map((n) => STRIP_COUNTS.indexOf(n));
const ALL_INDICES: readonly number[] = STRIP_COUNTS.map((_, index) => index);
const ALL_TO: readonly number[] = TO_STOPS.map((_, index) => index);

/** The strip counts the reader may pick now, as indices on STRIP_COUNTS: 1, 2 and 4 before Check, all 7 after. */
export const allowedStrips = (state: StripsState): readonly number[] => (stripsCovered(state) ? PRE_CHECK_INDICES : ALL_INDICES);
/** Where the Strips slider sits: its position among the allowed counts. */
export const stripsPosition = (state: StripsState): number => allowedStrips(state).indexOf(state.stripIndex);
/** The strip heights on offer: left and right edges, and middles after Check. */
export const allowedRules = (state: StripsState): readonly StripRule[] => (stripsCovered(state) ? STRIP_RULES.filter((rule) => rule !== 'middle') : STRIP_RULES);
/** The To stops the reader may pick now, as indices on TO_STOPS: 0, 0.5 and 1 before Check, all 6 after. */
export const allowedTo = (state: ToState): readonly number[] => (stripsCovered(state) ? PRE_CHECK_TO : ALL_TO);
/** Where the To slider sits: its position among the allowed stops. */
export const toPosition = (state: ToState): number => allowedTo(state).indexOf(state.toIndex);

function assertIndex(what: string, index: number, low: number, high: number): void {
	if (!Number.isInteger(index) || index < low || index > high) throw new Error(`FunctionCurveArea: ${what} ${index} is outside ${low} to ${high}`);
}

const isStripsStage = (stage: AreaStage): stage is StripsStage => stage === 'strips' || stage === 'area';
const isToStage = (stage: AreaStage): stage is ToStage => stage === 'area' || stage === 'area-so-far';

/** strips-to-area: every value change clears a stale miss; what waits for Check is ignored until then. */
function stripsStep(state: StripsState, action: AreaAction): StripsState {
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
			return stripsCovered(state) || !isStripsStage(action.stage) ? state : { ...state, stage: action.stage };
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
			return initialStripsState();
		case 'to':
		case 'choice':
			throw new Error(`FunctionCurveArea: strips-to-area has no "${action.type}" action`);
	}
}

/** area-so-far (once): the choice is fixed by Check, and Check with no choice is refused until one is picked. */
function toStep(state: ToState, action: AreaAction): ToState {
	switch (action.type) {
		case 'to':
			assertIndex('To index', action.index, 0, TO_STOPS.length - 1);
			if (!allowedTo(state).includes(action.index)) return state;
			return { ...state, toIndex: action.index };
		case 'choice':
			if (state.checked) return state;
			if (!FASTEST_CHOICES.includes(action.choice)) throw new Error(`FunctionCurveArea: no choice "${action.choice}"`);
			return { ...state, choice: action.choice, refused: false };
		case 'stage':
			return stripsCovered(state) || !isToStage(action.stage) ? state : { ...state, stage: action.stage };
		case 'check':
			if (state.checked) return state;
			if (state.choice === null) return { ...state, refused: true };
			return { ...state, ...guided.recordCheck(state, state.choice === FASTEST_ANSWER, 'once'), refused: false };
		case 'show-answer':
			// A one-shot Check always answers, so there is never an answer to show.
			return state;
		case 'table':
			return { ...state, tableOpen: action.open };
		case 'reset':
			return initialToState();
		case 'strips':
		case 'rule':
		case 'guess':
		case 'preset':
			throw new Error(`FunctionCurveArea: area-so-far has no "${action.type}" action`);
	}
}

const sameState = (a: AreaState, b: AreaState): boolean => (Object.keys(a) as (keyof AreaState)[]).every((key) => a[key] === b[key]);

export function areaReducer(state: AreaState, action: AreaAction): AreaState {
	const next = state.setupId === 'area-so-far' ? toStep(state, action) : stripsStep(state, action);
	// An action that changes nothing returns the same object, so React skips the render.
	return sameState(next, state) ? state : next;
}
