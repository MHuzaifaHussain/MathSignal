// The doubling jar's state and every transition, as a pure reducer: what waits for Check (half nights, nights past 6,
// the stages, the presets and the Target ladder), that Log scale is never shown on Base e, and that Reset returns to
// the opening. React only stores the result, so scripts/check-boards.mjs checks it. Design and reasoning: decision
// 0026 (spec "Setup doubling-jar").
import type { Fraction } from '../boardMath.ts';
import * as guided from '../guided/guided.ts';
import {
	JAR_GUESS,
	JAR_OPENING_PRESET,
	JAR_PRESETS,
	NIGHT_OPENING_INDEX,
	PRE_CHECK_NIGHT_INDICES,
	TARGETS,
	TARGET_OPENING_INDEX,
	nightValue,
	type JarPreset,
	type JarPresetId,
	type JarStage,
} from './jarSetups.ts';

export interface JarState extends guided.CheckProgress {
	setupId: 'doubling-jar';
	preset: JarPresetId;
	/** Half nights: index 19 is night 9.5. Before Check only whole nights 0 to 6, so Check never moves the night. */
	nightIndex: number;
	/** An index on TARGETS, for Backward. */
	targetIndex: number;
	/** An index on JAR_GUESS.nights: index 3 is night 10. */
	guessIndex: number;
	stage: JarStage;
	tableOpen: boolean;
	/** A wrong Check's verdict is on show; any change of value clears it. */
	missShown: boolean;
	/** The answer came from "Show the answer", not from a pass. */
	answerShown: boolean;
	/** Said once: choosing Base e while on Log scale moved the board to Jar. The next action clears it. */
	notice: 'log-scale-base-e' | null;
}

export type JarAction =
	| { type: 'night'; index: number }
	| { type: 'target'; index: number }
	| { type: 'guess'; index: number }
	| { type: 'stage'; stage: JarStage }
	| { type: 'preset'; id: JarPresetId }
	| { type: 'check' }
	| { type: 'show-answer' }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

export type JarSliderKey = 'night' | 'target' | 'guess';

export const jarCovered = (state: JarState): boolean => !state.checked;
export const jarPresetOf = (state: JarState): JarPreset => JAR_PRESETS[state.preset];
export const nightOf = (state: JarState): Fraction => nightValue(state.nightIndex);
export const targetOf = (state: JarState): number => TARGETS[state.targetIndex];
export const guessNightOf = (state: JarState): number => JAR_GUESS.nights[state.guessIndex];

/** Throws unless the setup is the jar's. */
export function assertJarSetup(setupId: string): asserts setupId is 'doubling-jar' {
	if (setupId !== 'doubling-jar') throw new Error(`FunctionCurveJar: no jar setup "${setupId}"`);
}

const initialJar = (): JarState => ({
	setupId: 'doubling-jar',
	checked: false,
	failedChecks: 0,
	preset: JAR_OPENING_PRESET,
	nightIndex: NIGHT_OPENING_INDEX,
	targetIndex: TARGET_OPENING_INDEX,
	guessIndex: JAR_GUESS.openingIndex,
	stage: 'jar',
	tableOpen: false,
	missShown: false,
	answerShown: false,
	notice: null,
});

export function initialJarState(setupId: string): JarState {
	assertJarSetup(setupId);
	return initialJar();
}

/** The night indices the reader may pick now: whole nights 0 to 6 before Check, every half night of the preset after. */
export function allowedNights(state: JarState): readonly number[] {
	if (jarCovered(state)) return PRE_CHECK_NIGHT_INDICES;
	return Array.from({ length: jarPresetOf(state).maxNightIndex + 1 }, (_, index) => index);
}
/** Where the Night slider sits: its position among the allowed nights. */
export const nightPosition = (state: JarState): number => allowedNights(state).indexOf(state.nightIndex);

/** The stages on offer: Jar alone before Check; Jar and Backward after, and Log scale except on Base e (ruling 8). */
export function stageAllowed(state: JarState): (stage: JarStage) => boolean {
	return (stage) => {
		if (stage === 'jar') return true;
		if (jarCovered(state)) return false;
		return stage === 'backward' || jarPresetOf(state).logPlane !== null;
	};
}

function assertIndex(what: string, index: number, low: number, high: number): void {
	if (!Number.isInteger(index) || index < low || index > high) throw new Error(`FunctionCurveJar: ${what} ${index} is outside ${low} to ${high}`);
}

/** A preset press keeps the stage and the target and puts the night on the preset's own; Log scale gives way on Base e. */
function pickPreset(state: JarState, id: JarPresetId): JarState {
	if (!Object.hasOwn(JAR_PRESETS, id)) throw new Error(`FunctionCurveJar: no preset "${id}"`);
	const moved = { ...state, preset: id, nightIndex: JAR_PRESETS[id].pinnedNightIndex };
	if (state.stage === 'log-scale' && JAR_PRESETS[id].logPlane === null) return { ...moved, stage: 'jar', notice: 'log-scale-base-e' };
	return moved;
}

function step(state: JarState, action: JarAction): JarState {
	switch (action.type) {
		case 'night':
			assertIndex('night index', action.index, 0, Math.max(...Object.values(JAR_PRESETS).map((preset) => preset.maxNightIndex)));
			if (!allowedNights(state).includes(action.index)) return state;
			return { ...state, nightIndex: action.index, missShown: false };
		case 'target':
			assertIndex('target index', action.index, 0, TARGETS.length - 1);
			return jarCovered(state) ? state : { ...state, targetIndex: action.index };
		case 'guess':
			if (state.checked) return state;
			assertIndex('guess index', action.index, 0, JAR_GUESS.nights.length - 1);
			return { ...state, guessIndex: action.index, missShown: false };
		case 'stage':
			return stageAllowed(state)(action.stage) ? { ...state, stage: action.stage } : state;
		case 'preset':
			return jarCovered(state) ? state : pickPreset(state, action.id);
		case 'check': {
			if (state.checked) return state;
			const passed = state.guessIndex === JAR_GUESS.answerIndex;
			return { ...state, ...guided.recordCheck(state, passed, 'retry'), missShown: !passed };
		}
		case 'show-answer':
			if (!guided.canShowAnswer(state)) return state;
			return { ...state, guessIndex: JAR_GUESS.answerIndex, checked: true, answerShown: true, missShown: false };
		case 'table':
			return { ...state, tableOpen: action.open };
		case 'reset':
			return initialJar();
	}
}

const sameState = (a: JarState, b: JarState): boolean => (Object.keys(a) as (keyof JarState)[]).every((key) => a[key] === b[key]);

/** Every action clears a notice; the action itself may raise one. An action that changes nothing returns the same object. */
export function jarReducer(state: JarState, action: JarAction): JarState {
	const next = step({ ...state, notice: null }, action);
	return sameState(next, state) ? state : next;
}
