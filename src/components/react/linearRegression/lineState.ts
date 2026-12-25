// The line family's state and every transition, as a pure reducer: the reveal waits until the line has moved once, and
// Reset returns to the opening. React only stores the result, so scripts/check-boards.mjs checks it. Design and
// reasoning: decision 0032.
import type { CheckProgress } from '../guided/guided.ts';
import { LINE_SETUPS, LINE_SIDES, type LineSetup, type LineSide, type LineValues } from './lineSetups.ts';
import { clampToRange, type PlanePoint } from './scene.ts';
import type { LineSetupId } from './setupIds.ts';

export interface LineState extends CheckProgress, LineValues {
	readonly setupId: LineSetupId;
	/** The line has moved at least once since the opening. It stays true when the line is moved back; only Reset clears it. */
	readonly moved: boolean;
	/** The reveal was pressed before the line had moved, and it hasn't moved since. */
	readonly refused: boolean;
	readonly tableOpen: boolean;
}

export type LineAction =
	| { type: 'line'; side: LineSide; value: number }
	/** "Show the least-squares line". Named `check` because useGuidedBoard moves focus to the verdict for that type. */
	| { type: 'check' }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

export function initialLineState(setupId: LineSetupId): LineState {
	return { setupId, ...LINE_SETUPS[setupId].opening, moved: false, checked: false, failedChecks: 0, refused: false, tableOpen: false };
}

/** A value from a slider or a drag, as the line can hold it: whole and inside the slider range. */
function snappedValue({ slider }: LineSetup, value: number): number {
	if (!Number.isFinite(value)) throw new Error(`LinearRegression: ${value} is not a value for the line`);
	return clampToRange(Math.round(value), slider);
}

/** The side a handle of the plane stands for. */
export function handleSide(id: string): LineSide {
	const side = LINE_SIDES.find((known) => known === id);
	if (!side) throw new Error(`LinearRegression: no handle "${id}"`);
	return side;
}

/** Where a dragged handle may go: up and down at its own height, on the values its slider has. */
export function constrainLine(setup: LineSetup, id: string, point: PlanePoint): PlanePoint {
	const side = handleSide(id);
	return [setup.handleHeights[side], snappedValue(setup, point[1])];
}

function step(state: LineState, action: LineAction): LineState {
	switch (action.type) {
		case 'line': {
			const value = snappedValue(LINE_SETUPS[state.setupId], action.value);
			return value === state[action.side] ? state : { ...state, [action.side]: value, moved: true, refused: false };
		}
		case 'check':
			if (state.checked) return state;
			if (!state.moved) return { ...state, refused: true };
			// Set here, not by guided.ts's recordCheck: importing it would give 14 published pages one more file to load.
			return { ...state, checked: true };
		case 'table':
			return { ...state, tableOpen: action.open };
		case 'reset':
			return initialLineState(state.setupId);
	}
}

const sameState = (a: LineState, b: LineState): boolean => (Object.keys(a) as (keyof LineState)[]).every((key) => a[key] === b[key]);

export function lineReducer(state: LineState, action: LineAction): LineState {
	const next = step(state, action);
	// An action that changes nothing returns the same object, so React skips the render.
	return sameState(next, state) ? state : next;
}

const sliderValues = ({ slider }: LineSetup): readonly number[] =>
	Array.from({ length: Math.floor((slider.max - slider.min) / slider.step) + 1 }, (_, index) => slider.min + index * slider.step);

/** Every line the two sliders can set, for the sweeps in scripts/check-boards.mjs. */
export function allLines(setup: LineSetup): readonly LineValues[] {
	const values = sliderValues(setup);
	return values.flatMap((left) => values.map((right) => ({ left, right })));
}

/** Every state a reader can reach, each once, found by walking the reducer from the opening through every action. */
export function allLineStates(setupId: LineSetupId): readonly LineState[] {
	const actions: readonly LineAction[] = [
		{ type: 'check' },
		{ type: 'table', open: true },
		{ type: 'table', open: false },
		{ type: 'reset' },
		...LINE_SIDES.flatMap((side) => sliderValues(LINE_SETUPS[setupId]).map((value): LineAction => ({ type: 'line', side, value }))),
	];
	const keyOf = (state: LineState) => Object.values(state).join();
	const opening = initialLineState(setupId);
	const found = new Map([[keyOf(opening), opening]]);
	// A Map's iteration also visits the entries added while it runs, so this ends once no action leads anywhere new.
	for (const state of found.values()) {
		for (const action of actions) {
			const next = lineReducer(state, action);
			if (next !== state && !found.has(keyOf(next))) found.set(keyOf(next), next);
		}
	}
	return [...found.values()];
}
