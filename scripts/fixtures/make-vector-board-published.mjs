// The seven VectorBoard2D setups, frozen: what each one shows and says (every sentence with its spoken half, every table
// cell, step row, note and announcement) and what it draws (every piece and label on the plane), over every state the
// published pages teach and every state the batch-1 checks build. Written once, before decision 0029 changes the
// board's numbers and spoken words. Never regenerate a file: a change here is a change to a published page.
//
// States come from the reducer: each enumerator below runs actions from the opening, so a reader can reach every one.
// Then come the states the frozen checks build by spreading fields, some of which no reader can reach. The full sweep
// of both vectors, which is too large for a file, is compare-vector-base.mjs.
//
// The first set ('published') is compared by class (vector-board-classes.mjs): with no part of 0029 in force that means
// equal. The second set ('0029') is written once 0029 is done, and is always compared exactly.
//
// node scripts/fixtures/make-vector-board-published.mjs                       prints the state counts
// node scripts/fixtures/make-vector-board-published.mjs --write [--set 0029]  writes the files
// node scripts/fixtures/make-vector-board-published.mjs --check [--set 0029]  recomputes and compares; never writes
// Each takes [--setup <id>], more than once for several setups.
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { remembered } from '../lib/remember.mjs';
import { assertRecordSerializable } from './make-function-curve-week2.mjs';
import { NORMS_SETUP, addClasses, compareLength, compareMarkup, compareText, expectedClasses, noClasses, partsInForce } from './vector-board-classes.mjs';

export { expectedClasses };

/** The published setups in page order (vectors, dot product, span), then city-walk, which its page adds. */
export const VECTOR_SETUPS = ['trips-add', 'trips-scale', 'cart-push', 'align', 'span-reach', 'span-shape', NORMS_SETUP];
const SETS = { published: 'vector-board', '0029': 'vector-board-0029' };

export function fixturePath(setupId, set = 'published') {
	if (!VECTOR_SETUPS.includes(setupId)) throw new Error(`make-vector-board-published: "${setupId}" is not a VectorBoard2D setup`);
	if (!Object.hasOwn(SETS, set)) throw new Error(`make-vector-board-published: unknown set "${set}"; use ${Object.keys(SETS).join(' or ')}`);
	return fileURLToPath(new URL(`./${SETS[set]}-${setupId}.json.gz`, import.meta.url));
}

// ---- The board's modules ----

const REPO = new URL('../../', import.meta.url);
const REACT = 'src/components/react';

/** The board's pure modules under `root`, a folder laid out as the repository is. */
export async function loadModules(root = REPO) {
	const from = (file) => import(new URL(`${REACT}/vectorBoard/${file}`, root).href);
	const [vs, vst, vd, nd, layout] = await Promise.all(['setups.ts', 'state.ts', 'describe.ts', 'normsDescribe.ts', 'labelLayout.ts'].map(from));
	return { vs, vst, vd, nd, layout };
}

// ---- Names that moved (decision 0037) ----
// Decision 0037 changes where a name may stand in three cases: beside an arrowhead it shortens, which the names of the span
// setups keep clear of; where two names shared a spot; and where the search for a clear layout used to run out of steps.
// Those are the only differences allowed, and they are proved: with the rules taken out of labelLayout.ts, every name must
// still stand exactly where the fixture has it. If a rule is worded differently one day, it isn't taken out and the
// compare fails.

const BEFORE_0037 = '?before-0037';
const RULES_0037 = [
	[/^const ARROWHEAD_MAX_SHARE = [\d.]+;$/m, 'const ARROWHEAD_MAX_SHARE = Infinity;'],
	['return namesCollide(greedy) ? (namesApartLayout(options) ?? greedy) : greedy;', 'return greedy;'],
	['return labelsCollide(usual, planeSize) ? placeApart(state, planeSize) : usual;', 'return usual;'],
	// The search as it was: every dead end walked to its end, and 4,000 steps, whose end it now reports.
	['stillLeft.some((spots) => spots.length === 0) ? null : search(', 'search('],
	[/^const SEARCH_BUDGET = \d+;$/m, 'const SEARCH_BUDGET = 4000;'],
	['if (--budget < 0) return null;', "if (--budget < 0) { globalThis[Symbol.for('vector-board-out-of-steps')] = true; return null; }"],
];
const OUT_OF_STEPS = Symbol.for('vector-board-out-of-steps');

/** Whether the search as it was gives up on this plane before it knows the answer. */
function ranOutOfSteps(state, size) {
	globalThis[OUT_OF_STEPS] = false;
	layoutBefore.placedLabels(state, size);
	return globalThis[OUT_OF_STEPS];
}

/** labelLayout.ts without those rules. */
async function loadLayoutBefore() {
	registerHooks({
		load(url, context, nextLoad) {
			if (!url.endsWith(BEFORE_0037)) return nextLoad(url, context);
			const loaded = nextLoad(url.slice(0, -BEFORE_0037.length), context);
			return { ...loaded, source: RULES_0037.reduce((source, [rule, none]) => source.replace(rule, none), String(loaded.source)) };
		},
	});
	return import(new URL(`${REACT}/vectorBoard/labelLayout.ts${BEFORE_0037}`, REPO).href);
}

const HELD = Symbol.for('vector-board-held-state');
let hooked = false;

/** Makes the island open on the state in globalThis[HELD], so it can be rendered in any state on the server. */
async function holdOpeningState() {
	if (hooked) return;
	hooked = true;
	await import('../lib/tsx-hooks.mjs');
	registerHooks({
		resolve(specifier, context, nextResolve) {
			const found = nextResolve(specifier, context);
			const opens = specifier.endsWith('/state.ts') && context.parentURL?.endsWith('/VectorBoard2D.tsx');
			return opens ? { ...found, url: `${found.url}?held`, format: 'module', shortCircuit: true } : found;
		},
		load(url, context, nextLoad) {
			if (!url.endsWith('?held')) return nextLoad(url, context);
			const real = JSON.stringify(url.slice(0, -'?held'.length));
			const source = `import { initialState as open } from ${real};\nexport * from ${real};\nexport const initialState = (id) => globalThis[Symbol.for('vector-board-held-state')] ?? open(id);\n`;
			return { format: 'module', source, shortCircuit: true };
		},
	});
}

/**
 * Renders the island under `root` in a given state, as its server markup. Run it in a process of its own: it changes how
 * .tsx files load for the whole process (scripts/lib/tsx-hooks.mjs).
 */
export async function loadIsland(root = REPO) {
	await holdOpeningState();
	const { createElement } = await import('react');
	const { renderToStaticMarkup } = await import('react-dom/server');
	const { default: VectorBoard2D } = await import(new URL(`${REACT}/VectorBoard2D.tsx`, root).href);
	return (state) => {
		globalThis[HELD] = state;
		try {
			return renderToStaticMarkup(createElement(VectorBoard2D, { setup: state.setupId }));
		} finally {
			globalThis[HELD] = undefined;
		}
	};
}

const modules = await loadModules();
const { vs, vst } = modules;
const layoutBefore = await loadLayoutBefore();

// ---- States ----

/** The state's JSON with its keys sorted, so a state built by spreading fields matches the same state a reducer built. */
function canonicalKey(value) {
	if (value === null || typeof value !== 'object') return JSON.stringify(value);
	if (Array.isArray(value)) return `[${value.map(canonicalKey).join(',')}]`;
	return `{${Object.keys(value).sort().map((name) => `${JSON.stringify(name)}:${canonicalKey(value[name])}`).join(',')}}`;
}

/**
 * The states of one setup in the order first reached, each once, with the actions that reached it and whether it is a
 * `page` state: one a page walks through (the opening, a Check, a preset, one vector moved), whose island and placed
 * labels are recorded too.
 */
function stateList(setupId) {
	const entries = new Map();
	const add = (state, { action = null, page = false } = {}) => {
		const key = canonicalKey(state);
		const entry = entries.get(key) ?? { key, state, actions: new Map(), page: false };
		entries.set(key, entry);
		if (action) entry.actions.set(JSON.stringify(action), action);
		entry.page ||= page;
		return state;
	};
	return {
		add,
		/** Runs one action, records where it leads and returns it. */
		go: (state, action, page = false) => add(vst.reducer(state, action), { action, page }),
		setup: vs.getSetup(setupId),
		open: vst.initialState(setupId),
		entries: () => [...entries.values()],
	};
}

const indices = (count) => Array.from({ length: count }, (_, index) => index);
const wholeRange = (limit) => indices(2 * limit + 1).map((index) => index - limit);
const gridOf = (values) => values.flatMap((x) => values.map((y) => [x, y]));
const grid = (limit) => gridOf(wholeRange(limit));
const oddGrid = (limit) => gridOf(wholeRange(limit).filter((value) => value % 2 !== 0));
const sliderValues = ({ min, max, step }) => indices(Math.round((max - min) / step) + 1).map((index) => min + index * step);
const samePoint = (one, two) => one[0] === two[0] && one[1] === two[1];
const plus = (a, b) => [a[0] + b[0], a[1] + b[1]];

const CHECK = { type: 'check' };
const SHOW_ANSWER = { type: 'show-answer' };
const move = (id, to) => ({ type: 'move', id, to });
const stageTo = (stage) => ({ type: 'stage', stage });
const presetTo = (id) => ({ type: 'preset', id });
const scalar = (weight, value) => ({ type: 'scalar', weight, value });
const VIEW = 5;
const ORIGIN = [0, 0];

/** The guess each setup's Check takes, right one first, and how each is set. */
const GUESSES = {
	'trips-add': [[move('guess', [4, 5])]],
	'trips-scale': [[scalar('c', -1)]],
	'cart-push': [[move('a', [3, 4])]],
	align: ['negative', 'zero', 'positive'].map((sign) => [{ type: 'sign', sign }]),
	'span-reach': [[scalar('d', 2)]],
	'span-shape': ['line', 'plane', 'origin'].map((guess) => [{ type: 'span-guess', guess }]),
	[NORMS_SETUP]: ['diamond', 'circle', 'square'].map((guess) => [{ type: 'shape-guess', guess }]),
};
const ONE_SHOT = ['align', 'span-shape', NORMS_SETUP];

/** Every step from `state`: where each allowed one leads, and each refused one with its reason. */
function stepsFrom(list, state, onlyRefused) {
	for (const id of vst.steppableVectors(state)) {
		for (const axis of vst.AXES) {
			for (const direction of vst.DIRECTIONS) {
				const refusal = vst.stepRefusal(state, id, axis, direction);
				if (refusal || !onlyRefused) list.go(state, { type: 'step', id, axis, direction });
			}
		}
	}
}

/** The path every setup shares: the opening, each guess and its Check, Show the answer, the stages, presets and table. */
function pageStates(list) {
	const { setup, open, go, add } = list;
	add(open, { action: { type: 'reset' }, page: true });
	const table = (state) => go(go(state, { type: 'table', open: true }), { type: 'table', open: false });
	table(open);
	stepsFrom(list, open, false);
	const stages = setup.stages.length > 0 ? setup.stages : [setup.openingStage];
	const stagesOf = (state) => stages.filter((stage) => vst.stageAllowed(state, stage)).map((stage) => go(state, stageTo(stage), true));
	stagesOf(open);
	const missed = go(open, CHECK, true);
	const presetsAfter = (state) => setup.presets.map((preset) => go(state, presetTo(preset.id), true));
	if (!ONE_SHOT.includes(setup.id)) {
		const shown = go(go(missed, CHECK, true), SHOW_ANSWER, true);
		[shown, ...stagesOf(shown)].forEach(presetsAfter);
	}
	const checks = GUESSES[setup.id].map((actions) => {
		const picked = actions.reduce((state, action) => go(state, action, true), open);
		return go(picked, CHECK, true);
	});
	for (const answered of checks) {
		stagesOf(answered);
		presetsAfter(answered);
	}
	const done = checks[0];
	table(done);
	stepsFrom(list, done, false);
	const bases = setup.stages.length > 0 ? stagesOf(done) : [done];
	for (const base of bases) {
		for (const shown of presetsAfter(base)) {
			table(shown);
			stepsFrom(list, shown, true);
			// align compares with the preset before, so every one follows every other.
			for (const other of setup.presets) go(shown, presetTo(other.id));
		}
	}
	return { done, bases };
}

/** One vector over its whole box, the other where `base` has it; at an edge, the refused steps too. */
function sweepHandle(list, base, handle, limit, page) {
	for (const to of grid(limit)) stepsFrom(list, list.go(base, move(handle, to), page), true);
}

/** a and b both moved, each over the odd coordinates in its box. */
function sweepBoth(list, base) {
	const { limitA, limitB } = list.setup;
	for (const a of oddGrid(limitA)) {
		const moved = vst.reducer(base, move('a', a));
		for (const b of oddGrid(limitB)) list.go(moved, move('b', b));
	}
}

/** Check from a moved state: the first miss, and the second, whose verdict offers the answer. */
function checkFrom(list, state) {
	list.go(list.go(state, CHECK), CHECK);
}

/** trips-add: every guess checked, a and b swept in every stage, both moved, and both routes. */
export function tripsAddStates() {
	const list = stateList('trips-add');
	const { open, go } = list;
	const { done, bases } = pageStates(list);
	for (const stage of ['trips', 'arrows']) {
		const before = go(open, stageTo(stage));
		for (const to of grid(VIEW)) {
			const guessed = go(before, move('guess', to), stage === open.stage);
			stepsFrom(list, guessed, true);
			checkFrom(list, guessed);
		}
	}
	for (const base of bases) {
		const page = base.stage === open.stage || base.stage === 'arrows';
		sweepHandle(list, base, 'a', VIEW, page);
		sweepHandle(list, base, 'sum', VIEW, page);
		go(go(base, { type: 'other-order', on: true }, true), { type: 'other-order', on: false });
		// b goes back to zero first, so a may go anywhere and the end of b then lands on a + b.
		const still = vst.reducer(base, move('sum', base.a));
		for (const a of oddGrid(VIEW)) {
			const moved = vst.reducer(still, move('a', a));
			for (const b of oddGrid(VIEW)) {
				const sum = plus(a, b);
				if (Math.max(...sum.map(Math.abs)) <= VIEW) go(moved, move('sum', sum));
			}
		}
	}
	// The frozen checks: every guess, and every a and b whose sum is on the board, with b's own route shown after Check.
	for (const stage of ['trips', 'arrows', 'lists']) {
		for (const guess of grid(VIEW)) list.add({ ...open, stage, guess });
		for (const a of grid(VIEW)) {
			for (const b of grid(VIEW)) {
				if (Math.max(...plus(a, b).map(Math.abs)) <= VIEW) list.add({ ...open, stage, checked: true, otherOrder: true, a, b });
			}
		}
	}
	list.add({ ...open, feedback: { kind: 'trip', result: 'product' } });
	go(go(open, CHECK), move('guess', [4, 4]));
	const eastward = { type: 'step', id: 'a', axis: 'x', direction: 1 };
	[presetTo('there-and-back'), eastward, eastward].reduce((state, action) => go(state, action), done);
	list.add({ ...open, checked: true, a: [-5, -5], b: [1, 0] });
	openedPresets(list);
	return list.entries();
}

/** Every preset pressed on an opening marked checked, as the frozen checks build them: no verdict, no answer set. */
function openedPresets(list) {
	const checked = list.add({ ...list.open, checked: true });
	for (const preset of list.setup.presets) list.go(checked, presetTo(preset.id), true);
}

/** trips-scale: every c checked, and every a with every c, in both stages, before and after Check. */
export function tripsScaleStates() {
	const list = stateList('trips-scale');
	const { setup, open, go } = list;
	const { bases } = pageStates(list);
	const values = sliderValues(setup.scaleRange);
	const befores = setup.stages.map((stage) => go(open, stageTo(stage)));
	for (const before of befores) for (const value of values) checkFrom(list, go(before, scalar('c', value), true));
	for (const base of [...befores, ...bases]) {
		sweepHandle(list, base, 'a', setup.limitA, base.stage === open.stage);
		for (const value of values) {
			const scaled = go(base, scalar('c', value), true);
			for (const a of grid(setup.limitA)) go(scaled, move('a', a));
		}
	}
	for (const stage of setup.stages) {
		for (const checked of [false, true]) {
			for (const a of grid(setup.limitA)) for (const value of values) list.add({ ...open, stage, checked, otherOrder: checked, a, scalar: value });
		}
	}
	[CHECK, CHECK, SHOW_ANSWER, scalar('c', 1)].reduce((state, action) => go(state, action), open);
	openedPresets(list);
	return list.entries();
}

/** cart-push: every push before Check, checked once and twice, then after Check on every track. */
export function cartPushStates() {
	const list = stateList('cart-push');
	const { setup, open, go } = list;
	const { done } = pageStates(list);
	for (const to of grid(VIEW)) {
		const pushed = go(open, move('a', to), true);
		stepsFrom(list, pushed, true);
		checkFrom(list, pushed);
	}
	sweepHandle(list, done, 'a', VIEW, true);
	for (const preset of setup.presets) sweepHandle(list, vst.reducer(done, presetTo(preset.id)), 'a', VIEW, false);
	const tracks = [...new Map([setup.opening.b, ...setup.presets.map((preset) => preset.b)].map((b) => [String(b), b])).values()];
	for (const checked of [false, true]) {
		for (const a of grid(VIEW)) for (const b of tracks) list.add({ ...open, checked, otherOrder: checked, a, b });
	}
	openedPresets(list);
	return list.entries();
}

/** align: a and b swept and both moved after Check; the frozen checks draw every pair, before Check too. */
export function alignStates() {
	const list = stateList('align');
	const { setup, open, add } = list;
	const { done } = pageStates(list);
	sweepHandle(list, done, 'a', setup.limitA, true);
	sweepHandle(list, done, 'b', setup.limitB, true);
	sweepBoth(list, done);
	for (const checked of [false, true]) {
		for (const a of grid(setup.limitA)) for (const b of grid(setup.limitB)) add({ ...open, checked, otherOrder: checked, a, b });
	}
	[{ type: 'sign', sign: 'zero' }, CHECK, move('b', ORIGIN)].reduce((state, action) => list.go(state, action), open);
	list.go(add({ ...done, activePreset: 'perpendicular', b: ORIGIN }), presetTo('long-b'));
	openedPresets(list);
	return list.entries();
}

/** The linear congruential sequence of the frozen checks' dragged sample, and its draws. */
const SAMPLE = { seed: 20261125, multiplier: 1103515245, increment: 12345, modulus: 2147483648, size: 3000 };
function dragSample(weights) {
	let seed = SAMPLE.seed;
	const pick = (values) => {
		seed = (seed * SAMPLE.multiplier + SAMPLE.increment) % SAMPLE.modulus;
		return values[Math.floor((seed / SAMPLE.modulus) * values.length)];
	};
	const whole = wholeRange(VIEW);
	return indices(SAMPLE.size).map(() => ({ a: [pick(whole), pick(whole)], b: [pick(whole), pick(whole)], scalar: pick(weights), scalarD: pick(weights) }));
}

/** span-reach: every c and d checked, a and b swept and both moved after Check, and the frozen checks' drags. */
export function spanReachStates() {
	const list = stateList('span-reach');
	const { setup, open, go, add } = list;
	const { done, bases } = pageStates(list);
	const weights = sliderValues(setup.scaleRange);
	for (const stage of setup.stages) {
		const before = go(open, stageTo(stage));
		for (const c of weights) {
			const scaled = go(before, scalar('c', c), stage === open.stage);
			for (const d of weights) {
				const set = go(scaled, scalar('d', d), stage === open.stage && c === open.scalar);
				if (stage === open.stage) checkFrom(list, set);
			}
		}
	}
	for (const base of bases) {
		const page = base.stage === open.stage;
		sweepHandle(list, base, 'a', setup.limitA, page);
		sweepHandle(list, base, 'b', setup.limitB, page);
		for (const c of weights) go(base, scalar('c', c), page);
		for (const d of weights) go(base, scalar('d', d), page);
	}
	sweepBoth(list, done);
	// The frozen checks: every c and d on the opening pair and each preset's, then a and b anywhere.
	const pairs = [open, ...setup.presets].map(({ a, b }) => ({ a, b }));
	for (const checked of [false, true]) {
		for (const scalarC of weights) {
			for (const scalarD of weights) {
				for (const stage of setup.stages) add({ ...open, stage, checked, scalar: scalarC, scalarD });
				for (const pair of pairs) add({ ...open, ...pair, checked, scalar: scalarC, scalarD });
			}
		}
	}
	for (const a of grid(VIEW)) {
		for (const b of grid(VIEW)) {
			add({ ...open, a, b, checked: true });
			add({ ...done, a, b });
		}
	}
	const stretched = go(done, scalar('c', 1.5));
	for (const [a, b] of [[[3, 1], [1, 3]], [[4, 2], [3, 2]], [[4, 5], ORIGIN], [ORIGIN, ORIGIN]]) go(go(stretched, move('a', a)), move('b', b));
	for (const drag of dragSample(weights)) add({ ...done, feedback: null, ...drag });
	openedPresets(list);
	return list.entries();
}

/** span-shape: a and b swept and both moved after Check; the frozen checks draw every pair, before Check too. */
export function spanShapeStates() {
	const list = stateList('span-shape');
	const { setup, open, add } = list;
	const { done } = pageStates(list);
	sweepHandle(list, done, 'a', setup.limitA, true);
	sweepHandle(list, done, 'b', setup.limitB, true);
	sweepBoth(list, done);
	// The frozen checks answer "The whole plane", then go on from there.
	const missed = [{ type: 'span-guess', guess: 'plane' }, CHECK].reduce(vst.reducer, open);
	for (const a of grid(VIEW)) {
		for (const b of grid(VIEW)) {
			for (const checked of [false, true]) add({ ...open, a, b, checked });
			add({ ...missed, a, b, feedback: null });
		}
	}
	add({ ...missed, b: [6, 3] });
	const eastward = { type: 'step', id: 'a', axis: 'x', direction: 1 };
	[eastward, eastward, eastward, eastward].reduce((state, action) => list.go(state, action), missed);
	openedPresets(list);
	return list.entries();
}

const SHAPES = ['l1', 'l2', 'linf', 'all'];

/** city-walk: every pin with every guess before Check, then every pin in both stages with every shape and length. */
export function cityWalkStates() {
	const list = stateList(NORMS_SETUP);
	const { setup, open, go, add } = list;
	const { bases } = pageStates(list);
	const guesses = GUESSES[NORMS_SETUP].flat();
	const pins = grid(setup.limitA);
	for (const pin of pins) {
		const placed = go(open, move('a', pin), true);
		stepsFrom(list, placed, true);
		for (const guess of guesses) go(go(placed, guess), CHECK);
	}
	const lengths = sliderValues(setup.radiusRange);
	for (const base of bases) {
		for (const pin of pins) {
			const placed = go(base, move('a', pin), true);
			stepsFrom(list, placed, true);
			for (const measure of SHAPES) {
				const shaped = go(placed, { type: 'measure', measure });
				for (const value of lengths) go(shaped, { type: 'radius', value }, samePoint(pin, open.a));
			}
		}
	}
	for (const checked of [false, true]) {
		for (const stage of setup.stages) for (const a of pins) add({ ...open, stage, checked, otherOrder: checked, a });
	}
	openedPresets(list);
	return list.entries();
}

const ENUMERATORS = {
	'trips-add': tripsAddStates,
	'trips-scale': tripsScaleStates,
	'cart-push': cartPushStates,
	align: alignStates,
	'span-reach': spanReachStates,
	'span-shape': spanShapeStates,
	[NORMS_SETUP]: cityWalkStates,
};

export function statesOf(setupId) {
	const enumerate = ENUMERATORS[setupId];
	if (!enumerate) throw new Error(`make-vector-board-published: "${setupId}" is not a VectorBoard2D setup`);
	return enumerate();
}

// ---- The records ----

/** The planes a 320px phone, a 375px phone and a desktop draw, as in check-boards. */
const PLANE_SIZES = [270, 325, 440];

/** A call's result, or the message it throws: some hand-built states have no words by design, and that is pinned too. */
function attempt(call) {
	try {
		return call();
	} catch (error) {
		return { throws: error.message };
	}
}

/** Each board's own spoken(), or normsSpoken(), remembering what it said. */
const rememberedSpeech = new Map();
function sayOnce(say) {
	if (!rememberedSpeech.has(say)) rememberedSpeech.set(say, remembered(say));
	return rememberedSpeech.get(say);
}

/**
 * Every text of a state from the pure modules `board` holds, each with its spoken half as the island makes it: through
 * describe.ts' spoken(), or on city-walk through normsSpoken() once describe.ts exports it (decision 0029).
 */
export function stringsOf(board, state, actions = []) {
	const { vst: st, vd, nd } = board;
	const setup = st.setupOf(state);
	const norms = setup.kind === 'norms';
	const say = sayOnce(norms && vd.normsSpoken ? vd.normsSpoken : vd.spoken);
	const line = (text) => (text === null ? null : { visible: text, spoken: say(text) });
	const rows = attempt(() => vd.tableRows(state));
	return {
		boardLabel: vd.spoken(vd.boardLabel(state)),
		statusLine: line(vd.statusLine(state)),
		readoutLines: attempt(() => vd.readoutLines(state).map(line)),
		feedbackLine: attempt(() => line(vd.feedbackLine(state))),
		listsLine: line(vd.listsLine(state)),
		checkRefusal: vd.checkRefusal(state),
		refusalNotes: vd.refusalNotes(state),
		tableCaption: norms ? null : line(vd.tableHeaders(state).caption),
		tableRows: rows,
		tableNames: norms ? null : rows.map((row) => line(row.name)),
		normRows: norms ? nd.normRows(state).map(({ measure, name, how, length }) => ({ measure, name: line(name), how: line(how), length })) : null,
		tableFoldSentence: vd.tableFoldSentence(state),
		stepperHeaders: vd.stepperHeaders(state),
		stepperRows: vd.stepperRows(state).map((row) => row.id),
		handles: vd.handlesFor(state),
		planeLabels: vd.planeLabels(state),
		columnVectors: vd.columnVectors(state),
		chalkNote: vd.chalkNote(state),
		presets: vd.presetsFor(state),
		measureOptions: norms && state.checked ? nd.measureOptions(state) : null,
		sliders: st.sliderWeights(setup).map((weight) => ({ value: vd.scalarFormat(st.weightValue(state, weight)), spoken: vd.weightDescription(weight)(st.weightValue(state, weight)) })),
		announcements: Object.fromEntries([
			...st.handleIds(state).map((id) => [`handle ${id}`, vd.handleAnnouncement(state, id)]),
			...actions.map((action) => [JSON.stringify(action), attempt(() => vd.announcementFor(state, action))]),
		]),
	};
}

/** What the plane draws besides its labels. */
export function drawingOf(board, state) {
	const { vst: st, vd, nd } = board;
	const { kind } = st.setupOf(state);
	const norms = kind === 'norms';
	const shapes = norms ? nd.shapeLabels(state) : null;
	return {
		ochreElement: vd.ochreElement(state),
		combinePieces: vd.combinePieces(state),
		spanLine: vd.spanLine(state),
		sumDot: vd.sumDot(state),
		cartShadow: kind === 'cart' ? vd.cartShadow(state) : null,
		showsArc: vd.showsArc(state),
		showsRightAngle: vd.showsRightAngle(state),
		drawnMeasures: norms ? nd.drawnMeasures(state) : null,
		cornerDots: norms ? nd.cornerDots(state) : null,
		shapeLabels: shapes,
	};
}

const placedLabelsOf = (board, state) => Object.fromEntries(PLANE_SIZES.map((size) => [String(size), board.layout.placedLabels(state, size)]));

/** True when two of these labels share a spot on a plane this wide. */
function namesShareSpot(labels, size) {
	const boxes = labels.map((label) => layoutBefore.fittedBox(label, label.text, size));
	return boxes.some((box, index) => boxes.slice(index + 1).some((other) => layoutBefore.boxesOverlap(box, other)));
}

/** What proves a moved name (compareLabels): the labels without the rules, and the plane sizes where a rule applies. */
function movesOf(state) {
	const labelsBefore = placedLabelsOf({ layout: layoutBefore }, state);
	const isSpan = ['combine', 'span-choice'].includes(vst.setupOf(state).kind);
	const obstaclesIn = (layout, size) => JSON.stringify(layout.planeObstacles(state, size));
	const searchMoves = (size) => obstaclesIn(modules.layout, size) !== obstaclesIn(layoutBefore, size) || ranOutOfSteps(state, size);
	const moving = PLANE_SIZES.filter((size) => namesShareSpot(labelsBefore[size], size) || (isSpan && searchMoves(size)));
	return { labelsBefore, movingSizes: moving.map(String) };
}

/** Every record of a setup, in state order, each keyed by its whole state. Renders the island, so see loadIsland. */
export async function vectorRecord(setupId, root = REPO) {
	const board = root === REPO ? modules : await loadModules(root);
	const render = await loadIsland(root);
	return statesOf(setupId).map(({ key, state, actions, page }) => ({
		key,
		strings: { ...stringsOf(board, state, [...actions.values()]), ...(page ? { island: render(state) } : {}) },
		drawing: drawingOf(board, state),
		...(page ? { placedLabels: placedLabelsOf(board, state), ...(root === REPO ? movesOf(state) : {}) } : {}),
	}));
}

// ---- The compare ----

const PIN_AT = (state) => (state.setupId === NORMS_SETUP ? state.a : null);
/** Strings with a spoken half, and strings a screen reader alone gets. Every other string of a record never changes. */
const LINE_FIELDS = ['statusLine', 'readoutLines', 'feedbackLine', 'listsLine', 'tableCaption', 'tableNames'];
const HEARD_FIELDS = ['boardLabel', 'tableFoldSentence', 'announcements'];
/** Whether two values are alike all through, keys in the same order too. */
function alike(one, two) {
	if (one === two) return true;
	if (typeof one !== 'object' || typeof two !== 'object' || one === null || two === null || Array.isArray(one) !== Array.isArray(two)) return false;
	const [names, otherNames] = [Object.keys(one), Object.keys(two)];
	return names.length === otherNames.length && names.every((name, index) => name === otherNames[index] && alike(one[name], two[name]));
}
/** The same JSON. Values that are alike have the same JSON, and most are, so few need writing out. */
const same = (one, two) => alike(one, two) || JSON.stringify(one) === JSON.stringify(two);
const shorten = (value) => {
	const text = JSON.stringify(value) ?? 'nothing';
	return text.length > 300 ? `${text.slice(0, 300)}…` : text;
};
function assertSame(old, found, where) {
	if (!same(old, found)) throw new Error(`${where}: found ${shorten(found)}, the fixture has ${shorten(old)}`);
}

/** The leaves of a string field in both records, matched one to one: a line, a list of lines, or named announcements. */
function* leaves(old, found, where, isLeaf) {
	if (old === null || found === null || old === undefined || found === undefined || old.throws || found.throws) {
		assertSame(old ?? null, found ?? null, where);
		return;
	}
	if (isLeaf(old)) {
		yield { old, found, where };
		return;
	}
	assertSame(Object.keys(old), Object.keys(found), `${where}, its entries`);
	for (const name of Object.keys(old)) yield* leaves(old[name], found[name], `${where}[${name}]`, isLeaf);
}

/** A table row's vector, from the coordinates it prints. */
const rowVector = (row) => [row.x, row.y].map((text) => Number(text.replace('−', '-')));

function compareRows(old, found, context, where) {
	assertSame(old.length, found.length, `${where}, its rows`);
	old.forEach((row, index) => {
		const at = `${where}[${index}]`;
		const { length: oldLength, ...oldRest } = row;
		const { length: newLength, ...newRest } = found[index];
		assertSame(oldRest, newRest, at);
		compareLength({ ...context, old: oldLength, found: newLength, vector: rowVector(row), where: `${at}.length` });
	});
}

function compareNormRows(old, found, context, where) {
	assertSame(old.length, found.length, `${where}, its rows`);
	old.forEach((row, index) => {
		const at = `${where}[${index}]`;
		assertSame(row.measure, found[index].measure, `${at}.measure`);
		for (const part of ['name', 'how']) compareText({ ...context, kind: 'line', old: row[part], found: found[index][part], where: `${at}.${part}` });
		compareLength({ ...context, old: row.length, found: found[index].length, where: `${at}.length` });
	});
}

function compareString(field, old, found, context, where) {
	if (same(old, found) && context.parts.length === 0) return;
	if (LINE_FIELDS.includes(field)) {
		for (const leaf of leaves(old, found, where, (value) => typeof value.visible === 'string')) compareText({ ...context, kind: 'line', ...leaf });
	} else if (HEARD_FIELDS.includes(field)) {
		const both = (text) => ({ visible: text, spoken: text });
		for (const leaf of leaves(old, found, where, (value) => typeof value === 'string')) compareText({ ...context, kind: 'heard', ...leaf, old: both(leaf.old), found: both(leaf.found) });
	} else if (field === 'tableRows' && Array.isArray(old) && Array.isArray(found)) compareRows(old, found, context, where);
	else if (field === 'normRows' && old && found) compareNormRows(old, found, context, where);
	else if (field === 'island' && old && found) addClasses(context.counts, compareMarkup({ ...context, old, found, where }));
	else assertSame(old, found, where);
}

/**
 * Labels stand where the fixture has them. Only on a plane where a rule of decision 0037 applies may the same labels stand
 * elsewhere, and only if they stand where the fixture has them once the rules are taken out.
 */
function compareLabels(old, { placedLabels: found = null, labelsBefore, movingSizes = [] }, where) {
	if (old === null || found === null || !labelsBefore) return assertSame(old, found, where);
	assertSame(old, labelsBefore, `${where}, without the rules of decision 0037`);
	assertSame(Object.keys(old), Object.keys(found), `${where}, their sizes`);
	const named = (labels) => labels.map(({ id, text }) => [id, text]);
	for (const size of Object.keys(old)) {
		const moves = movingSizes.includes(size);
		assertSame(moves ? named(old[size]) : old[size], moves ? named(found[size]) : found[size], `${where} at ${size}px`);
	}
}

/**
 * Compares a state's record with its fixture record, and counts the changes by class (vector-board-classes.mjs). With no
 * part of decision 0029 in force the two must be equal. Throws, naming the record and the field, on any other difference.
 */
export function compareFormatterOnly(oldRecord, newRecord, parts = partsInForce()) {
	const { key } = oldRecord;
	assertSame(key, newRecord.key, 'the record key');
	const state = JSON.parse(key);
	const counts = noClasses();
	const context = { setupId: state.setupId, parts, vector: PIN_AT(state), counts };
	assertSame(Object.keys(oldRecord.strings), Object.keys(newRecord.strings), `${key} strings, their names`);
	for (const field of Object.keys(oldRecord.strings)) compareString(field, oldRecord.strings[field], newRecord.strings[field], context, `${key} strings.${field}`);
	assertSame(Object.keys(oldRecord.drawing), Object.keys(newRecord.drawing), `${key} drawing, its names`);
	for (const field of Object.keys(oldRecord.drawing)) assertSame(oldRecord.drawing[field], newRecord.drawing[field], `${key} drawing.${field}`);
	compareLabels(oldRecord.placedLabels ?? null, newRecord, `${key} placedLabels`);
	return counts;
}

// ---- The files ----

/**
 * A setup's records with each different value stored once: most states share most of their texts. `columns` names each
 * field; a record is its key and, per column, the value's place in that column's list, or null for a field it hasn't got.
 */
function pack(records) {
	const columns = [...new Set(records.flatMap((record) => columnsOf(record).map(([name]) => name)))];
	const values = columns.map(() => []);
	const places = columns.map(() => new Map());
	const rows = records.map((record) => {
		const fields = new Map(columnsOf(record));
		return [record.key, columns.map((name, column) => {
			if (!fields.has(name)) return null;
			const value = fields.get(name);
			const text = JSON.stringify(value);
			if (!places[column].has(text)) {
				places[column].set(text, values[column].length);
				values[column].push(value);
			}
			return places[column].get(text);
		})];
	});
	return { columns, values, rows };
}

const columnsOf = ({ strings, drawing, placedLabels }) => [
	...Object.entries(strings).map(([name, value]) => [`strings.${name}`, value]),
	...Object.entries(drawing).map(([name, value]) => [`drawing.${name}`, value]),
	...(placedLabels ? [['placedLabels', placedLabels]] : []),
];

/** The records a packed fixture holds. */
export function unpack({ columns, values, rows }) {
	return rows.map(([key, fields]) => {
		const record = { key, strings: {}, drawing: {} };
		fields.forEach((place, column) => {
			if (place === null) return;
			const [group, name] = columns[column].split('.');
			if (name === undefined) record[group] = values[column][place];
			else record[group][name] = values[column][place];
		});
		return record;
	});
}

export const readFixture = (setupId, set = 'published') => JSON.parse(gunzipSync(readFileSync(fixturePath(setupId, set))).toString('utf8'));

/**
 * Compares a setup's records with its fixture, record by record, after refusing anything JSON would change (−0, NaN, a
 * function, undefined). With no `parts` the two must be equal. Returns the records compared and the changes by class.
 */
export async function compareSetup(setupId, fixture, parts = []) {
	const actual = await vectorRecord(setupId);
	const expected = unpack(fixture);
	if (actual.length !== expected.length) throw new Error(`vector board ${setupId}: ${actual.length} records, the fixture has ${expected.length}`);
	const classes = noClasses();
	actual.forEach((record, index) => {
		assertRecordSerializable(record, `vector board ${setupId} record ${index} ${record.key}`);
		try {
			addClasses(classes, compareFormatterOnly(expected[index], record, parts));
		} catch (error) {
			throw new Error(`vector board ${setupId} record ${index}: ${error.message}`, { cause: error });
		}
	});
	return { records: actual.length, classes };
}

/** Throws unless a setup's counts are nonzero in every class its parts bring and zero in every other. */
export function assertClasses(setupId, classes, parts = partsInForce()) {
	const { some, none } = expectedClasses(setupId, parts);
	const wrong = [...some.filter((name) => classes[name] === 0).map((name) => `none of class (${name})`), ...none.filter((name) => classes[name] > 0).map((name) => `${classes[name]} of class (${name})`)];
	if (wrong.length > 0) throw new Error(`vector board ${setupId}: ${wrong.join(', ')}, with ${parts.length > 0 ? `parts ${parts.join(', ')}` : 'no part'} of decision 0029 in force`);
}

const classText = (classes) => Object.entries(classes).map(([name, count]) => `${name} ${count}`).join(', ');

async function writeFixture(setupId, set) {
	const records = await vectorRecord(setupId);
	records.forEach((record, index) => assertRecordSerializable(record, `${setupId} record ${index} ${record.key}`));
	const json = JSON.stringify(pack(records));
	const zipped = gzipSync(json, { level: 9 });
	writeFileSync(fixturePath(setupId, set), zipped);
	console.log(`${setupId}: ${records.length} records, ${json.length} bytes of JSON, ${zipped.length} gzipped`);
}

async function checkFixture(setupId, set) {
	const parts = set === 'published' ? partsInForce() : [];
	const { records, classes } = await compareSetup(setupId, readFixture(setupId, set), parts);
	assertClasses(setupId, classes, parts);
	console.log(`${setupId}: ${records} records match${parts.length > 0 ? ` by class: ${classText(classes)}` : ''}`);
}

async function main() {
	const args = process.argv.slice(2);
	const valuesOf = (flag) => args.flatMap((arg, index) => (arg === flag ? [args[index + 1]] : []));
	const [set = 'published'] = valuesOf('--set');
	const chosen = valuesOf('--setup');
	const setups = chosen.length > 0 ? chosen : VECTOR_SETUPS;
	setups.forEach((setupId) => fixturePath(setupId, set));
	let failed = false;
	for (const setupId of setups) {
		if (args.includes('--write')) await writeFixture(setupId, set);
		else if (args.includes('--check')) {
			try {
				await checkFixture(setupId, set);
			} catch (error) {
				failed = true;
				console.error(error.message);
			}
		} else {
			const states = statesOf(setupId);
			console.log(`${setupId}: ${states.length} states, ${states.filter(({ page }) => page).length} of them page states (pass --write to write the fixtures, --check to compare)`);
		}
	}
	if (failed) process.exit(1);
	if (args.includes('--check')) console.log(`vector board snapshots match (${set})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
