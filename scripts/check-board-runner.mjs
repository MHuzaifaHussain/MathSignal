// Checks the parallel runner of the board checks (scripts/run-board-checks.mjs) on small made-up files, before it runs
// the real one: what may pass, what must fail, and that each failure names its block.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertsByBlock, compareAsserts, findProblems, plainRunProblem, readChecks, runChecks } from './lib/board-processes.mjs';
import { chooseProcessCount } from './lib/process-count.mjs';

const STALL_MS = 60_000;
const SHORT_STALL_MS = 10_000;
const NAME = 'made-up-checks.mjs';
const FIRST_LINES = "import assert from 'node:assert/strict';\nimport { limits, countCalls } from './shared.mjs';\n";
const LAST_LINE = "\nconsole.log('Board check passed.');\n";
/** Two blocks that pass, so that there are always several processes and a failure stands beside a success. */
const GOOD_BLOCKS = '// ---- Good one ----\n{\n\tassert.equal(1, 1);\n}\n// ---- Good two ----\nassert.ok(true);\nassert.ok(limits.low < limits.high);\n';

const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'board-runner-')));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));
writeFileSync(join(root, 'shared.mjs'), 'export const limits = { low: 1, high: 2, steps: [1, 2] };\nlet calls = 0;\nexport const countCalls = () => (calls += 1);\n');

let written = 0;
/** Writes a file of checks in a folder of its own, so its name in the messages stays the same. */
function writeChecks(blocks, lineEnd = '\n') {
	written += 1;
	const folder = join(root, String(written));
	mkdirSync(folder);
	const file = join(folder, NAME);
	writeFileSync(file, `${FIRST_LINES.replace('./shared', '../shared')}${blocks}${LAST_LINE}`.replaceAll('\n', lineEnd));
	return file;
}
async function run(blocks, { count = 2, stallMs = STALL_MS, lineEnd } = {}) {
	const file = writeChecks(blocks, lineEnd);
	const checks = readChecks(file);
	return { file, checks, ...(await runChecks(checks, file, { count, stallMs, root })) };
}
const outputOf = ({ results }) => results.map(({ output }) => output).join('');

/** The run fails, and its problems match all of `patterns`. */
async function mustFail(blocks, patterns, options) {
	const result = await run(`${GOOD_BLOCKS}${blocks}`, options);
	assert.ok(result.problems.length > 0, `passed, but had to fail with ${patterns}`);
	for (const pattern of patterns) assert.match(result.problems.join('\n'), pattern);
	return result;
}
const mustNotRead = (blocks, pattern, lists) => assert.throws(() => readChecks(writeChecks(blocks), lists), pattern);
/** The headings that share a process, for every group of more than one. */
const tiedHeadings = (blocks) => readChecks(writeChecks(blocks)).groups.filter((group) => group.length > 1).map((group) => group.map(({ heading }) => heading));

// ---- What passes ----

// Declarations run where they are needed, `seen` ties its two blocks in file order, and nothing asks for `unused`.
const SOUND = `${GOOD_BLOCKS}
const double = (n) => 2 * n;
const unused = double(4);
let seen = 0;
// ---- Fills ----
{
	seen += double(2);
	assert.equal(seen, 4);
}
// ---- Reads ----
for (const n of [1, 2, 3]) assert.ok(n < seen);
assert.equal(seen, 4);
// ---- Alone ----
{
	const { join } = await import('node:path');
	assert.equal(double(join('a').length), 2);
}
`;
for (const lineEnd of ['\n', '\r\n']) {
	const parallel = await run(SOUND, { count: 3, lineEnd });
	assert.deepEqual(parallel.problems, []);
	assert.equal(parallel.results.length, 3);
	assert.equal(outputOf(parallel), '');
	const serial = await runChecks(parallel.checks, parallel.file, { count: 1, stallMs: STALL_MS, root });
	assert.deepEqual(serial.problems, []);
	assert.deepEqual(compareAsserts(parallel.checks, serial, parallel), []);
	assert.deepEqual(Object.fromEntries(assertsByBlock(parallel.checks, parallel)), { 'Good one': 1, 'Good two': 2, Fills: 1, Reads: 4, Alone: 1 });
	const plain = spawnSync(process.execPath, [parallel.file], { encoding: 'utf8' });
	assert.equal(plain.status, 0, plain.stderr);
	assert.equal(plainRunProblem(NAME, plain), null);
}
{
	// With one process Node runs the file as it is, and a block that leaves early would end it with code 0.
	const plainly = (blocks) => spawnSync(process.execPath, [writeChecks(`${GOOD_BLOCKS}${blocks}`)], { encoding: 'utf8' });
	const left = plainly('// ---- Leaves early ----\nprocess.exit(0);\n// ---- Never runs ----\nassert.equal(1, 2);\n');
	assert.equal(left.status, 0);
	assert.equal(plainRunProblem(NAME, left), `${NAME} left before its last line`);
	assert.equal(plainRunProblem(NAME, plainly('// ---- Wrong ----\nassert.equal(1, 2);\n')), `${NAME} ended with code 1`);
	assert.equal(plainRunProblem(NAME, { status: null, signal: 'SIGKILL', stdout: '' }), 'stopped by SIGKILL');
}

// ---- Which blocks stay together ----

const user = (heading, body) => `// ---- ${heading} ----\n{\n\t${body}\n\tassert.ok(true);\n}\n`;
assert.deepEqual(tiedHeadings(`const list = [1];\n${user('Changes', 'list.push(2);')}${user('Other', '')}${user('Reads', 'assert.ok(list);')}`), [['Changes', 'Reads']]);
assert.deepEqual(tiedHeadings(`const list = new Set();\n${user('A', 'assert.ok(list);')}${user('B', 'assert.ok({ list });')}`), [['A', 'B']], 'an empty container ties its readers');
assert.deepEqual(tiedHeadings(`const list = [1];\nconst grow = () => { delete list[0]; };\n${user('A', 'grow();')}${user('B', 'assert.ok(list);')}`), [['A', 'B']], 'a change inside a helper');
assert.deepEqual(tiedHeadings(`const box = { a: 1 };\n${user('A', '[box.a] = [2];')}${user('B', 'assert.ok(box);')}`), [['A', 'B']], 'a change by a pattern');
assert.deepEqual(tiedHeadings(`const box = { a: 1 };\n${user('A', 'Object.assign(box, { a: 2 });')}${user('B', 'assert.ok(box);')}`), [['A', 'B']]);
assert.deepEqual(tiedHeadings(`const make = () => { let n = 0; return () => (n += 1); };\nconst next = make();\n${user('A', 'next();')}${user('B', 'next();')}`), [['A', 'B']], 'a made function may count its calls');
assert.deepEqual(tiedHeadings(`const LETTER = /a/g;\n${user('A', "LETTER.test('a');")}${user('B', "LETTER.test('a');")}`), [['A', 'B']], 'a stepping expression');
assert.deepEqual(tiedHeadings(`const make = () => { const all = []; return { note: (s) => all.push(s), all: () => all }; };\nconst notes = make();\n${user('A', "notes.note('a');")}${user('B', 'assert.ok(notes.all());')}`), [['A', 'B']], 'a made object may collect behind its methods');
// A local of the same name is not the shared one, and reading alone ties nothing.
assert.deepEqual(tiedHeadings(`const list = [1];\n${user('A', 'const list = []; list.push(1);')}${user('B', 'assert.ok(list);')}${user('C', 'assert.ok(list);')}`), []);

// ---- What the file may not hold ----

mustNotRead(`${user('Twice', '')}${user('Twice', '')}`, /:8: the heading "Twice" is already used on line 3/);
mustNotRead(`${user('Real', '')}// ---- Empty ----\n`, /:8: nothing is checked under the heading "Empty"/);
mustNotRead(`{\n// ---- Inside ----\n}\n`, /:4: the heading "Inside" stands inside a statement that starts on line 3/);
mustNotRead('{\n', /made-up-checks\.mjs:\d+: '\}' expected/);
mustNotRead(GOOD_BLOCKS, /no block has the heading "Old name".*renamed or removed/, { knownSeconds: { 'Old name': 3 } });
mustNotRead(GOOD_BLOCKS, /nothing declares oldName.*renamed or removed/, { costlyNames: ['oldName'] });
await assert.rejects(run(''), /made-up-checks\.mjs: there is nothing to check/);

// ---- Failures inside a process ----

// The process prints exactly what a plain run prints.
const wrong = await mustFail('// ---- Wrong ----\n{\n\tconst two = 2;\n\tassert.equal(two, 3, `two is ${two}`);\n}\n', [/^process \d ended with exit code 1 in "Wrong" \(line 11\), at made-up-checks\.mjs:13$/]);
assert.equal(outputOf(wrong), spawnSync(process.execPath, [wrong.file], { encoding: 'utf8' }).stderr);
const unexplained = await mustFail('// ---- Wrong ----\nassert.ok(1 > 2);\n', [/in "Wrong" \(line 11\), at made-up-checks\.mjs:11/]);
assert.match(outputOf(unexplained), /assert\.ok\(1 > 2\)/);

await mustFail('// ---- Leaves ----\n{\n\tassert.ok(true);\n\tprocess.exit(0);\n}\n', [/left before its last line, in "Leaves" \(line 11\)/]);
await mustFail('// ---- Killed ----\n{\n\tprocess.kill(process.pid, "SIGKILL");\n\tawait new Promise(() => setInterval(() => {}, 1000));\n}\n', [/ended with (?:SIGKILL|exit code \d+) in "Killed" \(line 11\)/]);
await mustFail('// ---- Never settles ----\n{\n\tawait new Promise(() => {});\n}\n', [/ended with exit code 13 in "Never settles" \(line 11\)/]);
await mustFail('// ---- Hangs ----\n{\n\tawait new Promise(() => setInterval(() => {}, 1000));\n}\n', [/was stopped: no progress for 10 s in "Hangs" \(line 11\)/], { stallMs: SHORT_STALL_MS });
await mustFail('// ---- Rejects ----\n{\n\tassert.ok(true);\n\tPromise.reject(new Error("nobody listens"));\n\tawait new Promise((resolve) => setTimeout(resolve, 50));\n}\n', [/ended with exit code 1 in "Rejects" \(line 11\)/]);
await mustFail('// ---- Rejects late ----\n{\n\tassert.ok(true);\n\tsetTimeout(() => Promise.reject(new Error("too late")), 50);\n}\n', [/ended with exit code 1 after its last line, at made-up-checks\.mjs:13/]);
await mustFail('// ---- With an unused constant ----\nassert.ok(true);\nconst unused = JSON.parse("{");\n', [/ended with exit code 1 in "With an unused constant" \(line 12\)/]);

// ---- Blocks that need each other ----

await mustFail(`${user('Makes', 'var made = 3;')}${user('Needs', 'assert.equal(made, 3);')}`, [/in "Needs"/]);
// Changes the parser can't see: through another name, in an imported module, on the process.
const hiddenFill = 'const shared = { list: [0] };\nconst alias = () => shared.list;\n// ---- Fills by another name ----\n{\n\tconst list = alias();\n\tlist.push(1);\n\tassert.ok(true);\n}\n// ---- Reads ----\nassert.ok(shared.list.length > 0);\n';
await mustFail(hiddenFill, [/"Fills by another name" .* left shared changed\. Blocks in other processes/]);
await mustFail(user('Changes a module', 'const { steps } = limits; steps.push(3);'), [/"Changes a module" .* left an export of shared\.mjs changed/]);
await mustFail(user('Sets a variable', "process.env.MADE_UP = '1';"), [/"Sets a variable" .* left process\.env \(MADE_UP\) changed/]);
await mustFail(user('Leaves a stub', 'globalThis.document = {};'), [/"Leaves a stub" .* left globalThis \(document\) changed/]);
await mustFail(user('Stubs a built-in', 'Math.random = () => 0;'), [/"Stubs a built-in" .* left a built-in \(Math\.random\) changed/]);
await mustFail(`class Tally { static count = 0; static raise() { this.count += 1; } }\n${user('Counts', 'Tally.raise();')}${user('Reads the count', 'assert.ok(Tally);')}`, [/"Counts" .* left Tally changed/]);
await mustFail(user('Swallows errors', "process.on('uncaughtException', () => {});"), [/"Swallows errors" .* left the process's listeners \(uncaughtException\) changed/]);
await mustFail('// ---- Empty loop ----\nfor (const step of limits.steps.filter((n) => n > 5)) assert.ok(step);\n', [/got through a check without one assert, in "Empty loop" \(line 11\)/]);

// State hidden inside a module can't be seen in a normal run. The comparison with one process shows it.
const hidden = await run(`${user('Counts first', 'countCalls();')}// ---- Counts second ----\nfor (let left = countCalls(); left > 0; left -= 1) assert.ok(left);\n`);
assert.deepEqual(hidden.problems, []);
const hiddenSerial = await runChecks(hidden.checks, hidden.file, { count: 1, stallMs: STALL_MS, root });
assert.deepEqual(compareAsserts(hidden.checks, hiddenSerial, hidden), ['"Counts second" (made-up-checks.mjs:9): 2 in one process, 1 in parallel']);

// ---- The proof, with records that were tampered with ----

const sound = await run(GOOD_BLOCKS);
const problemsWith = (change) => {
	const results = sound.results.map((result) => ({ ...result, record: { ...result.record, reached: [...result.record.reached], ended: new Map(result.record.ended) } }));
	return findProblems(sound.checks, change(results) ?? results, sound.expected, STALL_MS).join('\n');
};
assert.equal(problemsWith(() => {}), '');
assert.match(problemsWith((results) => { results[0].record.text = 'other'; }), /process 1 read another made-up-checks\.mjs/);
assert.match(problemsWith((results) => { results[0].record.reached.pop(); }), /process 1 did not run its units once each and in order/);
assert.match(problemsWith((results) => { results[0].record.seconds = null; }), /process 1 left before its last line/);
assert.match(problemsWith((results) => results.slice(1)), /the check in "Good (?:one|two)" \(line \d+\) ran in 0 processes, not in one/);
assert.match(problemsWith((results) => [...results, results[0]]), /ran in 2 processes, not in one/);
assert.match(problemsWith((results) => { results[0].code = null; results[0].signal = 'SIGKILL'; }), /process 1 ended with SIGKILL/);

// ---- How many processes ----

const GB = 2 ** 30;
const countFor = (cpus, freeGb, wanted) => chooseProcessCount({ cpus, freeBytes: freeGb * GB, wanted }).count;
assert.deepEqual([countFor(4, 14), countFor(2, 7), countFor(16, 60), countFor(8, 5), countFor(8, 1), countFor(1, 14)], [4, 2, 4, 2, 1, 1]);
assert.deepEqual([countFor(8, 1, '4'), countFor(8, 60, '1'), countFor(2, 7, '')], [4, 1, 2]);
for (const wanted of ['0', '5', '2.5', 'four', '-1']) assert.throws(() => countFor(4, 14, wanted), /BOARD_CHECK_WORKERS must be a whole number from 1 to 4/);

console.log('Board check runner passed.');
