// The count mode's state and every transition, as a pure reducer (decision 0027). The rules (where the read pair stops,
// when a ghost is made) live here, so scripts/check-boards.mjs checks them.
import type { Fraction } from '../boardMath.ts';
import { KEYBOARD_COMMIT_DELAY_MS } from '../boardTiming.ts';
import type { CheckProgress } from '../guided/guided.ts';
import type { ChanceValue } from './chanceNumbers.ts';
import { poisson, type CountModel } from './countFamilies.ts';
import { columnsOfModel, countModelAt, getCountSetup, lastRead, tailReaches, type CountPreset, type CountSetup, type CountSetupId, type Unit } from './countSetups.ts';
import { applyGateCheck, checkRefusal, isCovered } from './guessGate.ts';

/** Why a press was refused; the board says the matching sentence. */
export type CountRefusal = 'read-first' | 'read-last' | 'tail-first' | 'tail-last' | 'locked' | 'no-guess';

export interface CountState extends CheckProgress {
	readonly setupId: CountSetupId;
	/** The dial's position in the setup's values. */
	readonly dial: number;
	/** The value "Read the bar for" points at; the lump's first value stands for the lump. */
	readonly read: number;
	/** The tries "More than" counts; 0 on a board without that pair. */
	readonly tail: number;
	/** "Tries already missed": the first tries that failed; 0 on a board without that slider. */
	readonly missed: number;
	/** The guess picked so far, by id. */
	readonly guess: string | null;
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
	| { type: 'missed'; count: number }
	| { type: 'tail'; direction: 1 | -1 }
	| { type: 'guess'; id: string }
	| { type: 'check' }
	| { type: 'spread'; on: boolean }
	| { type: 'preset'; id: string }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

export type CountControlId = 'dial' | 'missed' | 'guess' | 'check' | 'read' | 'tail' | 'spread' | 'presets' | 'table';

export const countSetupOf = (state: CountState): CountSetup => getCountSetup(state.setupId);
export const countModelOf = (state: CountState): CountModel => countModelAt(countSetupOf(state), state.dial);
/** The family's parameter at the dial's position: λ, p or the number of slices. */
export const parameterOf = (state: CountState): Fraction => countSetupOf(state).dial.values[state.dial];
/** What one try is called now: a roll, a flip or a try on geometric-memory, by preset. */
export function unitOf(state: CountState): Unit {
	const { dial, axis } = countSetupOf(state);
	return dial.trials?.[state.dial].unit ?? axis.unit;
}

/** The μ and σ marks and the spread line show only with no misses: after them μ + σ would run past the last column. */
export const spreadVisible = (state: CountState): boolean => state.spreadShown && state.missed === 0;

export const readsLump = (state: CountState): boolean => state.read === countSetupOf(state).axis.lump?.from;

/** The Poisson distribution outlined over the columns, with a chance for every column, the lump's last. */
export function overlayOf(state: CountState): { rate: Fraction; chances: readonly ChanceValue[]; tallest: readonly number[] } {
	const { axis, overlay } = countSetupOf(state);
	if (!overlay) throw new Error(`CountBoard: setup "${state.setupId}" outlines no other distribution`);
	const model = poisson(overlay, axis);
	return { rate: overlay, chances: columnsOfModel(model), tallest: model.tallest };
}

export function initialCountState(setupId: CountSetupId): CountState {
	const setup = getCountSetup(setupId);
	return {
		setupId,
		dial: setup.dial.opening,
		read: setup.readOpening,
		tail: setup.tailOpening ?? 0,
		missed: setup.missed?.opening ?? 0,
		guess: null,
		checked: false,
		failedChecks: 0,
		spreadShown: false,
		ghost: null,
		tableOpen: false,
		refusal: null,
	};
}

/** Whether the gate hides the whole chart now, and with it the readouts, the table and what the read pairs say. */
export function chartCovered(state: CountState): boolean {
	const { gate } = countSetupOf(state);
	// A `conditional` cover keeps the chart from the start on screen and holds back only what the misses change.
	return gate !== null && gate.cover.kind !== 'conditional' && isCovered(gate, { ...state, dialIndex: state.dial });
}

/** True while the board asks its guess: the guess and Check are drawn, and the presets wait. */
export const asksGuess = (state: CountState): boolean => countSetupOf(state).gate !== null && !state.checked;

/** The controls the tray draws now, in order. The guess comes before the read pairs it unlocks, and leaves with Check. */
export function controlsFor(state: CountState): readonly CountControlId[] {
	const { dial, missed, tailOpening, spread, presets } = countSetupOf(state);
	const asks = asksGuess(state);
	const controls: readonly (CountControlId | false)[] = [
		dial.kind === 'slider' && 'dial',
		missed !== null && 'missed',
		asks && 'guess',
		asks && 'check',
		'read',
		tailOpening !== null && 'tail',
		spread && 'spread',
		presets.length > 0 && !asks && 'presets',
		!chartCovered(state) && 'table',
	];
	return controls.filter((control) => control !== false);
}

/** The preset showing now, from the dial alone; null once the slider has moved away from every preset. */
export function activePreset(state: CountState): CountPreset | null {
	return countSetupOf(state).presets.find((preset) => preset.dial === state.dial) ?? null;
}

/** The ghost survives only while it differs from the preset showing: an identical one compares nothing. */
export function visibleGhost(state: CountState): CountState['ghost'] {
	if (!state.ghost || !spreadVisible(state)) return null;
	return activePreset(state)?.id === state.ghost.preset ? null : state.ghost;
}

/** Why a read press in this direction would be refused now, or null. */
export function readBlocked(state: CountState, direction: 1 | -1): CountRefusal | null {
	if (chartCovered(state)) return 'locked';
	const { axis } = countSetupOf(state);
	if (state.read + direction < axis.first) return 'read-first';
	return state.read + direction > lastRead(axis) ? 'read-last' : null;
}

/** Why a "More than" press in this direction would be refused now, or null. */
export function tailBlocked(state: CountState, direction: 1 | -1): CountRefusal | null {
	if (chartCovered(state)) return 'locked';
	if (tailReaches(countSetupOf(state).axis, state.tail + direction)) return null;
	return direction < 0 ? 'tail-first' : 'tail-last';
}

/**
 * How long to wait before saying an action: a run of − or + presses is said once, after its last press, and everything
 * else at once, a refusal included.
 */
export function announceDelay(state: CountState, action: CountAction): number {
	return (action.type === 'read' || action.type === 'tail') && !state.refusal ? KEYBOARD_COMMIT_DELAY_MS : 0;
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
	// The board draws no presets then, so a press can only come from a bug.
	if (asksGuess(state)) throw new Error(`CountBoard: setup "${state.setupId}" shows its presets only after Check`);
	const before = activePreset(state);
	if (before?.id === id) return change(state, {});
	// Decision 0012's ghost: only a change from one named preset to another, while the spread shows.
	const ghosted = spreadVisible(state) && before !== null;
	const ghost = ghosted ? { variance: countModelOf(state).variance, preset: before.id } : spreadVisible(state) ? state.ghost : null;
	return change(state, { dial: preset.dial, ghost });
}

/** A refused Check is a new state every time, so each press says why. */
function applyCheck(state: CountState): CountState {
	const { gate } = countSetupOf(state);
	if (!gate) throw new Error(`CountBoard: setup "${state.setupId}" has no guess to check`);
	if (state.checked) return state;
	if (checkRefusal(state)) return { ...state, refusal: 'no-guess' };
	return { ...applyGateCheck(state, state.guess, gate), ...gate.onCheck, refusal: null };
}

function pickGuess(state: CountState, id: string): CountState {
	const { gate } = countSetupOf(state);
	if (!gate?.options.some((option) => option.id === id)) throw new Error(`CountBoard: setup "${state.setupId}" has no guess "${id}"`);
	return state.checked ? state : change(state, { guess: id });
}

export function countReducer(state: CountState, action: CountAction): CountState {
	switch (action.type) {
		case 'dial': {
			const { dial } = countSetupOf(state);
			if (dial.kind !== 'slider') throw new Error(`CountBoard: setup "${state.setupId}" has no dial slider`);
			const last = dial.values.length - 1;
			return change(state, { dial: Math.min(Math.max(Math.round(action.index), 0), last) });
		}
		case 'read': {
			const blocked = readBlocked(state, action.direction);
			// A refused press is a new state every time, so each press says its reason.
			return blocked ? { ...state, refusal: blocked } : change(state, { read: state.read + action.direction });
		}
		case 'missed': {
			const { missed } = countSetupOf(state);
			if (!missed) throw new Error(`CountBoard: setup "${state.setupId}" has no Tries already missed`);
			return change(state, { missed: Math.min(Math.max(Math.round(action.count), 0), missed.max) });
		}
		case 'tail': {
			if (countSetupOf(state).tailOpening === null) throw new Error(`CountBoard: setup "${state.setupId}" has no More than pair`);
			const blocked = tailBlocked(state, action.direction);
			return blocked ? { ...state, refusal: blocked } : change(state, { tail: state.tail + action.direction });
		}
		case 'guess':
			return pickGuess(state, action.id);
		case 'check':
			return applyCheck(state);
		case 'spread':
			if (!countSetupOf(state).spread) throw new Error(`CountBoard: setup "${state.setupId}" has no spread switch`);
			return change(state, action.on ? { spreadShown: true } : { spreadShown: false, ghost: null });
		case 'preset':
			return applyPreset(state, action.id);
		case 'table':
			// A covered board draws no table and so no switch.
			return chartCovered(state) ? state : change(state, { tableOpen: action.open });
		case 'reset':
			return initialCountState(state.setupId);
	}
}
