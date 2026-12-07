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
	/** How the second die goes with the first; a preset changes it. */
	readonly pairing: PairingId;
	/** The total "Read the total" points at. */
	readonly read: number;
	/** The picked option's id; fixed once Check has passed. */
	readonly guess: string | null;
	readonly spreadShown: boolean;
	/** The pairing shown before this one, whose σ stays as a ghost (0018 item 7). */
	readonly ghost: PairingId | null;
	/** "Table view" (decision 0017): off at the start and after Reset. */
	readonly tableOpen: boolean;
	readonly refusal: SumRefusal | null;
}

export type SumAction =
	| { type: 'read'; direction: 1 | -1 }
	| { type: 'guess'; guess: string }
	| { type: 'check' }
	| { type: 'spread'; on: boolean }
	| { type: 'preset'; id: string }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

export type SumControlId = 'guess' | 'check' | 'read' | 'spread' | 'presets' | 'table';

export const sumSetupOf = (state: SumState): SumSetup => getSumSetup(state.setupId);

/** Whether the chart, and every sentence about it, waits for the guess. */
export function chartCovered(state: SumState): boolean {
	const { gate } = sumSetupOf(state);
	return gate.cover.kind === 'all' && isCovered(gate, state);
}

/** Whether μ, σ and every sentence about them may show: on a board that has them, once the guess is in. */
export function marksUncovered(state: SumState): boolean {
	const { gate, spread } = sumSetupOf(state);
	return spread && !isCovered(gate, state);
}

/** The ghost survives only while it differs from the pairing showing: an identical one compares nothing. */
export const visibleGhost = (state: SumState): PairingId | null => (state.spreadShown && state.ghost !== state.pairing ? state.ghost : null);

export function initialSumState(setupId: SumSetupId): SumState {
	const { pairing, readOpening } = getSumSetup(setupId);
	return { setupId, pairing, read: readOpening, guess: null, checked: false, failedChecks: 0, spreadShown: false, ghost: null, tableOpen: false, refusal: null };
}

/** The controls the tray draws now, in order: the question first, then what reads the answer. */
export function controlsFor(state: SumState): readonly SumControlId[] {
	const hasPresets = sumSetupOf(state).presets.length > 0;
	const controls: readonly (SumControlId | false)[] = [
		!state.checked && 'guess',
		!state.checked && 'check',
		'read',
		marksUncovered(state) && 'spread',
		state.checked && hasPresets && 'presets',
		!chartCovered(state) && 'table',
	];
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

function applyPreset(state: SumState, id: string): SumState {
	const preset = sumSetupOf(state).presets.find((candidate) => candidate.id === id);
	if (!preset) throw new Error(`SumBoard: setup "${state.setupId}" has no preset "${id}"`);
	// The board draws no presets then, so a press can only come from a bug.
	if (!state.checked) throw new Error(`SumBoard: setup "${state.setupId}" shows its presets only after Check`);
	// Decision 0012's ghost: only a change from one pairing to another, while the spread shows.
	const ghosted = state.spreadShown && preset.id !== state.pairing;
	return change(state, { pairing: preset.id, ghost: ghosted ? state.pairing : state.ghost });
}

export function sumReducer(state: SumState, action: SumAction): SumState {
	const { gate, spread } = sumSetupOf(state);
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
			return {
				...applyGateCheck(state, state.guess, gate),
				read: gate.onCheck.read ?? state.read,
				spreadShown: gate.onCheck.spreadShown ?? state.spreadShown,
				refusal: null,
			};
		case 'spread':
			if (!spread) throw new Error(`SumBoard: setup "${state.setupId}" has no spread switch`);
			if (!state.checked) throw new Error(`SumBoard: setup "${state.setupId}" shows its spread switch only after Check`);
			return change(state, action.on ? { spreadShown: true } : { spreadShown: false, ghost: null });
		case 'preset':
			return applyPreset(state, action.id);
		case 'table':
			return chartCovered(state) ? state : change(state, { tableOpen: action.open });
		case 'reset':
			return initialSumState(state.setupId);
	}
}
