// State rules the count and sums boards share (decision 0027): how a reducer changes its state, and how a preset is
// found. Pure, so scripts/check-boards.mjs checks them.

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
