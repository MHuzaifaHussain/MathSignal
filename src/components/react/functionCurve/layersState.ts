// The layers board's state and every transition, as a pure reducer: before Check only v and the one-shot question;
// after it the Activation choice, the target presets and "Show the units". Check (once) never moves v, and Reset
// returns to the opening. React only stores the result, so scripts/check-boards.mjs checks it. Design and
// reasoning: decision 0026 (spec "Setup stack-layers").
import type { Fraction } from '../boardMath.ts';
import * as guided from '../guided/guided.ts';
import { layerCurve, type Activation, type ExactFunction } from './functions.ts';
import { ACTIVATIONS, OPENING_PRESET, PIVOT_ANSWER, PIVOT_OPTIONS, TARGET_PRESETS, V_OPENING_INDEX, V_STOPS, type PivotChoice, type TargetPreset, type TargetPresetId } from './layersSetups.ts';

export interface LayersState extends guided.CheckProgress {
	setupId: 'stack-layers';
	/** An index on V_STOPS, before Check too, so Check never moves v. */
	vIndex: number;
	choice: PivotChoice | null;
	/** Always 'none' before Check. */
	activation: Activation;
	preset: TargetPresetId;
	unitsOn: boolean;
	tableOpen: boolean;
	/** Check was pressed with no choice; picking one clears it. */
	refused: boolean;
}

export type LayersAction =
	| { type: 'v'; index: number }
	| { type: 'choice'; choice: PivotChoice }
	| { type: 'activation'; activation: Activation }
	| { type: 'preset'; id: TargetPresetId }
	| { type: 'units'; on: boolean }
	| { type: 'check' }
	| { type: 'show-answer' }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

export type LayersSliderKey = 'v';

export const layersCovered = (state: LayersState): boolean => !state.checked;
export const vOf = (state: LayersState): Fraction => V_STOPS[state.vIndex];
export const targetPresetOf = (state: LayersState): TargetPreset => TARGET_PRESETS[state.preset];
/** The network's output in this state, as an exact curve. */
export const outputCurveOf = (state: LayersState): ExactFunction => layerCurve(state.activation, vOf(state));

/** Throws unless the setup is this module's. */
export function assertLayersSetup(setupId: string): asserts setupId is 'stack-layers' {
	if (setupId !== 'stack-layers') throw new Error(`FunctionCurveLayers: no layers setup "${setupId}"`);
}

const initialState = (): LayersState => ({
	setupId: 'stack-layers',
	checked: false,
	failedChecks: 0,
	vIndex: V_OPENING_INDEX,
	choice: null,
	activation: 'none',
	preset: OPENING_PRESET,
	unitsOn: false,
	tableOpen: false,
	refused: false,
});

export function initialLayersState(setupId: string): LayersState {
	assertLayersSetup(setupId);
	return initialState();
}

/** True while the activation is one the reader may choose: ReLU waits for Check. */
export const activationAllowed = (state: LayersState) => (activation: Activation): boolean => activation === 'none' || !layersCovered(state);

function step(state: LayersState, action: LayersAction): LayersState {
	switch (action.type) {
		case 'v':
			if (!Number.isInteger(action.index) || action.index < 0 || action.index >= V_STOPS.length) {
				throw new Error(`FunctionCurveLayers: v index ${action.index} is outside 0 to ${V_STOPS.length - 1}`);
			}
			return { ...state, vIndex: action.index };
		case 'choice':
			if (state.checked) return state;
			if (!PIVOT_OPTIONS.some((option) => option.value === action.choice)) throw new Error(`FunctionCurveLayers: no choice "${action.choice}"`);
			return { ...state, choice: action.choice, refused: false };
		case 'activation':
			if (!ACTIVATIONS.includes(action.activation)) throw new Error(`FunctionCurveLayers: no activation "${action.activation}"`);
			return activationAllowed(state)(action.activation) ? { ...state, activation: action.activation } : state;
		case 'preset':
			if (layersCovered(state)) return state;
			if (!Object.hasOwn(TARGET_PRESETS, action.id)) throw new Error(`FunctionCurveLayers: no preset "${action.id}"`);
			return { ...state, preset: action.id };
		case 'units':
			return layersCovered(state) ? state : { ...state, unitsOn: action.on };
		case 'check':
			if (state.checked) return state;
			if (state.choice === null) return { ...state, refused: true };
			return { ...state, ...guided.recordCheck(state, state.choice === PIVOT_ANSWER, 'once'), refused: false };
		case 'show-answer':
			// A one-shot Check always answers, so there is never an answer to show.
			return state;
		case 'table':
			return { ...state, tableOpen: action.open };
		case 'reset':
			return initialState();
	}
}

const sameState = (a: LayersState, b: LayersState): boolean => (Object.keys(a) as (keyof LayersState)[]).every((key) => a[key] === b[key]);

export function layersReducer(state: LayersState, action: LayersAction): LayersState {
	const next = step(state, action);
	// An action that changes nothing returns the same object, so React skips the render.
	return sameState(next, state) ? state : next;
}
