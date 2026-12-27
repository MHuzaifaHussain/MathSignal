// Runs scripts/check-boards.mjs in up to four processes at once, because one after the other its blocks take many minutes.
//   node scripts/run-board-checks.mjs                     all blocks
//   node scripts/run-board-checks.mjs --only "<text>"     only the blocks with this text in their heading; repeatable
//   node scripts/run-board-checks.mjs --compare           once in one process and once in parallel: every check must make
//                                                         the same number of asserts in both. Works with --only as well
//   BOARD_CHECK_WORKERS=<1 to 4>                          the number of processes; 1 is plain `node scripts/check-boards.mjs`
//
// A new block needs no change here. Blocks that share something they change run together, in the order of the file, when
// the change is written out: a top-level `let`, a list that starts empty, `shared.push(…)`. A block that changes shared
// data in any other way fails the run, by name. What no check can see is state that nothing shows: a counter a module of
// src/ doesn't export, a private field, a value kept by a function inside a list, a file on disk. --compare is the test
// for that: run it after adding something that blocks share.
import { spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { assertsByBlock, compareAsserts, describeRun, plainRunProblem, readChecks, runChecks } from './lib/board-processes.mjs';
import { chooseProcessCount } from './lib/process-count.mjs';

const FILE = 'scripts/check-boards.mjs';
/** A block may take minutes on a slow machine. One that reaches nothing new for this long is stuck. */
const STALL_MS = 10 * 60 * 1000;
/** Constants that take many seconds to make: the blocks that read one share a process, so it is made once. */
const COSTLY_NAMES = ['vectorSpeech'];
/** Seconds of the slowest blocks. They only balance the processes: a wrong number costs time, never a check. */
const KNOWN_SECONDS = {
	'VectorBoard2D batch 4: the 4-place boards are the base for VectorRank (decision 0029)': 79,
	'VectorBoard2D batch 4: the published boards are unchanged (decision 0029)': 69,
	'VectorBoard2D (decision 0014)': 68,
	'DistributionCurve (decision 0035): the batch-2 boards are unchanged': 58,
	'VectorBoard2D batch 4: numbers (decision 0029)': 45,
	"VectorRank (decision 0030): the review's fixes": 41,
	'FunctionCurve batch 3: every board keeps working on the narrowest planes (decision 0034)': 32,
	'VectorRank (decision 0030): names at the tips': 32,
	'VectorRank (decision 0030): the length-1 view': 28,
	'DistributionCurve (decision 0035): beta-sure': 28,
	'FunctionCurve week 3: the published board is unchanged (decision 0026)': 23,
	'FunctionCurve batch 3: the batch-1 boards are unchanged (decision 0034)': 22,
	'FunctionCurve week 3: activation-slopes (decision 0026)': 17,
	'FunctionCurve: setups, state and every sentence (decision 0020)': 12,
	'FunctionCurve week 3: chain-of-rulers (decision 0026)': 11,
	'DistributionCurve (decision 0035): every new file': 10,
	'DistributionCurve (decision 0035): bus-wait': 9,
	'VectorBoard2D batch 4: the published setups in words (decision 0029)': 8,
	'DistributionBoard week 3: the published board is unchanged (decision 0027)': 7,
	'DistributionBoard density mode (decision 0018)': 7,
	'Regression board (decision 0032): nothing given away before the reveal': 7,
	'DistributionBoard week 3: geometric-memory (decision 0027)': 5,
	'DistributionBoard week 3: the count and sums islands on the server (decision 0027)': 5,
	'Regression board (decision 0032): lines that depend only on the reveal': 5,
	'FunctionCurve batch 3: logit drawing (decision 0034)': 6,
	"FunctionCurve week 3: the ruler's dotted legs strike axis numbers (decision 0026)": 6,
	'FunctionCurve week 3: exp-slope': 6,
	'DistributionCurve (decision 0035): cdf-stairs': 5,
};

const { values: flags } = parseArgs({ options: { only: { type: 'string', multiple: true }, compare: { type: 'boolean' } } });

function fail(problems) {
	console.error(`\nBoard check FAILED:\n${problems.map((problem) => `  ${problem}`).join('\n')}`);
	process.exit(1);
}

/** Exactly `node scripts/check-boards.mjs`: no plan, no marks. */
function runPlainly() {
	const { error, ...run } = spawnSync(process.execPath, [FILE], { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: Infinity });
	if (error) throw error;
	process.stdout.write(run.stdout);
	const problem = plainRunProblem(FILE, run);
	if (problem) fail([problem]);
	process.exit(0);
}

async function runAndReport(checks, options) {
	const run = await runChecks(checks, FILE, options);
	console.log(describeRun(checks, run));
	if (run.problems.length > 0) fail(run.problems);
	return run;
}

async function compare(checks, options) {
	console.log('In one process:');
	const serial = await runAndReport(checks, { ...options, count: 1 });
	console.log(`\nIn ${options.count} processes:`);
	const parallel = await runAndReport(checks, options);
	if (parallel.results.length < 2) fail(['the chosen blocks all share one process, so there is nothing to compare: choose more']);
	const differences = compareAsserts(checks, serial, parallel);
	if (differences.length > 0) fail(differences);
	const counts = assertsByBlock(checks, parallel);
	console.log('\nasserts by block, the same in both runs:');
	for (const [heading, count] of counts) console.log(`${String(count).padStart(9)}  ${heading}`);
	console.log(`\nSame asserts: ${counts.size} blocks, ${counts.values().reduce((sum, count) => sum + count, 0)} asserts. ${serial.seconds.toFixed(0)} s in one process, ${parallel.seconds.toFixed(0)} s in ${parallel.results.length}.`);
}

// An ordinary exit, so that the processes are stopped as well.
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));

const { count, reason } = chooseProcessCount({ wanted: process.env.BOARD_CHECK_WORKERS, cpus: availableParallelism(), freeBytes: process.availableMemory() });
// Two processes at least: a comparison of one with itself shows nothing.
const options = { count: flags.compare ? Math.max(count, 2) : count, stallMs: STALL_MS, only: flags.only };
if (count === 1 && !flags.only && !flags.compare) {
	console.log(`Board checks in one process: ${reason}.`);
	runPlainly();
}
const checks = readChecks(FILE, { knownSeconds: KNOWN_SECONDS, costlyNames: COSTLY_NAMES });
console.log(`Board checks in ${options.count === 1 ? 'one process' : `${options.count} processes`}: ${reason}.`);
if (flags.compare) await compare(checks, options);
else {
	const { expected, seconds } = await runAndReport(checks, options);
	console.log(`${expected.length} blocks in ${seconds.toFixed(1)} s.`);
	console.log(flags.only ? 'The chosen blocks passed; the others did not run.' : 'Board check passed.');
}
