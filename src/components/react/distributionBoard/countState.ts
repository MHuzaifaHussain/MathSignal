// The count mode's state and every transition, as a pure reducer (decision 0027). The rules (where the read pair stops,
// when a ghost is made) live here, so scripts/check-boards.mjs checks them.
import type { Fraction } from '../boardMath.ts';
import type { CheckProgress } from '../guided/guided.ts';
import type { CountModel } from './countFamilies.ts';
import { countModelAt, getCountSetup, lastRead, type CountPreset, type CountSetup, type CountSetupId } from './countSetups.ts';

/** Why a press was refused; the board says the matching sentence. */
export type CountRefusal = 'read-first' | 'read-last';

export interface CountState extends CheckProgress {
	readonly setupId: CountSetupId;
	/** The dial's position in the setup's values. */
	readonly dial: number;
	/** The value "Read the bar for" points at; the lump's first value stands for the lump. */
	readonly read: number;
	readonly spreadShown: boolean;
	/** The previous preset's variance, kept exact so its σ reads like the live one (0018 item 7). */
	readonly ghost: { readonly variance: Fraction; readonly preset: string } | null;
	/** "Table view" (decision 0017): off at the start and after Reset. */
	readonly tableOpen: boolean;
	readonly refusal: CountRefusal | null;
}

export type CountAction =
	| { type: 'dial'; index: number }
	| { type: 'read'; direction: 1 | -1 }
	| { type: 'spread'; on: boolean }
	| { type: 'preset'; id: string }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

export type CountControlId = 'dial' | 'read' | 'spread' | 'presets' | 'table';

export const countSetupOf = (state: CountState): CountSetup => getCountSetup(state.setupId);
export const countModelOf = (state: CountState): CountModel => countModelAt(countSetupOf(state), state.dial);
/** λ at the dial's position. */
export const parameterOf = (state: CountState): Fraction => countSetupOf(state).dial.values[state.dial];
export const readsLump = (state: CountState): boolean => state.read === countSetupOf(state).axis.lump?.from;

export function initialCountState(setupId: CountSetupId): CountState {
	const setup = getCountSetup(setupId);
	return {
		setupId,
		dial: setup.dial.opening,
		read: setup.readOpening,
		checked: false,
		failedChecks: 0,
		spreadShown: false,
		ghost: null,
		tableOpen: false,
		refusal: null,
	};
}

/** The controls the tray draws now, in order. */
export function controlsFor(state: CountState): readonly CountControlId[] {
	const { spread, presets } = countSetupOf(state);
	const controls: readonly (CountControlId | false)[] = ['dial', 'read', spread && 'spread', presets.length > 0 && 'presets', 'table'];
	return controls.filter((control) => control !== false);
}

/** The preset showing now, from the dial alone; null once the slider has moved away from every preset. */
export function activePreset(state: CountState): CountPreset | null {
	return countSetupOf(state).presets.find((preset) => preset.dial === state.dial) ?? null;
}

/** The ghost survives only while it differs from the preset showing: an identical one compares nothing. */
export function visibleGhost(state: CountState): CountState['ghost'] {
	if (!state.ghost || !state.spreadShown) return null;
	return activePreset(state)?.id === state.ghost.preset ? null : state.ghost;
}

/** Why a read press in this direction would be refused now, or null. */
export function readBlocked(state: CountState, direction: 1 | -1): CountRefusal | null {
	const { axis } = countSetupOf(state);
	if (state.read + direction < axis.first) return 'read-first';
	return state.read + direction > lastRead(axis) ? 'read-last' : null;
}

/** The new values with any stale refusal cleared, or the same object when nothing changes. */
function change(state: CountState, values: Partial<CountState>): CountState {
	const next: CountState = { ...state, refusal: null, ...values };
	const keys = Object.keys(next) as (keyof CountState)[];
	return keys.every((key) => next[key] === state[key]) ? state : next;
}

function applyPreset(state: CountState, id: string): CountState {
	const preset = countSetupOf(state).presets.find((candidate) => candidate.id === id);
	if (!preset) throw new Error(`CountBoard: setup "${state.setupId}" has no preset "${id}"`);
	const before = activePreset(state);
	// Decision 0012's ghost: only a change from one named preset to another, while the spread shows.
	const ghosted = state.spreadShown && before !== null && before.id !== id;
	return change(state, { dial: preset.dial, ghost: ghosted ? { variance: countModelOf(state).variance, preset: before.id } : state.ghost });
}

export function countReducer(state: CountState, action: CountAction): CountState {
	switch (action.type) {
		case 'dial': {
			const last = countSetupOf(state).dial.values.length - 1;
			return change(state, { dial: Math.min(Math.max(Math.round(action.index), 0), last) });
		}
		case 'read': {
			const blocked = readBlocked(state, action.direction);
			// A refused press is a new state every time, so each press says its reason.
			return blocked ? { ...state, refusal: blocked } : change(state, { read: state.read + action.direction });
		}
		case 'spread':
			if (!countSetupOf(state).spread) throw new Error(`CountBoard: setup "${state.setupId}" has no spread switch`);
			return change(state, action.on ? { spreadShown: true } : { spreadShown: false, ghost: null });
		case 'preset':
			return applyPreset(state, action.id);
		case 'table':
			return change(state, { tableOpen: action.open });
		case 'reset':
			return initialCountState(state.setupId);
	}
}
