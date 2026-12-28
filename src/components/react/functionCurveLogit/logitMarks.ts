// What the sigmoid-logit board's plane draws, as plain data: the stage's curve, the ruler or the tangent or both, the
// point, and the axis numbers this family writes itself. Exactly one mark is ochre: the ruler on the Ruler stage, the
// tangent on every other. DrawnPlane draws the drawing, and layoutLabels places its labels.
// Design and reasoning: decision 0034.
import { absoluteFraction, toNumber, type Fraction } from '../boardMath.ts';
import { FLOAT_CATALOG, type AnyFloatCurveId } from '../functionCurve/floatCurves.ts';
import { LABELED_RUN, WEIGHTS, markLabel, optionalLabel, rulerShapeMarks, tangentShape, type Mark, type MarkLabel, type Vec } from '../functionCurve/marks.ts';
import { asFloat, axisNumber, viewNumbers, type Attach } from '../functionCurve/model.ts';
import { numberLine, positionLine, type BoardNumber } from '../functionCurve/numbers.ts';
import { axisNameMarks, type PlaneDrawing } from '../functionCurve/planeModel.ts';
import { PROBABILITY_LADDER, logitNumbers, sigmoidRuler, zOf } from './logitModel.ts';
import { LOGIT_SETUP, type LogitStage } from './logitSetups.ts';
import { logitCovered, type LogitState } from './logitState.ts';

const INK_SOLID = { color: 'ink', lineStyle: 'solid' } as const;

/** An axis number the family draws, on its own side of the axis or not at all. */
interface OwnNumber {
	value: number;
	at: Vec;
	attach: Attach;
}

/**
 * The height the sigmoid never reaches. The name "p" takes the place of Mafs' top number, so the family writes the 1,
 * left of the y-axis, where the tangent at p = 0.99 leaves it room.
 */
const SIGMOID_NUMBERS: readonly OwnNumber[] = [{ value: 1, at: [0, 1], attach: 'w' }];
/**
 * The logit plane's numbers, each on the side of its axis the curve leaves free. 0.5 has none: the curve crosses the
 * p-axis there, through the number's spot.
 */
const LOGIT_NUMBERS: readonly OwnNumber[] = [
	...[-4, -2, 2].map((value): OwnNumber => ({ value, at: [0, value], attach: 'w' })),
	{ value: 0.25, at: [0.25, 0], attach: 'n' },
	...[0.75, 1].map((value): OwnNumber => ({ value, at: [value, 0], attach: 's' })),
];
const NUMBERS: Readonly<Record<LogitStage, readonly OwnNumber[]>> = { ruler: SIGMOID_NUMBERS, tangent: SIGMOID_NUMBERS, logit: LOGIT_NUMBERS, loss: [] };

const numberMark = ({ value, at, attach }: OwnNumber): Mark => ({
	kind: 'axis-number',
	at,
	color: 'axis',
	lineStyle: 'solid',
	weight: WEIGHTS.dot,
	label: { text: axisNumber(value), at, attach, color: 'axis', alsoAt: [], ownSideOnly: true },
});

/** Which side of the horizontal axis its name takes: below on the sigmoid plane, where a nearly flat tangent runs just above. */
const NAME_SIDE: Readonly<Record<LogitStage, 'n' | 's'>> = { ruler: 's', tangent: 's', logit: 'n', loss: 'n' };

const curveOf = ({ stage, outcome }: LogitState): AnyFloatCurveId => {
	if (stage === 'logit') return 'logit';
	if (stage === 'loss') return outcome === 1 ? 'bce-positive' : 'bce-negative';
	return 'sigmoid';
};

/**
 * The stage's curve across its plane. The logit has no value at p = 0 or 1, and Mafs samples a domain's ends, so it is
 * drawn between the two p where it is one unit past the plane's bottom and top: it leaves both edges as a steep line.
 */
function curveMark(state: LogitState): Mark {
	const { x, y } = viewNumbers(LOGIT_SETUP.planes[state.stage].view);
	const sigmoid = FLOAT_CATALOG.sigmoid.value;
	const domain: Vec = state.stage === 'logit' ? [sigmoid(y[0] - 1), sigmoid(y[1] + 1)] : x;
	return { kind: 'float-curve', curve: curveOf(state), of: 'value', domain, ...INK_SOLID, weight: WEIGHTS.curve };
}

/** The ruler from the point, its legs named when the run is long enough to hold the words. */
function rulerMarks(p: Fraction, h: Fraction, ochre: boolean): Mark[] {
	const { end, rise, run } = sigmoidRuler(p, h);
	const height = toNumber(p);
	const labeled = toNumber(absoluteFraction(run)) >= LABELED_RUN;
	const marks = rulerShapeMarks({
		start: [asFloat(zOf(p)), height],
		end: [asFloat(end), height + asFloat(rise)],
		riseSign: Math.sign(asFloat(rise)),
		runPositive: run.numerator > 0,
		words: labeled ? { run: `run ${positionLine(run).visible}`, rise: `rise ${numberLine(rise).visible}` } : null,
		ochre,
	});
	// Near the plane's right edge the rise's words don't fit beside its leg, so they may also sit past the ruler's end.
	return marks.map((mark) => (mark.kind === 'rise-leg' && mark.label ? { ...mark, label: { ...mark.label, alsoAt: [...mark.label.alsoAt, mark.to] } } : mark));
}

/** How far across from the point the word "tangent" sits on the logit plane, which is only 1.3 wide. */
const LOGIT_WORD_STEP = 0.1;

/** The ochre tangent at the point. */
function tangentMark(state: LogitState, at: Vec): Mark {
	const { view } = LOGIT_SETUP.planes[state.stage];
	const { tangentSlope, logitSlope, lossSlope } = logitNumbers(state);
	if (state.stage === 'loss') return tangentShape(at, asFloat(lossSlope), view);
	if (state.stage !== 'logit') return tangentShape(at, asFloat(tangentSlope), view);
	// Where the line is steep the word sits one unit up or down it instead, always toward the middle of the plane, so
	// its anchor never leaves the view.
	const slope = asFloat(logitSlope);
	return tangentShape(at, slope, view, Math.min(LOGIT_WORD_STEP, 1 / slope), at[1] > 0 ? -1 : 1);
}

/** The point's coordinates as the stage plots them, across then up. */
function pointNumbers(state: LogitState): readonly [BoardNumber, BoardNumber] {
	const { z, height, logit, loss } = logitNumbers(state);
	switch (state.stage) {
		case 'ruler':
		case 'tangent':
			return [z, height];
		case 'logit':
			return [height, logit];
		case 'loss':
			return [z, loss];
	}
}

/** Where the point sits on its stage's plane; a drag reads it for the probability it snaps to. */
export function pointAt(state: LogitState): Vec {
	const [across, up] = pointNumbers(state);
	return [asFloat(across), asFloat(up)];
}

/** On the sigmoid plane, a point this close to the y-axis carries its coordinates just past the axis. */
const NEAR_AXIS = 1.5;
/** How far above the point its loss is written, so the word "tangent" keeps room along the line. */
const LOSS_LABEL_LIFT = 0.2;

/**
 * True when the ruler runs from the point toward the y-axis with legs long enough to see. Coordinates past the axis would
 * then stand at the legs' empty corner and seem to belong to it (decision 0037).
 */
function runsToAxis({ hIndex }: LogitState, at: Vec): boolean {
	const run = toNumber(LOGIT_SETUP.hLadder[hIndex]);
	return Math.abs(run) >= LABELED_RUN && Math.sign(run) !== Math.sign(at[0]);
}

/**
 * What the plane writes beside the point. On the sigmoid plane the coordinates are too wide to fit between the y-axis
 * and a point near it, and no label crosses the axis. So there they sit just past it, level with the point, up to about
 * 64px away on a 400px plane, which leaves the point's own side to the ruler's words; beside the point is the second
 * choice. A ruler that runs to the axis turns the two around, where the plane has room. The loss plane has no room for both numbers on a phone, so it writes the loss alone, above the point; the
 * readout gives z.
 */
function pointLabel(state: LogitState, at: Vec): MarkLabel {
	const [across, up] = pointNumbers(state).map((value) => numberLine(value).visible);
	if (state.stage === 'loss') return markLabel(up, [at[0], at[1] + LOSS_LABEL_LIFT], 'n', [at]);
	const text = `(${across}, ${up})`;
	const nearAxis = state.stage !== 'logit' && at[0] !== 0 && Math.abs(at[0]) <= NEAR_AXIS;
	if (!nearAxis) return markLabel(text, at, 'w');
	const pastAxis: Vec = [0, at[1]];
	const [outward, inward]: readonly Attach[] = at[0] > 0 ? ['e', 'w'] : ['w', 'e'];
	if (runsToAxis(state, at)) return { ...markLabel(text, at, outward, [pastAxis]), alsoAttach: inward };
	return markLabel(text, pastAxis, inward, [at]);
}

/** Everything the plane draws in this state, bottom to top, the point last. */
export function logitDrawing(state: LogitState): PlaneDrawing {
	const { stage } = state;
	const plane = LOGIT_SETUP.planes[stage];
	const at = pointAt(state);
	const marks: Mark[] = [...axisNameMarks(plane, NAME_SIDE[stage]), ...NUMBERS[stage].map(numberMark), curveMark(state)];
	if (stage === 'ruler' || stage === 'tangent') marks.push(...rulerMarks(PROBABILITY_LADDER[state.pIndex], LOGIT_SETUP.hLadder[state.hIndex], stage === 'ruler'));
	if (stage !== 'ruler') marks.push(tangentMark(state, at));
	marks.push({
		kind: 'point',
		at,
		// The drag is a pointer shortcut for Probability p, which waits for Check.
		movable: !logitCovered(state),
		...INK_SOLID,
		weight: WEIGHTS.dot,
		label: pointLabel(state, at),
	});
	// The sigmoid plane's 1 is required; a crowded logit plane may lose a number.
	return { plane, marks, optionalLabel: (mark) => optionalLabel(mark) || (stage === 'logit' && mark.kind === 'axis-number') };
}

/** Two distances this close are a tie, so float rounding never decides which point a drag snaps to. */
const TIE = 1e-9;

/** The probability a drag snaps to: the nearest across the plane, by p on Logit and by z elsewhere; the lower on a tie. */
export function nearestPIndex(stage: LogitStage, coordinate: number): number {
	if (!Number.isFinite(coordinate)) throw new Error(`logitMarks.nearestPIndex: ${coordinate} is not a place on the ${stage} plane`);
	const distances = PROBABILITY_LADDER.map((p) => Math.abs((stage === 'logit' ? toNumber(p) : asFloat(zOf(p))) - coordinate));
	const nearest = Math.min(...distances);
	return distances.findIndex((distance) => distance <= nearest + TIE);
}
