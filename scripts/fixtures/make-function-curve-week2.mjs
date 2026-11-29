// The published derivatives board, frozen: every string, slider text, announcement, mark and label position the
// week-2 FunctionCurve setups (ruler-to-tangent and corner) produce, over the states check-boards enumerates. The
// snapshot is written once, at the commit before FunctionCurve grows, and check-boards compares every later build
// against it record by record (decision 0026). Never regenerate it: a change here is a change to the published page.
//
// Run `node scripts/fixtures/make-function-curve-week2.mjs --write` to write function-curve-week2.json.gz.
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as fcSay from '../../src/components/react/functionCurve/describe.ts';
import * as fcLayout from '../../src/components/react/functionCurve/labelLayout.ts';
import * as fcMarks from '../../src/components/react/functionCurve/marks.ts';
import * as fcSetups from '../../src/components/react/functionCurve/setups.ts';
import * as fcState from '../../src/components/react/functionCurve/state.ts';

export const SNAPSHOT_PATH = fileURLToPath(new URL('./function-curve-week2.json.gz', import.meta.url));

const R2T = 'ruler-to-tangent';
const CORNER = 'corner';
const STAGES = ['slide', 'ruler', 'tangent', 'slope-curve'];
const CHOICES = ['one', 'two'];
/** The planes a 320px phone, a 375px phone and a desktop draw, as in check-boards. */
const PLANE_SIZES = [270, 325, 400];
/** The guess index that passes ruler-to-tangent (slope 2), and a wrong one, as the cover enumeration uses them. */
const ANSWER_GUESS_INDEX = 8;
const WRONG_GUESS_INDEX = 1;
const MAX_MISSES = 2;
/** The line-slope index the drawing enumeration uses while the corner lines are off, as in check-boards. */
const LINES_OFF_SLOPE_INDEX = 3;

const { reducer, initialState } = fcState;
const run = (setupId, ...actions) => actions.reduce(reducer, initialState(setupId));
/** A state after Check, with the given fields. */
const after = (setupId, patch) => ({ ...initialState(setupId), checked: true, ...patch });
const xRange = (preset) => {
	const [low, high] = fcSetups.viewOf(preset).xIndexRange;
	return Array.from({ length: high - low + 1 }, (_, index) => low + index);
};
const indices = (count) => Array.from({ length: count }, (_, index) => index);

/** The drawing enumeration of check-boards at ac40b93 ("What the plane draws"), in its order. */
function drawingStates() {
	const reachable = [];
	for (const setupId of [R2T, CORNER]) {
		const setup = fcSetups.SETUPS[setupId];
		const start = initialState(setupId);
		for (const hIndex of fcSetups.PRE_CHECK_H_INDICES) {
			for (const stage of setup.stages) {
				const state = { ...start, hIndex, stage };
				if (fcState.stageAllowed(state, stage)) reachable.push(state);
			}
		}
		for (const preset of setup.presets) {
			const lines = fcState.hasCornerLines(preset) ? [false, true] : [false];
			for (const xIndex of xRange(preset)) {
				for (const hIndex of fcState.allowedHIndices({ ...start, checked: true })) {
					for (const stage of setup.stages) {
						for (const linesOn of lines) {
							const slopes = linesOn ? fcState.lineSlopesOf(preset).map((_, index) => index) : [LINES_OFF_SLOPE_INDEX];
							for (const lineSlopeIndex of slopes) {
								const state = after(setupId, { preset, xIndex, hIndex, stage, linesOn, lineSlopeIndex: linesOn ? lineSlopeIndex : start.lineSlopeIndex });
								if (fcState.stageAllowed(state, stage)) reachable.push(state);
							}
						}
					}
				}
			}
		}
	}
	return reachable;
}

/** The pre-Check cover enumeration of check-boards at ac40b93 ("Cover tests"), in its order. */
function coveredStates() {
	const states = [];
	for (let misses = 0; misses <= MAX_MISSES; misses += 1) {
		const missActions = Array.from({ length: misses }, () => [{ type: 'guess', index: WRONG_GUESS_INDEX }, { type: 'check' }]).flat();
		for (const index of fcSetups.PRE_CHECK_H_INDICES) {
			for (let guessIndex = 0; guessIndex <= fcSetups.SETUPS[R2T].guess.maxIndex; guessIndex += 1) {
				for (const stage of ['slide', 'ruler']) {
					for (const open of [false, true]) {
						const tail = guessIndex === ANSWER_GUESS_INDEX ? [] : [{ type: 'check' }];
						states.push(run(R2T, ...missActions, { type: 'h', index }, { type: 'stage', stage }, { type: 'table', open }, { type: 'guess', index: guessIndex }, ...tail));
					}
				}
			}
		}
	}
	for (const index of fcSetups.PRE_CHECK_H_INDICES) {
		for (const choice of [null, ...CHOICES]) {
			for (const open of [false, true]) {
				const actions = [{ type: 'h', index }, { type: 'table', open }, ...(choice ? [{ type: 'choice', choice }] : []), ...(choice ? [] : [{ type: 'check' }])];
				states.push(run(CORNER, ...actions));
			}
		}
	}
	for (const state of states) {
		if (state.checked) throw new Error(`make-function-curve-week2: a covered state is checked: ${stateKey(state)}`);
	}
	return states;
}

export function week2States() {
	return { drawing: drawingStates(), covered: coveredStates() };
}

export function stateKey(state) {
	return [
		`setup=${state.setupId}`,
		`preset=${state.preset}`,
		`xIndex=${state.xIndex}`,
		`hIndex=${state.hIndex}`,
		`stage=${state.stage}`,
		`linesOn=${state.linesOn}`,
		`lineSlopeIndex=${state.lineSlopeIndex}`,
		`guessIndex=${state.guessIndex}`,
		`failedChecks=${state.failedChecks}`,
		`choice=${state.choice}`,
		`tableOpen=${state.tableOpen}`,
	].join(' ');
}

/** Every action the snapshot replays on a state; the ones that wait for Check, or for no Check, only when they apply. */
function actionsFor(state) {
	const setup = fcState.setupOf(state);
	const actions = fcState.allowedHIndices(state).map((index) => ({ type: 'h', index }));
	if (state.checked) {
		actions.push(...xRange(state.preset).map((xIndex) => ({ type: 'point', xIndex })));
		actions.push(...setup.presets.map((id) => ({ type: 'preset', id })));
	} else if (setup.guess) {
		actions.push(...indices(setup.guess.maxIndex + 1).map((index) => ({ type: 'guess', index })));
	}
	actions.push(...setup.stages.map((stage) => ({ type: 'stage', stage })));
	actions.push({ type: 'table', open: true }, { type: 'table', open: false }, { type: 'check' }, { type: 'show-answer' }, { type: 'reset' });
	actions.push({ type: 'lines', on: true }, { type: 'lines', on: false });
	actions.push(...CHOICES.map((choice) => ({ type: 'choice', choice })));
	return actions;
}

function textFields(state) {
	return {
		statusLine: fcSay.statusLine(state),
		boardLabel: fcSay.boardLabel(state),
		hNote: fcSay.hNote(state),
		readoutLines: fcSay.readoutLines(state),
		feedbackLine: fcSay.feedbackLine(state),
		noticeLine: fcSay.noticeLine(state),
		checkRefusal: fcSay.checkRefusal(state),
		chalkNote: fcSay.chalkNote(state),
		presetsFor: fcSay.presetsFor(state),
		tableHeaders: fcSay.tableHeaders(state),
		tableRows: fcSay.tableRows(state),
		tableFoldBody: fcSay.tableFoldBody(state),
		guessLabel: fcSay.guessLabel(state),
		choiceLegend: fcSay.choiceLegend(state),
		pointLabel: fcSay.pointLabel(state),
	};
}

function controlFields(state) {
	return {
		allowedStages: STAGES.filter((stage) => fcState.stageAllowed(state, stage)),
		allowedHIndices: fcState.allowedHIndices(state),
		hPosition: fcState.hPosition(state),
		activePreset: fcState.activePresetOf(state),
		hasCornerLines: fcState.hasCornerLines(state.preset),
	};
}

function sliderFields(state) {
	const hFormat = fcSay.hFormat(state);
	const hDescription = fcSay.hDescription(state);
	const pointDescription = fcSay.pointDescription(state);
	const lineSlopeFormat = fcSay.lineSlopeFormat(state);
	const lineSlopeDescription = fcSay.lineSlopeDescription(state);
	const guess = fcState.setupOf(state).guess;
	return {
		hSlider: fcState.allowedHIndices(state).map((_, position) => ({ position, format: hFormat(position), description: hDescription(position) })),
		pointSlider: state.checked ? xRange(state.preset).map((xIndex) => ({ xIndex, format: fcSay.pointFormat(xIndex), description: pointDescription(xIndex) })) : null,
		guessSlider: !state.checked && guess ? indices(guess.maxIndex + 1).map((index) => ({ index, format: fcSay.guessFormat(index), description: fcSay.guessDescription(index) })) : null,
		lineSlopeSlider: state.linesOn ? fcState.lineSlopesOf(state.preset).map((_, index) => ({ index, format: lineSlopeFormat(index), description: lineSlopeDescription(index) })) : null,
	};
}

function announcementFields(state) {
	return {
		announcements: actionsFor(state).map((action) => {
			const next = reducer(state, action);
			return { action, announcement: fcSay.announcementFor(next, action), unchanged: next === state };
		}),
	};
}

function drawingFields(state) {
	return {
		planeMarks: fcMarks.planeMarks(state),
		stripMarks: fcMarks.stripMarks(state),
		planes: PLANE_SIZES.map((size) => ({ size, numberedValues: fcLayout.numberedValues(state, size), planeLabels: fcLayout.planeLabels(state, size) })),
	};
}

export function snapshotRecord(state) {
	return { key: stateKey(state), ...textFields(state), ...controlFields(state), ...sliderFields(state), ...announcementFields(state), ...drawingFields(state) };
}

export function week2Snapshot() {
	const { drawing, covered } = week2States();
	return {
		counts: { drawing: drawing.length, covered: covered.length, coveredBySetup: { [R2T]: covered.filter((state) => state.setupId === R2T).length, [CORNER]: covered.filter((state) => state.setupId === CORNER).length } },
		drawing: drawing.map(snapshotRecord),
		covered: covered.map(snapshotRecord),
	};
}

/**
 * JSON drops functions and turns NaN, ±Infinity and −0 into other values: none may be in a record. An optional
 * property set to undefined (a mark with no label) is dropped, which reads the same as absent; anywhere else
 * (a record field, an array entry) undefined would hide a missing value.
 */
function assertSerializable(value, where, optionalProperty = false) {
	if (typeof value === 'function') throw new Error(`make-function-curve-week2: ${where} is a function, which JSON would drop`);
	if (value === undefined && !optionalProperty) throw new Error(`make-function-curve-week2: ${where} is undefined, which JSON would drop`);
	if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0))) throw new Error(`make-function-curve-week2: ${where} is ${Object.is(value, -0) ? '-0' : value}, which JSON would change`);
	if (value === null || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		value.forEach((entry, index) => assertSerializable(entry, `${where}.${index}`));
		return;
	}
	for (const [name, entry] of Object.entries(value)) assertSerializable(entry, `${where}.${name}`, true);
}

export function assertRecordSerializable(record, where) {
	for (const [name, entry] of Object.entries(record)) assertSerializable(entry, `${where}.${name}`);
}

function writeSnapshot() {
	const snapshot = week2Snapshot();
	for (const part of ['drawing', 'covered']) snapshot[part].forEach((record) => assertRecordSerializable(record, `${part} ${record.key}`));
	const json = JSON.stringify(snapshot);
	const zipped = gzipSync(json);
	writeFileSync(SNAPSHOT_PATH, zipped);
	console.log(`drawing ${snapshot.counts.drawing} covered ${snapshot.counts.covered}`);
	console.log(`wrote ${SNAPSHOT_PATH}: ${json.length} bytes of JSON, ${zipped.length} gzipped`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	if (!process.argv.includes('--write')) {
		const { drawing, covered } = week2States();
		console.log(`drawing ${drawing.length} covered ${covered.length} (pass --write to write the snapshot)`);
	} else {
		writeSnapshot();
	}
}
