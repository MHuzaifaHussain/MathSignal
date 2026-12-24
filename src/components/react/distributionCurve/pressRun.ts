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
	/** Table view or a preset was pressed in `state`, at `now`: it speaks at once, which would drop a line still waiting. */
	interrupted(state: CurveState, now: number): void;
	/** The state the live run began in, or null before any press. */
	startedIn(): CurveState | null;
	/** Where the run began whose line the last interruption caught waiting, so its line is said along; else null. */
	interruptedLine(): CurveState | null;
}

export function createPressRun(): PressRun {
	// `saidAtOnce` is the run's own, not the board's refusal, because Table view clears that before the next press.
	let live: { state: CurveState; lastPress: number; saidAtOnce: boolean } | null = null;
	let caught: CurveState | null = null;
	/** Whether the run's line is not in the live region yet: a refusal's is said at once, any other after its pause. */
	const stillWaits = (now: number): boolean => live !== null && now - live.lastPress < (live.saidAtOnce ? REANNOUNCE_GAP_MS : PRESS_RUN_GAP_MS);
	return {
		pressed(state, now, refused) {
			// Back on `Read at`, the next press puts the chance in use again, so it starts a run of its own.
			const goesOn = stillWaits(now) && state.reader === 'back';
			live = { state: live !== null && goesOn ? live.state : state, lastPress: now, saidAtOnce: refused };
		},
		interrupted(state, now) {
			// `Read at` has replaced a reading back that is no longer drawn.
			caught = live !== null && stillWaits(now) && state.reader === 'back' ? live.state : null;
			if (caught) live = { state: caught, lastPress: now, saidAtOnce: true };
		},
		startedIn: () => live?.state ?? null,
		interruptedLine: () => caught,
	};
}
