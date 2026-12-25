// node:assert/strict that goes on after a failure and lists every statement that failed. For proving an amended test:
// a copy of the old test file that imports `assert` from here must fail on the new code in exactly the statements the
// amendment lists (vector-0029-amendments-*.json) edit, so an edit that isn't needed shows, and so does one that is missing.
// Only for such a copy: check-boards.mjs itself keeps the real assert, which stops at the first failure.
//
// On exit it prints one line, "FAILED " and a JSON list of { line, message }, by line, each line once. `line` is where the
// failing assert starts in the script that was run. An error that isn't an assert's still ends the run.
import strict from 'node:assert/strict';
import { basename } from 'node:path';

/** The script node was asked to run: the copy of the test file. */
const RUN_FILE = basename(process.argv[1] ?? '');
const failures = new Map();

/** The line of the run file an assert was called from, from the innermost frame in that file. */
function callingLine() {
	const limit = Error.stackTraceLimit;
	Error.stackTraceLimit = Infinity;
	const { stack } = new Error();
	Error.stackTraceLimit = limit;
	const frame = stack.split('\n').find((text) => text.includes(`/${RUN_FILE}:`));
	if (!frame) throw new Error(`collect-assert: no frame of ${RUN_FILE} in ${stack}`);
	return Number(frame.slice(frame.indexOf(`/${RUN_FILE}:`) + RUN_FILE.length + 2).split(':')[0]);
}

function note(line, error) {
	if (!(error instanceof strict.AssertionError)) throw error;
	if (!failures.has(line)) failures.set(line, error.message);
}

/** The line is worked out only when needed: a test file may call assert millions of times, and a stack is slow to build. */
const collecting = (check) => (...values) => {
	try {
		const result = check(...values);
		if (!(result instanceof Promise)) return result;
		const line = callingLine();
		return result.catch((error) => note(line, error));
	} catch (error) {
		note(callingLine(), error);
	}
};

export default new Proxy(collecting(strict), {
	get(_target, name) {
		const member = strict[name];
		return typeof member === 'function' && name !== 'AssertionError' ? collecting(member) : member;
	},
});

process.on('exit', () => {
	const listed = [...failures].map(([line, message]) => ({ line, message })).sort((one, two) => one.line - two.line);
	console.log(`FAILED ${JSON.stringify(listed)}`);
});
