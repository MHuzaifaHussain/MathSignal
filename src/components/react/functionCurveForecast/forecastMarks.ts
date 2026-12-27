// What the honest-forecast board's plane draws, as plain data, and where a drag of its dot goes. Before Check there are
// only the axes and the dot, because the curve would show its lowest end. Exactly one mark is ochre: the dot, or while the
// Tangent is on the tangent, which on the absolute rule is the curve itself. Design and reasoning: decision 0036.
import { toNumber, type Fraction } from '../boardMath.ts';
import { WEIGHTS, markLabel, tangentShape, type Mark, type Vec } from '../functionCurve/marks.ts';
import { asFloat, axisNumber, viewNumbers } from '../functionCurve/model.ts';
import { numberLine, positionLine, type BoardNumber } from '../functionCurve/numbers.ts';
import type { PlaneDrawing, PlaneView } from '../functionCurve/planeModel.ts';
import { LOG_AVERAGES, averageCoefficients, averageOf, logAverageEnds, logAverageId, slopeOf, type Rule } from './forecastModel.ts';
import { FORECAST_SETUP, forecastAt } from './forecastSetups.ts';
import { allowedForecasts, chanceOf, forecastCovered, forecastOf, type ForecastState } from './forecastState.ts';

const INK_SOLID = { color: 'ink', lineStyle: 'solid' } as const;
const TANGENT_WORD = 'tangent';

/** A log average comes from Math.log, whose last digits may differ between engines, so a drawn height is rounded. */
const HEIGHT_SCALE = 10 ** 12;
const heightOf = (average: BoardNumber): number => (average.kind === 'exact' ? asFloat(average) : Math.round(average.value * HEIGHT_SCALE) / HEIGHT_SCALE);

/** Where the dot sits: the forecast across, its average charge up. */
export function pointAt(state: ForecastState): Vec {
	const q = forecastOf(state);
	return [toNumber(q), heightOf(averageOf(state.rule, q, chanceOf(state)))];
}

// ---- The axes ----

/** The averages written beside the y-axis. The curve falls past them on the right, so each stays on the left. */
const Y_NUMBERS: Readonly<Record<Rule, readonly number[]>> = { absolute: [0.5, 1], squared: [0.5, 1], log: [1, 2, 3] };
/** How far right of the y-axis its name starts: the log curve comes down steeply just beside that axis. */
const NAME_SHIFT: Readonly<Record<Rule, number>> = { absolute: 0, squared: 0, log: 0.05 };
/**
 * The name "q" sits under its axis, or where a tangent or, in large text, the number 1 takes that spot, above it at one
 * of these parts of the plane's top.
 */
const RAISED_NAMES = [1 / 8, 1 / 4] as const;

function axisMarks(rule: Rule, { view, axisNames }: PlaneView): Mark[] {
	if (axisNames === null) throw new Error(`forecastMarks: the ${rule} plane has no axis names`);
	const { x, y } = viewNumbers(view);
	const [right, top] = [x[1], y[1]];
	const across: Vec = [right, 0];
	const up: Vec = [0, top];
	return [
		{ kind: 'axis-name', at: across, ...INK_SOLID, weight: WEIGHTS.dot, label: markLabel(axisNames.x, across, 's', RAISED_NAMES.map((part): Vec => [right, top * part])) },
		{ kind: 'axis-name', at: up, ...INK_SOLID, weight: WEIGHTS.dot, label: markLabel(axisNames.y, [NAME_SHIFT[rule], top], 'e') },
		...Y_NUMBERS[rule].map((value): Mark => {
			const at: Vec = [0, value];
			return { kind: 'axis-number', at, color: 'axis', lineStyle: 'solid', weight: WEIGHTS.dot, label: { ...markLabel(axisNumber(value), at, 'w'), color: 'axis', ownSideOnly: true } };
		}),
	];
}

// ---- The curve, the honest forecast and the tangent ----

/** Where the word "tangent" may sit along the absolute rule's line, by forecast, the first choice first. */
const LINE_WORD_SPOTS = [0.25, 0.35, 0.5, 0.65, 0.75, 0.15] as const;

/** The absolute rule's average is a straight line, so it is its own tangent: the switch turns the line itself ochre. */
function straightLineMark(p: Fraction, isTangent: boolean): Mark {
	const line = { kind: 'curve', coefficients: averageCoefficients('absolute', p), domain: [0, 1] } as const;
	if (!isTangent) return { ...line, ...INK_SOLID, weight: WEIGHTS.curve };
	const [first, ...others] = LINE_WORD_SPOTS.map((q): Vec => [q, toNumber(p) + toNumber(slopeOf('absolute', p, p)) * q]);
	return { ...line, color: 'ochre', lineStyle: 'solid', weight: WEIGHTS.tangent, label: markLabel(TANGENT_WORD, first, 'ne', others) };
}

/** The average at every forecast, drawn from 0 to 1, since a forecast can't be anything else. */
function curveMark(rule: Rule, p: Fraction, isTangent: boolean): Mark {
	if (rule === 'absolute') return straightLineMark(p, isTangent);
	if (rule === 'squared') return { kind: 'curve', coefficients: averageCoefficients(rule, p), domain: [0, 1], ...INK_SOLID, weight: WEIGHTS.curve };
	return { kind: 'float-curve', curve: LOG_AVERAGES[logAverageId(p)], of: 'value', domain: logAverageEnds(p), ...INK_SOLID, weight: WEIGHTS.curve };
}

/** The dotted line up to the curve at the true chance of rain. */
function honestMark(rule: Rule, p: Fraction): Mark {
	const across = toNumber(p);
	const height = heightOf(averageOf(rule, p, p));
	const label = markLabel('honest', [across, height / 2], 'e', [[across, height / 3], [across, (height * 2) / 3], [across, height * 0.85]]);
	return { kind: 'reading-line', from: [across, 0], to: [across, height], color: 'muted', lineStyle: 'dotted', weight: WEIGHTS.readingLine, label };
}

/** The tangent's word sits this far across from the dot, or nearer where the line would climb over this part of the plane. */
const WORD_STEP = 0.2;
const WORD_CLIMB = 0.23;
/** Where the word's anchor may be: these parts of the plane keep it clear of the edges and of the x-axis. */
const WORD_ROOM = { x: [-0.1, 1.05], bottom: 0.05, topShare: 0.95 } as const;

/** The tangent at the dot, its word on the higher side of the dot where there is room, else on the other. */
function tangentMark(at: Vec, slope: number, { view }: PlaneView): Mark {
	const { y } = viewNumbers(view);
	const step = slope === 0 ? WORD_STEP : Math.min(WORD_STEP, ((y[1] - y[0]) * WORD_CLIMB) / Math.abs(slope));
	const hasRoom = (side: 1 | -1): boolean => {
		const [across, up] = [at[0] + side * step, at[1] + side * step * slope];
		return across > WORD_ROOM.x[0] && across < WORD_ROOM.x[1] && up > WORD_ROOM.bottom && up < y[1] * WORD_ROOM.topShare;
	};
	const higher = slope > 0 ? 1 : -1;
	const sides = [higher, higher === 1 ? -1 : 1] as const;
	return tangentShape(at, slope, view, step, sides.find(hasRoom) ?? 1);
}

/** Everything the plane draws in this state, bottom to top, the dot last. */
export function forecastDrawing(state: ForecastState): PlaneDrawing {
	const { rule, tangentOn } = state;
	const plane = FORECAST_SETUP.planes[rule];
	const [q, p] = [forecastOf(state), chanceOf(state)];
	const at = pointAt(state);
	const marks = axisMarks(rule, plane);
	if (!forecastCovered(state)) marks.push(curveMark(rule, p, tangentOn), honestMark(rule, p));
	if (tangentOn && rule !== 'absolute') marks.push(tangentMark(at, toNumber(slopeOf(rule, q, p)), plane));
	marks.push({
		kind: 'point',
		at,
		// It moves from the start: the drag snaps to the forecasts on offer, so before Check it stops at 0.8.
		movable: true,
		color: tangentOn ? 'ink' : 'ochre',
		lineStyle: 'solid',
		weight: WEIGHTS.dot,
		label: markLabel(`(${positionLine(q).visible}, ${numberLine(averageOf(rule, q, p)).visible})`, at, 'ne'),
	});
	// A readout, line L or the other numbers say what a label left out says; only the axis names are always needed.
	return { plane, marks, optionalLabel: (mark) => mark.kind !== 'axis-name' };
}

// ---- The drag ----

/** Two distances this close are a tie, so float rounding never decides which forecast a drag snaps to. */
const TIE = 1e-9;

/** The forecast a drag snaps to, in twentieths: the nearest one on offer, the lower on a tie. */
export function nearestForecastIndex(state: ForecastState, x: number): number {
	if (!Number.isFinite(x)) throw new Error(`forecastMarks.nearestForecastIndex: ${x} is not a place on the plane`);
	const offered = allowedForecasts(state);
	const distances = offered.map((index) => Math.abs(toNumber(forecastAt(index)) - x));
	const nearest = Math.min(...distances);
	return offered[distances.findIndex((distance) => distance <= nearest + TIE)];
}
