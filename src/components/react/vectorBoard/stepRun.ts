// A run of step presses is said once, after its pause. A press the edge refuses speaks at once, which would drop the line
// still waiting, so a listener would hear that the arrow can't go further but not where it is (decision 0037). This tells
// the board when a refusal cuts such a line off, so it can say the place first. Pure, so scripts/check-boards.mjs checks it.
import { KEYBOARD_COMMIT_DELAY_MS } from '../boardTiming.ts';
import { REANNOUNCE_GAP_MS } from '../guided/announcer.ts';

/** From a step until its line is in the live region. */
export const STEP_LINE_WAIT_MS = KEYBOARD_COMMIT_DELAY_MS + REANNOUNCE_GAP_MS;

export interface StepRun {
	/** A step button was pressed at `now`, in milliseconds. True when it was refused while the last step's line still waited. */
	pressed(refused: boolean, now: number): boolean;
	/** Anything else spoke, and the waiting line with it. */
	ended(): void;
}

/** Where the arrow is, then why it can't go on. At a coordinate limit the place already ends with that reason. */
export const placeThenRefusal = (place: string, refusal: string): string => (place.includes(refusal) ? place : `${place} ${refusal}`);

export function createStepRun(): StepRun {
	let lastStep: number | null = null;
	return {
		pressed(refused, now) {
			const waited = lastStep !== null && now - lastStep < STEP_LINE_WAIT_MS;
			lastStep = refused ? null : now;
			return refused && waited;
		},
		ended() {
			lastStep = null;
		},
	};
}
