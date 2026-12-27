// Runs a file of board checks in several processes at once and decides whether that counts as a pass. It does only if
// every process ended normally and every check ran exactly once, in one process. See scripts/run-board-checks.mjs.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { neededNames, readUnits } from './board-units.mjs';

const HOOKS = new URL('./board-process-hooks.mjs', import.meta.url).href;
const PASS_LINE = /^Board check passed\.\n?/m;
/** For a block whose seconds aren't listed. Only the balance depends on it. */
const SECONDS_PER_LINE = 0.004;
const MS_PER_SECOND = 1000;
const STALL_LOOK_MS = 500;
const SLOWEST_SHOWN = 10;

// ---- Which blocks share a process ----

const isCheck = (unit) => !unit.isHelper;
const setOfAll = (sets) => new Set(sets.flatMap((set) => [...set]));

/**
 * The plan's fixed part, the same for any number of processes: { name, text, units, needs, groups }. A group is a list of
 * blocks ({ heading, line, checks, seconds }) that must run in one process, because they share a value that changes, or
 * one that takes long to make.
 */
export function readChecks(file, { knownSeconds = {}, costlyNames = [] } = {}) {
	const name = basename(file);
	const { text, units, changeable } = readUnits(name, readFileSync(file, 'utf8'));
	const needs = neededNames(units);
	const blocks = [...Map.groupBy(units.filter(isCheck), (unit) => unit.heading)].map(([heading, checks]) => ({
		heading,
		line: checks[0].line,
		checks,
		names: setOfAll(checks.flatMap(({ index }) => [needs[index], units[index].changes])),
		seconds: knownSeconds[heading] ?? checks.reduce((sum, { lines }) => sum + lines, 0) * SECONDS_PER_LINE,
	}));
	const missing = [
		...Object.keys(knownSeconds).filter((heading) => !blocks.some((block) => block.heading === heading)).map((heading) => `no block has the heading "${heading}"`),
		...costlyNames.filter((costly) => !units.some((unit) => unit.names.includes(costly))).map((costly) => `nothing declares ${costly}`),
	];
	if (missing.length > 0) throw new Error(`${name}: ${missing.join('; ')}, but the lists in scripts/run-board-checks.mjs name it. Was it renamed or removed?`);

	const groupOf = new Map(blocks.map((block) => [block, [block]]));
	for (const shared of [...changeable, ...costlyNames]) {
		const joined = [...new Set(blocks.filter((block) => block.names.has(shared)).flatMap((block) => groupOf.get(block)))];
		for (const block of joined) groupOf.set(block, joined);
	}
	const groups = [...new Set(groupOf.values())];
	watchWhatGroupsShare(units, groups);
	return { name, text, units, needs, changeable, groups };
}

/** Sets unit.watched: the constants it declares that several groups read. The parser saw no change; the run looks again. */
function watchWhatGroupsShare(units, groups) {
	for (const unit of units) unit.watched = !unit.isImport ? unit.names.filter((name) => groups.filter((group) => group.some((block) => block.names.has(name))).length > 1) : [];
}

/** Heaviest group first, each to the process with the least to do so far. */
function divide(groups, count) {
	const secondsOf = (group) => group.reduce((sum, { seconds }) => sum + seconds, 0);
	const shares = Array.from({ length: Math.min(count, groups.length) }, () => ({ blocks: [], seconds: 0 }));
	for (const group of groups.toSorted((a, b) => secondsOf(b) - secondsOf(a))) {
		const lightest = shares.reduce((least, share) => (share.seconds < least.seconds ? share : least));
		lightest.blocks.push(...group);
		lightest.seconds += secondsOf(group);
	}
	return shares;
}

/** The units one process runs: the checks of its blocks, every import, and the declarations those need. */
function unitsToRun({ units, needs, changeable }, blocks) {
	const running = new Set(units.filter((unit) => unit.isImport).map((unit) => unit.index));
	const names = new Set();
	const run = (unit) => {
		if (running.has(unit.index)) return;
		running.add(unit.index);
		for (const name of [...needs[unit.index], ...unit.changes]) names.add(name);
	};
	blocks.flatMap((block) => block.checks).forEach(run);
	const changesNeeded = (unit) => [...unit.changes].some((name) => changeable.has(name) && names.has(name));
	for (let before = -1; before !== running.size; ) {
		before = running.size;
		for (const unit of units) if (unit.isHelper && (unit.names.some((name) => names.has(name)) || (unit.isData && changesNeeded(unit)))) run(unit);
	}
	return running;
}

/** One set of unit numbers for each process. A declaration that no check needs still runs once, in case it fails. */
function planProcesses(checks, shares, isWholeFile) {
	const plans = shares.map(({ blocks }) => unitsToRun(checks, blocks));
	if (!isWholeFile) return plans;
	for (const unit of checks.units) {
		if (plans.some((plan) => plan.has(unit.index))) continue;
		const { index, changes } = unit;
		const shared = [...checks.needs[index], ...changes].filter((name) => checks.changeable.has(name));
		const home = shares.findIndex(({ blocks }) => blocks.some((block) => shared.some((name) => block.names.has(name))));
		for (const needed of unitsToRun(checks, [{ checks: [unit] }])) plans[Math.max(home, 0)].add(needed);
	}
	return plans;
}

// ---- Running ----

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/** What a process wrote down. A line that a kill cut short is left out. */
function readRecord(path) {
	const record = { text: null, reached: [], ended: new Map(), startedAt: new Map(), changed: [], finished: false, seconds: null, peakMb: null };
	if (!existsSync(path)) return record;
	for (const line of readFileSync(path, 'utf8').split('\n').slice(0, -1)) {
		const [kind, first, second] = JSON.parse(line);
		if (kind === 'text') record.text = first;
		if (kind === 'start') {
			record.reached.push(first);
			record.startedAt.set(first, second);
		}
		if (kind === 'end') record.ended.set(first, second);
		if (kind === 'changed') record.changed.push({ unit: first, what: second });
		if (kind === 'finished') record.finished = true;
		if (kind === 'exit') [record.seconds, record.peakMb] = [first, second];
	}
	return record;
}

/** Starts one process and waits for its end. It is stopped when it reaches no new unit for `stallMs`. */
function runProcess(file, units, plan, folder, number, { stallMs, root }) {
	const [planFile, recordFile] = ['plan', 'record'].map((kind) => join(folder, `${kind}-${number}.json`));
	writeFileSync(recordFile, '');
	const steps = units.map(({ index, start, end, heading, isImport, watched }) => ({ start, end, block: heading, isImport, watched, runs: plan.has(index) }));
	writeFileSync(planFile, JSON.stringify({ record: recordFile, units: steps }));
	const child = spawn(process.execPath, [`--import=${HOOKS}`, file], { cwd: root, env: { ...process.env, BOARD_CHECK_PLAN: planFile }, stdio: ['ignore', 'pipe', 'pipe'] });
	const stop = () => child.kill('SIGKILL');
	process.once('exit', stop);
	let stalled = false;
	// Counted in looks, not by the clock: a computer that slept for an hour made no progress, but nothing is stuck.
	const lookMs = Math.min(STALL_LOOK_MS, stallMs);
	let idleMs = 0;
	let lastChange = 0;
	const watchdog = setInterval(() => {
		const { mtimeMs } = statSync(recordFile);
		idleMs = mtimeMs === lastChange ? idleMs + lookMs : 0;
		lastChange = mtimeMs;
		if (idleMs < stallMs) return;
		stalled = true;
		stop();
	}, lookMs);
	let output = '';
	for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (chunk) => (output += chunk));
	return new Promise((resolve) => {
		const end = (code, signal) => {
			clearInterval(watchdog);
			process.off('exit', stop);
			resolve({ number, plan, code, signal, stalled, output: output.replace(PASS_LINE, ''), record: readRecord(recordFile) });
		};
		child.on('error', (error) => {
			output += `${error.stack}\n`;
			end(null, 'an error at its start');
		});
		// After a stop, a process that the block started may still hold the output open: don't wait for that.
		child.on('exit', (code, signal) => stalled && end(code, signal));
		child.on('close', end);
	});
}

async function runPlans(checks, file, plans, options) {
	const folder = mkdtempSync(join(tmpdir(), 'board-checks-'));
	const clean = () => rmSync(folder, { recursive: true, force: true });
	process.once('exit', clean);
	try {
		return await Promise.all(plans.map((plan, i) => runProcess(file, checks.units, plan, folder, i + 1, options)));
	} finally {
		process.off('exit', clean);
		clean();
	}
}

// ---- Does it count as a pass? ----

/** Everything that keeps a run from being a pass, each naming its block. `expected` are the blocks that had to run. */
export function findProblems(checks, results, expected, stallMs) {
	const { name, text, units, needs } = checks;
	const placeOf = (index) => (index === undefined ? 'before the first line' : `in "${units[index].heading}" (line ${units[index].line})`);
	const mayAssert = (unit) => unit.mentionsAssert || units.some((helper) => helper.mentionsAssert && helper.names.some((helperName) => needs[unit.index].has(helperName)));
	const problems = [];
	for (const { number, plan, code, signal, stalled, output, record } of results) {
		const last = record.reached.at(-1);
		const lineInFile = output.match(new RegExp(`${RegExp.escape(name)}:(\\d+)`))?.[1];
		if (stalled) problems.push(`process ${number} was stopped: no progress for ${stallMs / MS_PER_SECOND} s ${placeOf(last)}`);
		else if (code !== 0) problems.push(`process ${number} ended with ${signal ?? `exit code ${code}`} ${record.finished ? 'after its last line' : placeOf(last)}${lineInFile ? `, at ${name}:${lineInFile}` : ''}${signal === 'SIGKILL' ? '. If memory ran out, set BOARD_CHECK_WORKERS to 2 or 1' : ''}`);
		else if (!record.finished || record.seconds === null) problems.push(`process ${number} left before its last line, ${placeOf(last)}`);
		if (record.text !== null && record.text !== sha256(text)) problems.push(`process ${number} read another ${name}: the file changed during the run`);
		for (const { unit, what } of record.changed) problems.push(`"${units[unit].heading}" (it ends on line ${units[unit].line}) left ${what} changed. Blocks in other processes don't see that. Change a copy, or put it back`);
		if (code !== 0 || !record.finished) continue;
		const planned = units.filter((unit) => plan.has(unit.index) && !unit.isImport).map((unit) => unit.index);
		if (planned.join() !== record.reached.join()) problems.push(`process ${number} did not run its units once each and in order`);
		for (const index of record.reached) if (isCheck(units[index]) && record.ended.get(index) === 0 && mayAssert(units[index])) problems.push(`process ${number} got through a check without one assert, ${placeOf(index)}. Its list is empty, its condition is false, or it calls assert(…), which isn't counted: write assert.ok(…)`);
		if (!record.reached.some((index) => isCheck(units[index]))) problems.push(`process ${number} had nothing to check`);
	}
	// After a crash, what was still to come in that process is missing as well: only the crash is worth reading.
	if (problems.length > 0) return problems;
	const runsOf = (index) => results.filter(({ record }) => record.ended.has(index)).length;
	for (const { checks: own } of expected) for (const { index } of own) if (runsOf(index) !== 1) problems.push(`the check ${placeOf(index)} ran in ${runsOf(index)} processes, not in one`);
	if (expected.length === checks.groups.flat().length) for (const unit of units) if (!unit.isImport && runsOf(unit.index) === 0) problems.push(`the declaration ${placeOf(unit.index)} ran in no process`);
	return problems;
}

/**
 * Runs the blocks in `count` processes: { problems, results, seconds, expected }. With `only`, just the blocks whose
 * heading holds one of these texts, with the ones they share a process with. `root` is the project's folder.
 */
export async function runChecks(checks, file, { count, stallMs, only = [], root = process.cwd() }) {
	const groups = only.length === 0 ? checks.groups : checks.groups.filter((group) => group.some(({ heading }) => only.some((text) => heading.includes(text))));
	for (const text of only) if (!groups.flat().some(({ heading }) => heading.includes(text))) throw new Error(`${checks.name}: no block has "${text}" in its heading`);
	if (groups.length === 0) throw new Error(`${checks.name}: there is nothing to check`);
	const shares = divide(groups, count);
	const began = performance.now();
	const results = await runPlans(checks, file, planProcesses(checks, shares, only.length === 0), { stallMs, root });
	const expected = groups.flat();
	return { shares, results, expected, seconds: (performance.now() - began) / MS_PER_SECOND, problems: findProblems(checks, results, expected, stallMs) };
}

// ---- Reports ----

/** What the processes printed, how long each took, and the slowest blocks. */
export function describeRun({ units }, { shares, results }) {
	const lines = [];
	for (const { number, output } of results) if (output.trim()) lines.push(`--- process ${number} printed ---`, output.trimEnd());
	for (const { number, record } of results) {
		const { blocks, seconds } = shares[number - 1];
		const time = record.seconds === null ? 'did not end by itself' : `${record.seconds.toFixed(1)} s (planned ${Math.round(seconds)}), peak ${record.peakMb} MB`;
		lines.push(`process ${number}: ${blocks.length} blocks, ${time}`);
	}
	const secondsByHeading = new Map();
	for (const { record } of results) {
		record.reached.forEach((index, i) => {
			const next = record.reached[i + 1];
			const until = next === undefined ? (record.seconds ?? 0) * MS_PER_SECOND : record.startedAt.get(next);
			const spent = Math.max(0, until - record.startedAt.get(index)) / MS_PER_SECOND;
			secondsByHeading.set(units[index].heading, (secondsByHeading.get(units[index].heading) ?? 0) + spent);
		});
	}
	lines.push('slowest blocks:');
	for (const [heading, spent] of [...secondsByHeading].sort((a, b) => b[1] - a[1]).slice(0, SLOWEST_SHOWN)) lines.push(`  ${spent.toFixed(1).padStart(6)} s  ${heading}`);
	return lines.join('\n');
}

/** Where two runs disagree on how many asserts a unit made: one line each. Units that only one of them ran count too. */
export function compareAsserts({ units, name }, serial, parallel) {
	const serialCounts = serial.results[0].record.ended;
	const differences = [];
	for (const { record } of parallel.results) for (const [index, count] of record.ended) if (serialCounts.get(index) !== count) differences.push(`"${units[index].heading}" (${name}:${units[index].line}): ${serialCounts.get(index) ?? 'not run'} in one process, ${count} in parallel`);
	const ranInParallel = setOfAll(parallel.results.map(({ record }) => record.ended.keys()));
	for (const index of serialCounts.keys()) if (!ranInParallel.has(index)) differences.push(`"${units[index].heading}" (${name}:${units[index].line}): ran in one process, but not in parallel`);
	return differences;
}

/**
 * What went wrong when Node ran `file` with no plan and no marks, or null. A block that leaves the process early ends it
 * with code 0, so a pass also needs the file's last line. Only the marked runs see a check without an assert, or shared
 * data that a block changed.
 */
export function plainRunProblem(file, { status, signal, stdout }) {
	if (signal) return `stopped by ${signal}`;
	if (status !== 0) return `${file} ended with code ${status}`;
	return /^Board check passed\.\r?$/m.test(stdout) ? null : `${file} left before its last line`;
}

/** How many asserts the checks of a run made, by heading. Declarations are left out: they can run in several processes. */
export function assertsByBlock({ units }, { results }) {
	const counts = new Map();
	for (const { record } of results) for (const [index, count] of record.ended) if (isCheck(units[index])) counts.set(units[index].heading, (counts.get(units[index].heading) ?? 0) + count);
	return counts;
}
