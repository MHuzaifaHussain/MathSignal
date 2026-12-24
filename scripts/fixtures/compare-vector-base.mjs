// VectorBoard2D's pure modules at a base commit against the working tree's, over the full sweep of states the fixtures
// are too small for: a and b anywhere together, every weight, stage, shape and length, and a Check, a move and a refused
// step from every moved state. Every string and drawing field goes through compareFormatterOnly. A gate script: it takes
// a minute or more per large setup, so it isn't part of check-boards. It writes to a scratch folder only, and removes it.
//
// node scripts/fixtures/compare-vector-base.mjs <commit> [--setup <id>]... [--expect none|classes]
// --expect none (the default): any difference fails. --expect classes: the changes decision 0029's parts bring, counted;
// compare with the fixtures' own commit then, because the classes are counted from the board as it was.
// It renders nothing, so classes (e), (f) and (g), which only markup shows, are the fixtures' to check.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VECTOR_SETUPS, compareFormatterOnly, drawingOf, loadModules, stringsOf } from './make-vector-board-published.mjs';
import { addClasses, expectedClasses, noClasses, partsInForce } from './vector-board-classes.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const ARCHIVED = ['package.json', 'src/components/react', 'src/design'];
const MAX_BUFFER = 1 << 29;
const CHECK = { type: 'check' };
const VIEW = 5;
/** On these setups only a Length cell's spoken half says "about", so the strings compared here have no class (c). */
const ABOUT_ONLY_IN_CELLS = ['span-reach', 'span-shape'];

/** Unpacks the board at `commit` into a scratch folder, hands `use` its URL, and removes the folder. */
async function withBase(commit, use) {
	const folder = mkdtempSync(join(tmpdir(), 'vector-base-'));
	try {
		writeFileSync(join(folder, 'base.tar'), execFileSync('git', ['archive', commit, ...ARCHIVED], { cwd: REPO, maxBuffer: MAX_BUFFER }));
		execFileSync('tar', ['-xf', 'base.tar'], { cwd: folder });
		return await use(pathToFileURL(`${folder}/`));
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

// ---- The sweep ----

const indices = (count) => Array.from({ length: count }, (_, index) => index);
const grid = (limit) => indices(2 * limit + 1).flatMap((x) => indices(2 * limit + 1).map((y) => [x - limit, y - limit]));
const values = ({ min, max, step }) => indices(Math.round((max - min) / step) + 1).map((index) => min + index * step);
const samePoint = (one, two) => one[0] === two[0] && one[1] === two[1];
const distinct = (points) => [...new Map(points.map((point) => [String(point), point])).values()];
const GUESSES = [{ type: 'sign', sign: 'negative' }, { type: 'span-guess', guess: 'plane' }, { type: 'shape-guess', guess: 'diamond' }];
const SHAPES = ['l1', 'l2', 'linf', 'all'];

/** The board after its answer: from the guess where one answer reveals, else from Show the answer. */
function answered(vst, setupId) {
	const once = [...GUESSES, CHECK].reduce(vst.reducer, vst.initialState(setupId));
	return once.checked ? once : [CHECK, { type: 'show-answer' }].reduce(vst.reducer, once);
}

/** Every a, b, c, d and stage, before and after Check, with no verdict showing; then the presets and city-walk's shapes. */
function* boardStates({ vs, vst }, setupId) {
	const setup = vs.getSetup(setupId);
	const combine = setup.kind === 'combine';
	const stages = setup.stages.length > 0 ? setup.stages : [setup.openingStage];
	const weights = setup.scaleRange ? values(setup.scaleRange) : [setup.opening.scalar];
	const allB = setup.kind === 'cart' ? distinct([...setup.presets.map((preset) => preset.b), setup.opening.b]) : grid(setup.limitB);
	for (const base of [vst.initialState(setupId), answered(vst, setupId)]) {
		const moved = { ...base, activePreset: null, before: null, feedback: null };
		for (const stage of stages) {
			for (const a of grid(setup.limitA)) {
				// Every a with every b, c and d is 57 million states on span-reach, so there b moves with a at the opening only.
				const bs = combine && !samePoint(a, setup.opening.a) ? [setup.opening.b] : allB;
				for (const b of bs) for (const scalar of weights) for (const scalarD of combine ? weights : [base.scalarD]) yield { ...moved, stage, a, b, scalar, scalarD };
			}
		}
		for (const preset of setup.presets) {
			const shown = vst.reducer(base, { type: 'preset', id: preset.id });
			yield shown;
			for (const other of setup.presets) yield vst.reducer(shown, { type: 'preset', id: other.id });
		}
		if (setup.kind !== 'norms') continue;
		for (const measure of SHAPES) for (const radius of values(setup.radiusRange)) for (const stage of stages) for (const a of grid(setup.limitA)) yield { ...moved, a, measure, radius, stage };
	}
}

/** What a reader's own action says from a moved state: a Check, a move, and a step in each direction, refused or not. */
function* actedStates({ vs, vst }, setupId) {
	const { limitA, scaleRange, kind } = vs.getSetup(setupId);
	const open = vst.initialState(setupId);
	const act = (state, action) => [vst.reducer(state, action), action];
	const checks = {
		add: () => grid(VIEW).map((to) => ({ type: 'move', id: 'guess', to })),
		cart: () => grid(VIEW).map((to) => ({ type: 'move', id: 'a', to })),
		scale: () => values(scaleRange).map((value) => ({ type: 'scalar', weight: 'c', value })),
	};
	for (const action of checks[kind]?.() ?? []) yield act(vst.reducer(open, action), CHECK);
	const done = answered(vst, setupId);
	for (const to of grid(limitA)) {
		for (const handle of vst.handleIds(done)) {
			const [moved, action] = act(done, { type: 'move', id: handle, to });
			yield [moved, action];
			for (const axis of vst.AXES) for (const direction of vst.DIRECTIONS) yield act(moved, { type: 'step', id: handle === 'sum' ? 'b' : handle, axis, direction });
		}
	}
}

// ---- The count of rounded numbers ----

const ROUNDED = /(≈|about) −?\d+\.\d\d(?!\d|°)/;

/** Collects the different strings of a record that hold a 2-place rounded number, each shown or said text once. */
function collectRounded(found, { strings }) {
	const texts = [
		strings.boardLabel, strings.statusLine.visible, ...strings.readoutLines.map((line) => line.visible), strings.feedbackLine?.visible, strings.listsLine?.visible,
		...strings.tableRows.map((row) => row.length), ...strings.refusalNotes.map((note) => note.text), ...Object.values(strings.announcements),
	];
	for (const text of texts) if (text && ROUNDED.test(text)) found.add(text);
}

// ---- The compare ----

function compareBoards(base, tree, setupId, parts) {
	const classes = noClasses();
	const rounded = new Set();
	let states = 0;
	const compare = (state, actions) => {
		const [old, now] = [base, tree].map((board) => ({ key: JSON.stringify(state), strings: stringsOf(board, state, actions), drawing: drawingOf(board, state) }));
		collectRounded(rounded, old);
		addClasses(classes, compareFormatterOnly(old, now, parts));
		states += 1;
	};
	for (const state of boardStates(tree, setupId)) compare(state, []);
	for (const [state, action] of actedStates(tree, setupId)) compare(state, [action]);
	return { states, rounded: rounded.size, classes };
}

/** What is wrong with the counts, given what the strings compared here can show; empty when nothing is. */
function wrongClasses(setupId, classes, parts) {
	const { some, none } = expectedClasses(setupId, parts);
	const seen = (name) => 'abcd'.includes(name) && !(name === 'c' && ABOUT_ONLY_IN_CELLS.includes(setupId));
	return [...some.filter((name) => seen(name) && classes[name] === 0).map((name) => `none of class (${name})`), ...none.filter((name) => classes[name] > 0).map((name) => `${classes[name]} of class (${name})`)];
}

async function main() {
	const args = process.argv.slice(2);
	const flags = { '--setup': [], '--expect': [] };
	const commits = [];
	for (let index = 0; index < args.length; index += 1) {
		if (Object.hasOwn(flags, args[index])) flags[args[index]].push(args[(index += 1)]);
		else commits.push(args[index]);
	}
	const [expect = 'none'] = flags['--expect'];
	if (commits.length !== 1 || commits[0].startsWith('-') || !['none', 'classes'].includes(expect)) throw new Error('usage: compare-vector-base.mjs <commit> [--setup <id>]... [--expect none|classes]');
	const setups = flags['--setup'].length > 0 ? flags['--setup'] : VECTOR_SETUPS;
	for (const setupId of setups) if (!VECTOR_SETUPS.includes(setupId)) throw new Error(`compare-vector-base: "${setupId}" is not a VectorBoard2D setup`);
	const parts = expect === 'classes' ? partsInForce() : [];
	const tree = await loadModules();
	let failed = false;
	await withBase(commits[0], async (root) => {
		const base = await loadModules(root);
		for (const setupId of setups) {
			try {
				const { states, rounded, classes } = compareBoards(base, tree, setupId, parts);
				const wrong = wrongClasses(setupId, classes, parts);
				if (wrong.length > 0) throw new Error(wrong.join(', '));
				console.log(`${setupId}: ${states} states match; ${rounded} different strings with a 2-place number at ${commits[0]}${expect === 'classes' ? `; ${JSON.stringify(classes)}` : ''}`);
			} catch (error) {
				failed = true;
				console.error(`${setupId}: ${error.message}`);
			}
		}
	});
	if (failed) process.exit(1);
	console.log(`the vector board matches ${commits[0]}${expect === 'classes' ? ' by class' : ''}`);
}

await main();
