// The four published batch-1 FunctionCurve pages, frozen: what each of their seven boards draws (every mark of every
// plane, panel and strip, the axis numbers kept and the label layout at 270, 325 and 400 px), its Table view data, and
// on the ruler family the Ruler and Tangent readouts and the misses, over every state the batch-1 checks enumerate.
// Their strings are pinned literally by those checks; these files pin the drawing and the table data the shared
// FunctionCurve files feed, so a later change to those files can't move a published board unseen (decision 0034).
// Written once, at the commit before FunctionCurve grows its logit family. Never regenerate them: a change here is a
// change to a published page.
//
// Run `node scripts/fixtures/make-function-curve-batch1.mjs --write` to write the seven files, or `--check` to compare.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import * as fcSetups from '../../src/components/react/functionCurve/setups.ts';
import * as fcState from '../../src/components/react/functionCurve/state.ts';
import * as fcSay from '../../src/components/react/functionCurve/describe.ts';
import * as fcMarks from '../../src/components/react/functionCurve/marks.ts';
import * as fcLayout from '../../src/components/react/functionCurve/labelLayout.ts';
import * as fcModel from '../../src/components/react/functionCurve/model.ts';
import { isFloatCurve } from '../../src/components/react/functionCurve/functions.ts';
import * as chainSetups from '../../src/components/react/functionCurve/chainSetups.ts';
import * as chainState from '../../src/components/react/functionCurve/chainState.ts';
import * as chainSay from '../../src/components/react/functionCurve/chainDescribe.ts';
import * as chainMarks from '../../src/components/react/functionCurve/chainMarks.ts';
import * as areaSetups from '../../src/components/react/functionCurve/areaSetups.ts';
import * as areaState from '../../src/components/react/functionCurve/areaState.ts';
import * as areaSay from '../../src/components/react/functionCurve/areaDescribe.ts';
import * as areaMarks from '../../src/components/react/functionCurve/areaMarks.ts';
import * as layersSetups from '../../src/components/react/functionCurve/layersSetups.ts';
import * as layersState from '../../src/components/react/functionCurve/layersState.ts';
import * as layersSay from '../../src/components/react/functionCurve/layersDescribe.ts';
import * as layersMarks from '../../src/components/react/functionCurve/layersMarks.ts';
import * as jarSetups from '../../src/components/react/functionCurveJar/jarSetups.ts';
import * as jarState from '../../src/components/react/functionCurveJar/jarState.ts';
import * as jarSay from '../../src/components/react/functionCurveJar/jarDescribe.ts';
import * as jarMarks from '../../src/components/react/functionCurveJar/jarMarks.ts';
import { assertRecordSerializable } from './make-function-curve-week2.mjs';

/** The seven batch-1 setups, in page order: logarithms, chain rule, integrals, activation functions. */
export const BATCH1_SETUPS = ['doubling-jar', 'exp-slope', 'chain-of-rulers', 'strips-to-area', 'area-so-far', 'stack-layers', 'activation-slopes'];

export const fixturePath = (setupId) => {
	if (!BATCH1_SETUPS.includes(setupId)) throw new Error(`make-function-curve-batch1: "${setupId}" is not a batch-1 setup`);
	return fileURLToPath(new URL(`./function-curve-batch1-${setupId}.json.gz`, import.meta.url));
};

/** The planes a 320px phone, a 375px phone and a desktop draw, as in check-boards. */
const PLANE_SIZES = [270, 325, 400];
/** Every sweep before Check runs 0, 1 and 2 misses first. */
const MISS_COUNTS = [0, 1, 2];
const TABLE_STATES = [false, true];
const CHECK = { type: 'check' };

const indices = (count) => Array.from({ length: count }, (_, index) => index);
const indexRange = ([low, high]) => Array.from({ length: high - low + 1 }, (_, index) => low + index);
/** The reducer's path from `start`. */
const runFrom = (reducer, start) => (...actions) => actions.reduce(reducer, start);
/** `misses` wrong guesses each followed by Check: the guess indices in turn, as each sweep sends them. */
const missActions = (misses, guessIndices) => indices(misses).flatMap((miss) => [{ type: 'guess', index: guessIndices[miss] }, CHECK]);

/**
 * The states in order of first appearance, each once: paths in the sweeps that land on the same state (a refused
 * Check then a choice, or a choice alone) give one record. The key is the whole state, so no field can be missed.
 */
function distinctStates(states) {
	const seen = new Map();
	for (const state of states) {
		const key = JSON.stringify(state);
		if (!seen.has(key)) seen.set(key, state);
	}
	return [...seen.values()];
}

/** Each state before Check, then where one more Check leads from it (a miss showing, or the board after a pass). */
const withCheck = (reducer, states) => states.flatMap((state) => [state, reducer(state, CHECK)]);

// ---- The enumerators: each setup's states as its batch-1 block in check-boards reaches them ----

/** The ruler family (exp-slope, activation-slopes): the template sweep's grid and the spoiler sweep before Check. */
function rulerStates(setupId) {
	const setup = fcSetups.SETUPS[setupId];
	const start = fcState.initialState(setupId);
	const run = runFrom(fcState.reducer, start);
	const after = (patch) => ({ ...start, checked: true, ...patch });
	// Both spoiler sweeps miss with guess index 1, a wrong slope on either setup.
	const MISS_GUESS = [1, 1];
	const states = fcSetups.PRE_CHECK_H_INDICES.map((hIndex) => ({ ...start, hIndex }));
	for (const preset of setup.presets) {
		for (const xIndex of indexRange(fcSetups.rulerPresetOf(preset).view.xIndexRange)) {
			for (const hIndex of fcState.allowedHIndices(after({ preset, xIndex }))) {
				for (const stage of setup.stages) states.push(after({ preset, xIndex, hIndex, stage }));
			}
		}
	}
	const covered = [];
	for (const misses of MISS_COUNTS) {
		for (const hIndex of fcSetups.PRE_CHECK_H_INDICES) {
			for (const guessIndex of indices(setup.guess.maxIndex + 1)) {
				for (const open of TABLE_STATES) covered.push(run(...missActions(misses, MISS_GUESS), { type: 'h', index: hIndex }, { type: 'table', open }, { type: 'guess', index: guessIndex }));
			}
		}
	}
	return distinctStates([...states, ...withCheck(fcState.reducer, covered)]);
}

export const expSlopeStates = () => rulerStates('exp-slope');
export const activationSlopesStates = () => rulerStates('activation-slopes');

/** chain-of-rulers: every view, point, ruler and Tangent switch after Check; the openings and the spoiler sweep before it. */
export function chainOfRulersStates() {
	const { CHAIN_LADDER, CHAIN_PRE_CHECK, CHAIN_GUESS, CHAIN_PRESETS } = chainSetups;
	const LINKS = ['inner', 'outer', 'whole'];
	// The spoiler sweep's two misses guess 4 and 6 (indices 8 and 12).
	const MISS_GUESS = [8, 12];
	const start = chainState.initialChainState();
	const run = runFrom(chainState.chainReducer, start);
	const after = (patch) => ({ ...start, checked: true, ...patch });
	const states = [];
	for (const preset of Object.keys(CHAIN_PRESETS)) {
		for (const xIndex of indexRange(CHAIN_PRESETS[preset].xIndexRange)) {
			for (const hIndex of indices(CHAIN_LADDER.length)) {
				for (const link of LINKS) for (const tangentOn of [false, true]) states.push(after({ preset, xIndex, hIndex, link, tangentOn }));
			}
		}
	}
	for (const hIndex of CHAIN_PRE_CHECK) for (const link of LINKS) states.push({ ...start, hIndex, link });
	const covered = [];
	for (const misses of MISS_COUNTS) {
		for (const hIndex of CHAIN_PRE_CHECK) {
			for (const link of LINKS) {
				for (const guessIndex of indices(CHAIN_GUESS.maxIndex + 1)) {
					for (const open of TABLE_STATES) covered.push(run(...missActions(misses, MISS_GUESS), { type: 'h', index: hIndex }, { type: 'link', link }, { type: 'table', open }, { type: 'guess', index: guessIndex }));
				}
			}
		}
	}
	return distinctStates([...states, ...withCheck(chainState.chainReducer, covered)]);
}

/** strips-to-area: presets × strip counts × rules × stages after Check; the openings and the spoiler sweep before it. */
export function stripsToAreaStates() {
	const { STRIP_COUNTS, STRIP_RULES, PRE_CHECK_STRIPS, STRIPS_GUESS, AREA_PRESETS } = areaSetups;
	const PRE_CHECK_RULES = ['left', 'right'];
	// The spoiler sweep's two misses guess 4/16 and 6/16.
	const MISS_GUESS = [4, 6];
	const start = areaState.initialAreaState('strips-to-area');
	const run = runFrom(areaState.areaReducer, start);
	const after = (patch) => ({ ...start, checked: true, ...patch });
	const preCheckStripIndices = PRE_CHECK_STRIPS.map((n) => STRIP_COUNTS.indexOf(n));
	const states = [];
	for (const preset of Object.keys(AREA_PRESETS)) {
		for (const stripIndex of indices(STRIP_COUNTS.length)) {
			for (const rule of STRIP_RULES) for (const stage of ['strips', 'area']) states.push(after({ preset, stripIndex, rule, stage }));
		}
	}
	for (const stripIndex of preCheckStripIndices) for (const rule of PRE_CHECK_RULES) states.push({ ...start, stripIndex, rule });
	const covered = [];
	for (const misses of MISS_COUNTS) {
		for (const stripIndex of preCheckStripIndices) {
			for (const rule of PRE_CHECK_RULES) {
				for (const guessIndex of indices(STRIPS_GUESS.maxIndex + 1)) {
					for (const open of TABLE_STATES) covered.push(run(...missActions(misses, MISS_GUESS), { type: 'strips', index: stripIndex }, { type: 'rule', rule }, { type: 'table', open }, { type: 'guess', index: guessIndex }));
				}
			}
		}
	}
	return distinctStates([...states, ...withCheck(areaState.areaReducer, covered)]);
}

/** A one-shot choice board's sweep before Check: each stop × no choice or one × table × with or without a refused Check first. */
function oneShotBefore(run, stops, stopAction, choices) {
	const states = [];
	for (const stop of stops) {
		for (const choice of [null, ...choices]) {
			for (const tableOpen of TABLE_STATES) {
				for (const refusedFirst of [false, true]) {
					states.push(run(...(refusedFirst ? [CHECK] : []), stopAction(stop), ...(choice ? [{ type: 'choice', choice }] : []), { type: 'table', open: tableOpen }));
				}
			}
		}
	}
	return states;
}

/** area-so-far: To stops × stages × choices × table after Check; the 48 paths before it. */
export function areaSoFarStates() {
	const { TO_STOPS, PRE_CHECK_TO, FASTEST_CHOICES } = areaSetups;
	const start = areaState.initialAreaState('area-so-far');
	const run = runFrom(areaState.areaReducer, start);
	const after = (patch) => ({ ...start, checked: true, choice: 'top', ...patch });
	const before = oneShotBefore(run, PRE_CHECK_TO, (index) => ({ type: 'to', index }), FASTEST_CHOICES);
	const states = [];
	for (const toIndex of indices(TO_STOPS.length)) {
		for (const stage of ['area', 'area-so-far']) {
			for (const choice of FASTEST_CHOICES) for (const tableOpen of TABLE_STATES) states.push(after({ toIndex, stage, choice, tableOpen }));
		}
	}
	return distinctStates([...withCheck(areaState.areaReducer, before), ...states]);
}

/** stack-layers: v × activation × preset × units × table × choice after Check; the 144 paths before it. */
export function stackLayersStates() {
	const { V_STOPS, TARGET_PRESETS, PIVOT_OPTIONS } = layersSetups;
	const ANSWER = '1,1';
	const start = layersState.initialLayersState('stack-layers');
	const run = runFrom(layersState.layersReducer, start);
	const after = (patch) => ({ ...start, checked: true, choice: ANSWER, ...patch });
	const choices = PIVOT_OPTIONS.map((option) => option.value);
	const before = oneShotBefore(run, indices(V_STOPS.length), (index) => ({ type: 'v', index }), choices);
	const states = [];
	for (const vIndex of indices(V_STOPS.length)) {
		for (const activation of ['none', 'relu']) {
			for (const preset of Object.keys(TARGET_PRESETS)) {
				for (const unitsOn of [false, true]) {
					for (const tableOpen of TABLE_STATES) {
						for (const choice of choices) states.push(after({ vIndex, activation, preset, unitsOn, tableOpen, choice, failedChecks: choice === ANSWER ? 0 : 1 }));
					}
				}
			}
		}
	}
	return distinctStates([...withCheck(layersState.layersReducer, before), ...states]);
}

/** doubling-jar: the spoiler sweep before Check and its misses, then every state found by walking every action from the pass. */
export function doublingJarStates() {
	const { JAR_PRESETS, TARGETS, JAR_GUESS, PRE_CHECK_NIGHT_INDICES } = jarSetups;
	// The sweep's misses guess nights 7 then 8 (guess indices 0 and 1), both wrong.
	const MISS_GUESS = [0, 1];
	const PASS = [{ type: 'guess', index: JAR_GUESS.answerIndex }, CHECK];
	const start = jarState.initialJarState('doubling-jar');
	const run = runFrom(jarState.jarReducer, start);
	const before = [];
	for (const nightIndex of PRE_CHECK_NIGHT_INDICES) {
		for (const guessIndex of indices(JAR_GUESS.nights.length)) {
			for (const tableOpen of TABLE_STATES) {
				for (const misses of MISS_COUNTS) before.push(run(...missActions(misses, MISS_GUESS), { type: 'night', index: nightIndex }, { type: 'guess', index: guessIndex }, { type: 'table', open: tableOpen }));
			}
		}
	}
	const actionsAfter = (state) => [
		...jarState.allowedNights({ ...state, preset: 'doubling' }).map((index) => ({ type: 'night', index })),
		...TARGETS.map((_, index) => ({ type: 'target', index })),
		...['jar', 'backward', 'log-scale'].map((stage) => ({ type: 'stage', stage })),
		...Object.keys(JAR_PRESETS).map((id) => ({ type: 'preset', id })),
		{ type: 'table', open: true },
		{ type: 'table', open: false },
		CHECK,
		{ type: 'show-answer' },
		{ type: 'guess', index: 0 },
	];
	// The same walk as check-boards: a stack from the pass and from Show answer after two refused Checks.
	const afterStates = [];
	const seen = new Set();
	const stack = [run(...PASS), run(CHECK, CHECK, { type: 'show-answer' })];
	while (stack.length > 0) {
		const state = stack.pop();
		const key = JSON.stringify(state);
		if (seen.has(key)) continue;
		seen.add(key);
		afterStates.push(state);
		for (const action of actionsAfter(state)) stack.push(jarState.jarReducer(state, action));
	}
	return distinctStates([...withCheck(jarState.jarReducer, before), ...afterStates]);
}

const ENUMERATORS = {
	'doubling-jar': doublingJarStates,
	'exp-slope': expSlopeStates,
	'chain-of-rulers': chainOfRulersStates,
	'strips-to-area': stripsToAreaStates,
	'area-so-far': areaSoFarStates,
	'stack-layers': stackLayersStates,
	'activation-slopes': activationSlopesStates,
};

// ---- The records ----

/**
 * A drawing as data: its plane, its marks, and the marks optionalLabel leaves optional, as their indices in `marks`
 * (a function can't be serialized; the indices say the same thing for the marks recorded beside them).
 */
const drawingRecord = (drawing) => ({
	plane: drawing.plane,
	marks: drawing.marks,
	optional: drawing.marks.flatMap((mark, index) => (drawing.optionalLabel(mark) ? [index] : [])),
});

/** `of(size)` at each plane size, keyed '270', '325', '400'. */
const perSize = (of) => Object.fromEntries(PLANE_SIZES.map((size) => [String(size), of(size)]));

/** A family plane drawn by DrawnPlane: the numbers it keeps and the labels layoutLabels places, at each size. */
function drawnPlaneFields(drawing) {
	return {
		drawing: drawingRecord(drawing),
		numbered: perSize((size) => fcLayout.numberedValuesFor(drawing, size)),
		layout: perSize((size) => fcLayout.layoutLabels(drawing, size)),
	};
}

/**
 * The ruler family as FunctionCurve.tsx draws it: a float preset through DrawnPlane and DrawnStrip; ReLU on the
 * week-2 path (CurvePlane's legStruckNumbers and planeLabels, SlopeStrip's stripMarks). The strip shows only in Slope
 * curve after Check. Then the table, lines B and C, and the miss at every ruler the table lists.
 */
function rulerRecord(state) {
	const f = fcState.curveFor(state);
	const float = isFloatCurve(f);
	const drawing = fcMarks.rulerDrawing(state);
	const plane = float
		? drawnPlaneFields(drawing)
		: { drawing: drawingRecord(drawing), numbered: perSize((size) => fcLayout.legStruckNumbers(state, size)), layout: perSize((size) => fcLayout.planeLabels(state, size)) };
	const stripShown = state.stage === 'slope-curve' && !fcState.covered(state);
	const strip = !stripShown ? null : float ? drawingRecord(fcMarks.floatStripDrawing(state)) : { marks: fcMarks.stripMarks(state) };
	const a = fcState.pointOf(state);
	return {
		...plane,
		strip,
		table: fcSay.rulerTable(state),
		lineB: fcSay.rulerLine(state),
		lineC: fcSay.tangentLine(state),
		misses: fcState.allowedHIndices(state).map((hIndex) => ({ hIndex, miss: fcModel.curveMiss(f, a, fcSetups.H_LADDER[hIndex]) })),
	};
}

function areaRecord(state) {
	const panel = areaMarks.panelDrawing(state);
	return { ...drawnPlaneFields(areaMarks.areaDrawing(state)), panel: panel === null ? null : drawingRecord(panel), table: areaSay.areaTable(state) };
}

const RECORDS = {
	'doubling-jar': (state) => ({ ...drawnPlaneFields(jarMarks.jarDrawing(state)), table: jarSay.jarTable(state) }),
	'exp-slope': rulerRecord,
	'chain-of-rulers': (state) => ({ ...drawnPlaneFields(chainMarks.chainDrawing(state)), table: chainSay.chainTable(state) }),
	'strips-to-area': areaRecord,
	'area-so-far': areaRecord,
	'stack-layers': (state) => ({ ...drawnPlaneFields(layersMarks.layersDrawing(state)), table: layersSay.layersTable(state) }),
	'activation-slopes': rulerRecord,
};

/** Every record of a setup, in state order, each keyed by its whole state. */
export function batch1Record(setupId) {
	const enumerate = ENUMERATORS[setupId];
	if (!enumerate) throw new Error(`make-function-curve-batch1: "${setupId}" is not a batch-1 setup`);
	return enumerate().map((state) => ({ key: JSON.stringify(state), ...RECORDS[setupId](state) }));
}

/**
 * Deep-equals a setup's records with its fixture, record by record, after refusing anything the JSON round trip would
 * change (−0, NaN, Infinity, a function, undefined). Throws naming the setup and the first record that differs.
 */
export function compareSetup(setupId, fixture) {
	const actual = batch1Record(setupId);
	if (!Array.isArray(fixture)) throw new Error(`function curve batch-1 ${setupId}: the fixture is not a list of records`);
	if (actual.length !== fixture.length) throw new Error(`function curve batch-1 ${setupId}: ${actual.length} records, the fixture has ${fixture.length}`);
	actual.forEach((record, index) => {
		const where = `function curve batch-1 ${setupId} record ${index} ${record.key}`;
		assertRecordSerializable(record, where);
		if (!isDeepStrictEqual(JSON.parse(JSON.stringify(record)), fixture[index])) {
			const field = Object.keys({ ...record, ...fixture[index] }).find((name) => !isDeepStrictEqual(JSON.parse(JSON.stringify(record[name] ?? null)), fixture[index][name] ?? null));
			throw new Error(`${where} differs from its fixture (first field: ${field})`);
		}
	});
	return actual.length;
}

const readFixture = (setupId) => JSON.parse(gunzipSync(readFileSync(fixturePath(setupId))).toString('utf8'));

function writeFixtures() {
	for (const setupId of BATCH1_SETUPS) {
		const records = batch1Record(setupId);
		records.forEach((record, index) => assertRecordSerializable(record, `${setupId} record ${index} ${record.key}`));
		const json = JSON.stringify(records);
		const zipped = gzipSync(json);
		writeFileSync(fixturePath(setupId), zipped);
		console.log(`${setupId}: ${records.length} records, ${json.length} bytes of JSON, ${zipped.length} gzipped`);
	}
}

function checkFixtures() {
	let failed = false;
	for (const setupId of BATCH1_SETUPS) {
		try {
			console.log(`${setupId}: ${compareSetup(setupId, readFixture(setupId))} records match`);
		} catch (error) {
			failed = true;
			console.error(error.message);
		}
	}
	if (failed) process.exit(1);
	console.log('function curve batch-1 snapshots match');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	if (process.argv.includes('--write')) writeFixtures();
	else if (process.argv.includes('--check')) checkFixtures();
	else for (const setupId of BATCH1_SETUPS) console.log(`${setupId}: ${ENUMERATORS[setupId]().length} states (pass --write to write the fixtures, --check to compare)`);
}
