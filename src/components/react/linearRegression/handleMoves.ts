// Whether a drag on the plane has something to say when it ends. Mafs also reports presses that move nothing (a plain
// click, an arrow key at the end of the range), and those stay silent. Design and reasoning: decision 0032.

export interface HandleMoves {
	/** A handle changed the line. */
	moved(): void;
	/** A button or a switch was used: it has its own answer, and no earlier drag may talk over it. */
	drop(): void;
	/** Called when a drag or an arrow key on a handle ends. True, once, when the line changed since the last time. */
	take(): boolean;
}

export function createHandleMoves(): HandleMoves {
	let pending = false;
	return {
		moved() {
			pending = true;
		},
		drop() {
			pending = false;
		},
		take() {
			const speaks = pending;
			pending = false;
			return speaks;
		},
	};
}
