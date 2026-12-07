// The sums mode's state and every transition, as a pure reducer (decision 0027). The rules (what waits for Check, where
// the read pair stops) live here, so scripts/check-boards.mjs checks them.
import { KEYBOARD_COMMIT_DELAY_MS } from '../boardTiming.ts';
import type { CheckProgress } from '../guided/guided.ts';
import { applyGateCheck, isCovered } from './guessGate.ts';
import type { PairingId } from './pairings.ts';
import { getSumSetup, type SumSetup, type SumSetupId } from './sumSetups.ts';

/** Why a press was refused; the board says the matching sentence. */
export type SumRefusal = 'locked' | 'no-guess' | 'read-first' | 'read-last';

export interface SumState extends CheckProgress {
	readonly setupId: SumSetupId;
	/** The total "Read the total" points at. */
	readonly read: number;
	/** The picked option's id; fixed once Check has passed. */
	readonly guess: string | null;
	/** "Table view" (decision 0017): off at the start and after Reset. */
	readonly tableOpen: boolean;
	readonly refusal: SumRefusal | null;
}

export type SumAction =
	| { type: 'read'; direction: 1 | -1 }
	| { type: 'guess'; guess: string }
	| { type: 'check' }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

export type SumControlId = 'guess' | 'check' | 'read' | 'table';

export const sumSetupOf = (state: SumState): SumSetup => getSumSetup(state.setupId);
export const pairingOf = (state: SumState): PairingId => sumSetupOf(state).pairing;

/** Whether the chart, and every sentence about it, waits for the guess. */
export const chartCovered = (state: SumState): boolean => isCovered(sumSetupOf(state).gate, state);

export function initialSumState(setupId: SumSetupId): SumState {
	return { setupId, read: getSumSetup(setupId).readOpening, guess: null, checked: false, failedChecks: 0, tableOpen: false, refusal: null };
}

/** The controls the tray draws now, in order: the question first, then what reads the answer. */
export function controlsFor(state: SumState): readonly SumControlId[] {
	const controls: readonly (SumControlId | false)[] = [!state.checked && 'guess', !state.checked && 'check', 'read', !chartCovered(state) && 'table'];
	return controls.filter((control) => control !== false);
}

/** Why a read press in this direction would be refused now, or null. */
export function readBlocked(state: SumState, direction: 1 | -1): SumRefusal | null {
	if (chartCovered(state)) return 'locked';
	const { axis } = sumSetupOf(state);
	if (state.read + direction < axis.first) return 'read-first';
	return state.read + direction > axis.last ? 'read-last' : null;
}

/** How long the board waits before saying a press: a run of − or + is said once, after its last press, and a refusal at once. */
export const announceDelay = (state: SumState, action: SumAction): number => (action.type === 'read' && !state.refusal ? KEYBOARD_COMMIT_DELAY_MS : 0);

/** The new values with any stale refusal cleared, or the same object when nothing changes. */
function change(state: SumState, values: Partial<SumState>): SumState {
	const next: SumState = { ...state, refusal: null, ...values };
	const keys = Object.keys(next) as (keyof SumState)[];
	return keys.every((key) => next[key] === state[key]) ? state : next;
}

export function sumReducer(state: SumState, action: SumAction): SumState {
	const { gate } = sumSetupOf(state);
	switch (action.type) {
		case 'read': {
			const blocked = readBlocked(state, action.direction);
			// A refused press is a new state every time, so each press says its reason.
			return blocked ? { ...state, refusal: blocked } : change(state, { read: state.read + action.direction });
		}
		case 'guess':
			if (!gate.options.some((option) => option.id === action.guess)) throw new Error(`SumBoard: setup "${state.setupId}" has no guess "${action.guess}"`);
			return state.checked ? state : change(state, { guess: action.guess });
		case 'check':
			if (state.checked) return state;
			if (state.guess === null) return { ...state, refusal: 'no-guess' };
			return { ...applyGateCheck(state, state.guess, gate), read: gate.onCheck.read ?? state.read, refusal: null };
		case 'table':
			return chartCovered(state) ? state : change(state, { tableOpen: action.open });
		case 'reset':
			return initialSumState(state.setupId);
	}
}
