// State rules the count and sums boards share (decision 0027): how a reducer changes its state, and how a preset is
// found, and how a setup is validated once and its id checked. Pure, so scripts/check-boards.mjs checks them.
import { boardModeOf } from './boardSetups.ts';

/** A board offers at most this many presets, as every published board does. */
export const MAX_PRESETS = 4;

/** The new values with any stale refusal cleared, or the same object when nothing changes. */
export function withChanges<State extends { readonly refusal: string | null }>(state: State, values: Partial<State>): State {
	const next: State = { ...state, refusal: null, ...values };
	const keys = Object.keys(next) as (keyof State)[];
	return keys.every((key) => next[key] === state[key]) ? state : next;
}

/** The preset with this id; `owner` names the board and setup in the error, as "CountBoard: setup "first-six"". */
export function presetById<Preset extends { readonly id: string }>(presets: readonly Preset[], id: string, owner: string): Preset {
	const found = presets.find((preset) => preset.id === id);
	if (!found) throw new Error(`${owner} has no preset "${id}"`);
	return found;
}

/**
 * A lookup that validates each setup the first time it is asked for, then hands back that same object. `board` names the
 * island in the unknown-id message: "CountBoard: unknown setup "nope"".
 */
export function validatedSetups<Id extends string, Setup>(
	setups: Readonly<Record<Id, Setup>>,
	isId: (id: string) => id is Id,
	validate: (setup: Setup) => Setup,
	board: string,
): (id: Id) => Setup {
	const validated = new Map<Id, Setup>();
	return (id) => {
		const known = validated.get(id);
		if (known) return known;
		if (!isId(id)) throw new Error(`${board}: unknown setup "${String(id)}"`);
		const setup = validate(setups[id]);
		validated.set(id, setup);
		return setup;
	};
}

/** A check that returns for one of this island's ids, and otherwise names the mode the id belongs to. */
export function setupIdGuard<Id extends string>(isId: (id: string) => id is Id, board: string): (id: string) => asserts id is Id {
	return (id) => {
		if (!isId(id)) throw new Error(`${board}: setup "${id}" belongs to the ${boardModeOf(id)} mode`);
	};
}
