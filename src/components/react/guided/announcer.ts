// The live-region pattern every board uses, without React, so scripts/check-boards.mjs checks its timing with a
// fake clock. useAnnouncer.ts wraps it for the boards. Design and reasoning: decision 0013.

/**
 * Gap between emptying and refilling the live region, so a repeated message is spoken again. Tried with NVDA in Chromium on
 * 2026-12-30: after 50, 100 and 150 ms it took the refilled region for unchanged and said nothing, from 200 ms on it always
 * spoke. The rest is room for a slower computer (decision 0037).
 */
export const REANNOUNCE_GAP_MS = 300;

export interface Clock {
	setTimeout(run: () => void, ms: number): number;
	clearTimeout(id: number | undefined): void;
}

export interface Announcer {
	/**
	 * Says `text` after `delayMs`, even when it matches the last message. A newer call replaces one still waiting,
	 * so a burst of key presses is spoken once, after its pause.
	 */
	announce(text: string, delayMs?: number): void;
	/** Drops whatever is still waiting, for unmount. */
	cancel(): void;
}

/**
 * True for the action that has just answered: Check passed, or "Show the answer". The verdict then takes focus and is read
 * there, so nothing new goes to the live region. It has to be emptied instead, or a reader who browses to it finds the last
 * "Not yet: ..." or "Pick ... first." (decision 0037).
 * It is here and not in guided.ts because every board already loads this file with its live region.
 */
export function hasAnswered(action: { readonly type: string }, { checked }: { readonly checked: boolean }): boolean {
	return checked && (action.type === 'check' || action.type === 'show-answer');
}

export function createAnnouncer(show: (text: string) => void, clock: Clock): Announcer {
	let waiting: number | undefined;
	let refill: number | undefined;
	const cancel = () => {
		clock.clearTimeout(waiting);
		clock.clearTimeout(refill);
		waiting = undefined;
		refill = undefined;
	};
	const announce = (text: string, delayMs = 0) => {
		cancel();
		waiting = clock.setTimeout(() => {
			// Empty the region first, then fill it a moment later, so screen readers treat it as new text.
			show('');
			refill = clock.setTimeout(() => show(text), REANNOUNCE_GAP_MS);
		}, delayMs);
	};
	return { announce, cancel };
}
