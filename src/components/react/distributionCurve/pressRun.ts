// The state a run of Read back presses began in (decision 0035). The presses are said once, after the last one, so the
// line says what the whole run did: that the chance is now in use, even when a second press moved it. Unlike a slider, a
// button has no commit to end its run, so a pause ends it. Pure, so scripts/check-boards.mjs checks it.
import { KEYBOARD_COMMIT_DELAY_MS } from '../boardTiming.ts';
import { REANNOUNCE_GAP_MS } from '../guided/announcer.ts';
import type { CurveState } from './curveState.ts';

/** A press sooner than this after the last one replaces its line before the live region holds it, so the run goes on. */
export const PRESS_RUN_GAP_MS = KEYBOARD_COMMIT_DELAY_MS + REANNOUNCE_GAP_MS;

export interface PressRun {
	/** A button was pressed in `state`, at `now` in milliseconds; `refused` when the press moves nothing, at an end of the list. */
	pressed(state: CurveState, now: number, refused: boolean): void;
	/** The state the live run began in, or null before any press. */
	startedIn(): CurveState | null;
}

export function createPressRun(): PressRun {
	// The run keeps its own refusal, because Table view clears the board's before the next press.
	let live: { state: CurveState; lastPress: number; refused: boolean } | null = null;
	return {
		pressed(state, now, refused) {
			// A refusal is said at once, so its run ends as soon as the live region holds it.
			const gap = live?.refused ? REANNOUNCE_GAP_MS : PRESS_RUN_GAP_MS;
			// Back on `Read at`, the next press puts the chance in use again, so it starts a run of its own.
			const goesOn = live !== null && now - live.lastPress < gap && state.reader === 'back';
			live = { state: live !== null && goesOn ? live.state : state, lastPress: now, refused };
		},
		startedIn: () => live?.state ?? null,
	};
}
