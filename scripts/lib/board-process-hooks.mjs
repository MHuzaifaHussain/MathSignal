// Loaded with --import into each process of the parallel board checks (board-processes.mjs). The process runs the real
// file of checks; this module blanks the units that other processes run and keeps their line breaks, so every line number
// and stack trace stays true. It also writes a record, line by line, so that a killed process still says how far it got:
//   ["text", sha256]                    the file as this process read it
//   ["start", unit, ms]                 a unit is about to run
//   ["end", unit, asserts]              it got to its end, after this many uses of assert
//   ["changed", unit, what]             the block that ended with this unit left something changed that others can see
//   ["finished"]                        the last line of the file was reached
//   ["exit", seconds, peak MB]          the process ended by itself
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { withLineFeeds } from './line-feeds.mjs';

const KB_PER_MB = 1024;
const RANDOM_NAME_DIGITS = 36;
const PROJECT_MODULE = /\.(?:mjs|js|ts)$/;

function followPlan({ record, units }) {
	const { stringify } = JSON;
	const note = (...entry) => appendFileSync(record, `${stringify(entry)}\n`);
	const mainUrl = pathToFileURL(process.argv[1]).href;
	const asserts = countAsserts();
	const shared = watchSharedValues();
	let running = null;

	const endUnit = (nextBlock) => {
		if (running === null) return;
		note('end', running, asserts.sinceLastCall());
		if (units[running].block !== nextBlock) for (const what of shared.changes()) note('changed', running, what);
	};
	const marks = {
		start(index) {
			// Only now, because every process has the same imports behind it, and they may have set up globals.
			if (running === null) shared.watchProcess();
			endUnit(units[index].block);
			running = index;
			note('start', index, Math.round(performance.now()));
		},
		finish() {
			endUnit(null);
			running = null;
			note('finished');
		},
		watch: shared.add,
	};
	// A random name, so no block can meet it. Not enumerable, so listing the globals doesn't show it.
	const marksName = `marks_${Math.random().toString(RANDOM_NAME_DIGITS).slice(2)}`;
	Object.defineProperty(globalThis, marksName, { value: marks });

	registerHooks({
		load(url, context, next) {
			const loaded = next(url, context);
			if (url === mainUrl) {
				const text = withLineFeeds(Buffer.from(loaded.source).toString('utf8'));
				note('text', createHash('sha256').update(text).digest('hex'));
				return { ...loaded, source: withMarks(text, units, marksName) };
			}
			return isProjectModule(url) ? { ...loaded, source: withWatchedExports(loaded.source, url, marksName) } : loaded;
		},
	});
	process.on('exit', () => note('exit', process.uptime(), Math.round(process.resourceUsage().maxRSS / KB_PER_MB)));
}

/** The text with a mark before each unit this process runs, and the other units blank. Nothing moves to another line. */
function withMarks(text, units, marksName) {
	let made = '';
	let at = 0;
	units.forEach(({ start, end, runs, isImport, watched }, index) => {
		// The mark goes right after the unit before, so the columns of this one don't move either.
		if (runs && !isImport) made += `;${marksName}.start(${index});`;
		const body = text.slice(start, end);
		made += text.slice(at, start) + (runs ? body : body.replace(/[^\n]/g, ''));
		if (runs) for (const name of watched) made += `;${marksName}.watch(${JSON.stringify(name)}, () => ${name});`;
		at = end;
	});
	return `${made}${text.slice(at)}\n;${marksName}.finish();`;
}

/** Whether a module belongs to this project, so its exports are data that blocks can share. */
function isProjectModule(url) {
	const path = url.replace(/[?#].*$/, '');
	return path.startsWith(pathToFileURL(`${process.cwd()}/`).href) && !path.includes('/node_modules/') && PROJECT_MODULE.test(path);
}

/** The module, importing itself on a new last line: that shows its exports without knowing their names. */
function withWatchedExports(source, url, marksName) {
	const self = `self_${marksName}`;
	const label = `an export of ${fileURLToPath(url.replace(/[?#].*$/, '')).slice(process.cwd().length + 1).replaceAll('\\', '/')}`;
	return `${Buffer.from(source).toString('utf8')}\nimport * as ${self} from ${JSON.stringify(url)};\nglobalThis.${marksName}.watch(${JSON.stringify(label)}, () => ${self});\n`;
}

/**
 * Counts how often a method of assert is looked up, which is once per call as the checks write it (assert.equal(…)).
 * Wrapping the methods instead would add a frame to every stack trace and spoil the messages Node makes from it.
 */
function countAsserts() {
	let count = 0;
	for (const [name, method] of Object.entries(assert)) {
		if (typeof method !== 'function' || method === assert) continue;
		Object.defineProperty(assert, name, { enumerable: true, configurable: true, get: () => ((count += 1), method) });
	}
	return {
		sinceLastCall() {
			const seen = count;
			count = 0;
			return seen;
		},
	};
}

/**
 * Everything reachable from `root`, as a flat list to compare with a later one. Values are compared by identity: a
 * changed object has another entry at some place, or more or fewer of them. Closures and private fields can't be seen.
 */
function contentsOf(root) {
	const contents = [];
	const visited = new Set();
	const waiting = [root];
	while (waiting.length > 0) {
		const value = waiting.pop();
		contents.push(value);
		if (value === null || (typeof value !== 'object' && typeof value !== 'function') || visited.has(value)) continue;
		visited.add(value);
		if (Array.isArray(value)) {
			contents.push(value.length);
			for (let i = 0; i < value.length; i += 1) waiting.push(value[i]);
		} else if (value instanceof Map) {
			contents.push(value.size);
			for (const [key, item] of value) waiting.push(key, item);
		} else if (value instanceof Set) {
			contents.push(value.size);
			for (const item of value) waiting.push(item);
		} else if (value instanceof RegExp) contents.push(value.lastIndex);
		else if (value instanceof Date) contents.push(value.getTime());
		else if (ArrayBuffer.isView(value) && !(value instanceof DataView)) for (const item of value) contents.push(item);
		else {
			for (const key of Object.keys(value)) {
				contents.push(key);
				waiting.push(value[key]);
			}
		}
	}
	return contents;
}
/** Where two such lists first differ, or -1. */
function firstDifference(before, now) {
	const length = Math.max(before.length, now.length);
	for (let i = 0; i < length; i += 1) if (i >= before.length || i >= now.length || !Object.is(before[i], now[i])) return i;
	return -1;
}

/** The own properties of an object as [name, value] pairs, without running a getter. */
const partsOf = (object) => Reflect.ownKeys(object).flatMap((name) => {
	const { value, get, set } = Object.getOwnPropertyDescriptor(object, name);
	return [[name, value], [name, get], [name, set]];
});
const BUILT_INS = [
	...Object.entries({ Math, JSON, Reflect, Intl, performance }),
	...[Object, Function, Array, String, Number, Boolean, BigInt, Symbol, Date, RegExp, Map, Set, WeakMap, Promise, Error].flatMap((type) => [[type.name, type], [`${type.name}.prototype`, type.prototype]]),
];

/** What the process itself offers to every block, as [name, value] pairs. Blocks may stub these, and must put them back. */
const PROCESS_PARTS = {
	'process.env': () => Object.entries(process.env),
	'the working directory': () => [['', process.cwd()]],
	"the process's listeners": () => process.eventNames().flatMap((name) => process.rawListeners(name).map((listener) => [name, listener])),
	console: () => Object.entries(console),
	'process output': () => [['stdout.write', process.stdout.write], ['stderr.write', process.stderr.write]],
	globalThis: () => partsOf(globalThis),
	// Math.random, Date.now, Array.prototype.at and the like: a stub there leaves the global itself the same object.
	'a built-in': () => BUILT_INS.flatMap(([name, value]) => partsOf(value).map(([key, part]) => [`${name}.${String(key)}`, part])),
};

/** Watches values that more than one process can hold a copy of: a change made in one of them is missing in the others. */
function watchSharedValues() {
	const watched = [];
	const watch = (read, describe) => watched.push({ read, describe, before: read() });
	return {
		add: (label, value) => watch(() => contentsOf(value()), () => label),
		watchProcess() {
			for (const [label, read] of Object.entries(PROCESS_PARTS)) {
				// Node makes some globals at the first look, which adds others: look once before the look that counts.
				read();
				watch(() => read().flat(), (before, now, at) => `${label} (${String((now[at - (at % 2)] ?? before[at - (at % 2)]) || 'its value')})`);
			}
		},
		/** What changed since the last call. */
		changes() {
			const changed = [];
			for (const item of watched) {
				const now = item.read();
				const at = firstDifference(item.before, now);
				if (at < 0) continue;
				changed.push(item.describe(item.before, now, at));
				item.before = now;
			}
			return changed;
		},
	};
}

const planFile = process.env.BOARD_CHECK_PLAN;
// Neither a block nor a process it starts has a use for the name.
delete process.env.BOARD_CHECK_PLAN;
if (planFile) followPlan(JSON.parse(readFileSync(planFile, 'utf8')));
