// The sigmoid-logit board, frozen: what its plane draws (every mark, the axis numbers kept and the label layout at 270,
// 325 and 400 px) and its Table view data, over every state a reader can reach. Written once, at the commit before the
// forecast board changes marks.ts and planeModel.ts, which this board draws through (decision 0036). Never regenerate it:
// a change here is a change to the sigmoid board.
//
// The drawing and the table don't depend on the guess, the misses or the Table view switch, so states that differ only
// there share one record. Before Check the point and the stage are fixed too, which leaves one record per long ruler.
//
// Run `node scripts/fixtures/make-function-curve-logit.mjs --write` to write the file, or `--check` to compare.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { layoutLabels, numberedValuesFor } from '../../src/components/react/functionCurve/labelLayout.ts';
import { logitTable } from '../../src/components/react/functionCurveLogit/logitDescribe.ts';
import { logitDrawing } from '../../src/components/react/functionCurveLogit/logitMarks.ts';
import { allLogitStates } from '../../src/components/react/functionCurveLogit/logitState.ts';
import { assertRecordSerializable } from './make-function-curve-week2.mjs';

export const LOGIT_FIXTURE_PATH = fileURLToPath(new URL('./function-curve-logit.json.gz', import.meta.url));

/** The planes a 320px phone, a 375px phone and a desktop draw, as in check-boards. */
const PLANE_SIZES = [270, 325, 400];

/** The part of a state its record can show. */
export const logitRecordKey = ({ checked, pIndex, hIndex, stage, outcome }) => JSON.stringify({ checked, pIndex, hIndex, stage, outcome });

/** The first state of each record, in the order the walk reaches them. */
export function logitRecordStates() {
	const states = new Map();
	for (const state of allLogitStates()) {
		const key = logitRecordKey(state);
		if (!states.has(key)) states.set(key, state);
	}
	return states;
}

/**
 * The drawing with decision 0037's one change undone: where the ruler runs to the y-axis, the point's coordinates try the
 * point first and the axis second, and before they tried the same two places the other way around. So the fixture still
 * holds every other part, and the labels' places with it. check-boards says in which states the change applies.
 */
function drawingBefore0037(drawing) {
	const marks = drawing.marks.map((mark) => {
		if (mark.kind !== 'point' || !mark.label?.alsoAttach) return mark;
		const { alsoAttach, ...label } = mark.label;
		return { ...mark, label: { ...label, at: label.alsoAt[0], attach: alsoAttach, alsoAt: [label.at] } };
	});
	return { ...drawing, marks };
}

/** A drawing as data: the marks optionalLabel leaves optional are listed by index, since a function can't be stored. */
export function logitDrawingData(drawing) {
	const { plane, marks, optionalLabel } = drawingBefore0037(drawing);
	return { plane, marks, optional: marks.flatMap((mark, index) => (optionalLabel(mark) ? [index] : [])) };
}

/** `of(size)` at each plane size, keyed '270', '325', '400'. */
const perSize = (of) => Object.fromEntries(PLANE_SIZES.map((size) => [String(size), of(size)]));

/** Every record of the board, each keyed by the part of the state it shows. */
export function logitRecord() {
	return [...logitRecordStates()].map(([key, state]) => {
		const drawing = drawingBefore0037(logitDrawing(state));
		return {
			key,
			drawing: logitDrawingData(drawing),
			numbered: perSize((size) => numberedValuesFor(drawing, size)),
			layout: perSize((size) => layoutLabels(drawing, size)),
			table: logitTable(state),
		};
	});
}

const asStored = (value) => JSON.parse(JSON.stringify(value ?? null));

/**
 * Deep-equals the board's records with the fixture, record by record, after refusing anything the JSON round trip would
 * change (−0, NaN, Infinity, a function, undefined). Throws naming the first record that differs; returns how many match.
 */
export function compareLogitRecord(fixture) {
	const actual = logitRecord();
	if (!Array.isArray(fixture)) throw new Error('function curve sigmoid-logit: the fixture is not a list of records');
	if (actual.length !== fixture.length) throw new Error(`function curve sigmoid-logit: ${actual.length} records, the fixture has ${fixture.length}`);
	actual.forEach((record, index) => {
		const where = `function curve sigmoid-logit record ${index} ${record.key}`;
		assertRecordSerializable(record, where);
		if (isDeepStrictEqual(asStored(record), fixture[index])) return;
		const field = Object.keys({ ...record, ...fixture[index] }).find((name) => !isDeepStrictEqual(asStored(record[name]), fixture[index][name] ?? null));
		throw new Error(`${where} differs from its fixture (first field: ${field})`);
	});
	return actual.length;
}

export const readLogitFixture = () => JSON.parse(gunzipSync(readFileSync(LOGIT_FIXTURE_PATH)).toString('utf8'));

function writeFixture() {
	const records = logitRecord();
	records.forEach((record, index) => assertRecordSerializable(record, `sigmoid-logit record ${index} ${record.key}`));
	const json = JSON.stringify(records);
	const zipped = gzipSync(json);
	writeFileSync(LOGIT_FIXTURE_PATH, zipped);
	console.log(`sigmoid-logit: ${records.length} records, ${json.length} bytes of JSON, ${zipped.length} gzipped`);
}

function checkFixture() {
	try {
		console.log(`sigmoid-logit: ${compareLogitRecord(readLogitFixture())} records match`);
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	if (process.argv.includes('--write')) writeFixture();
	else if (process.argv.includes('--check')) checkFixture();
	else console.log(`sigmoid-logit: ${logitRecordStates().size} records (pass --write to write the fixture, --check to compare)`);
}
