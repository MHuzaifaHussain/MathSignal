// How a capture script (scripts/fixtures/capture-*.mjs) ends: the last line of its output is "<script> RESULT: …". Read that
// line, not only the exit code, which a caller such as npx can lose.

/** Thrown when the machine was too slow for a board's own timers, so the page can't be compared. */
export class TooSlow extends Error {}
/** Thrown when what the page shows isn't what the fixture holds. */
class Difference extends Error {}

/** Runs a comparison that throws at the first difference, so the capture reports it as one and not as a failure. */
export function asDifference(compare) {
	try {
		return compare();
	} catch (error) {
		throw new Difference(error.message, { cause: error });
	}
}

const RESULTS = {
	matched: 'matched',
	differs: 'differs',
	wrote: 'wrote the fixtures, nothing compared',
	slow: 'too slow, nothing compared; run it again',
	failed: 'failed, nothing compared',
};
const GOOD_RESULTS = ['matched', 'wrote'];

async function resultOf(capture) {
	try {
		const outcome = await capture();
		if (outcome === 'wrote') return 'wrote';
		if (typeof outcome !== 'boolean') throw new Error(`the capture gave no result, but ${outcome}`);
		return outcome ? 'matched' : 'differs';
	} catch (error) {
		console.error(error);
		if (error instanceof TooSlow) return 'slow';
		return error instanceof Difference ? 'differs' : 'failed';
	}
}

/** Runs `capture`, which gives true when all matched, false after printing what differs, or 'wrote'. Exits 1 on anything but a match or a write. */
export async function runCapture(script, capture) {
	const result = await resultOf(capture);
	console.log(`${script} RESULT: ${RESULTS[result]}`);
	process.exitCode = GOOD_RESULTS.includes(result) ? 0 : 1;
}
