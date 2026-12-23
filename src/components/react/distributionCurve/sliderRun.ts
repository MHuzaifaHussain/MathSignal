// The state a slider run began on (decision 0035), so a commit can say what the run carried along: "To moved along to
// 12.5 minutes." One run is live at a time and belongs to one slider, because a keyboard commit lands a pause after the
// last key, when the reader may already be on another slider. Pure, so scripts/check-boards.mjs checks it.

export interface SliderRun<K extends string, S> {
	/** The slider is about to move from `state`: the first move of a run keeps it, and another slider starts a new run. */
	moved(key: K, state: S): void;
	/** The state this slider's run began on, or null when the live run isn't its own. */
	startOf(key: K): S | null;
	/** The slider committed; a late commit from a slider the reader has left ends nothing. */
	ended(key: K): void;
	/** Any other control ends the run. */
	interrupt(): void;
}

export function createSliderRun<K extends string, S>(): SliderRun<K, S> {
	let live: { key: K; state: S } | null = null;
	return {
		moved(key, state) {
			if (live?.key !== key) live = { key, state };
		},
		startOf: (key) => (live?.key === key ? live.state : null),
		ended(key) {
			if (live?.key === key) live = null;
		},
		interrupt() {
			live = null;
		},
	};
}
