// What the chain board's plane draws, as plain data: the current link's curve, its ruler (or none on the outer link
// when Δu = 0), the tangent with the switch on, and the point. Exactly one mark is ochre: the ruler, else the tangent
// with the switch on, else the point on the outer link when Δu = 0 (the one exception to 0020 P1's ink point).
// DrawnPlane draws it and layoutLabels places its labels. Design and reasoning: decision 0026.
import { toNumber, type Fraction } from '../boardMath.ts';
import { linkPoint, linkSlope, type ChainLink } from './chainSetups.ts';
import { chainCovered, chainPointOf, chainPresetOf, chainRulersOf, drawsChainTangent, type ChainState } from './chainState.ts';
import { WEIGHTS, type Mark, type MarkLabel, type Vec } from './marks.ts';
import { type Attach, type Ruler, type View } from './model.ts';
import { exactNumber, numberLine, positionLine } from './numbers.ts';
import { yAxisX, type PlaneDrawing } from './planeModel.ts';

/** Rise and run legs are labeled only when they are long enough to hold a label (as on the ruler boards). */
const LABELED_RUN = 0.5;
/** Where else a leg's label may sit: a third and two thirds of the way along it. */
const LEG_FRACTIONS = [1 / 3, 2 / 3] as const;
/** The labels the plane may leave out on a crowded phone plane: each repeats a readout (ruling 16). */
const OPTIONAL_LABELS: ReadonlySet<Mark['kind']> = new Set(['tangent', 'rise-leg', 'run-leg', 'point']);

const plotted = (point: { x: Fraction; y: Fraction }): Vec => [toNumber(point.x), toNumber(point.y)];
const label = (text: string, at: Vec, attach: Attach, alsoAt: readonly Vec[] = []): MarkLabel => ({ text, at, attach, color: 'ink', alsoAt });
const along = (from: Vec, to: Vec, fractions: readonly number[]): Vec[] => fractions.map((t) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
const inside = (value: number, [low, high]: readonly [Fraction, Fraction]) => value >= toNumber(low) && value <= toNumber(high);

/** The link's plotted variable across: x (or w) on the inner link and the whole chain, u on the outer link. */
const runIsPosition = (link: ChainLink): boolean => link !== 'outer';

function axisNameMarks(state: ChainState): Mark[] {
	const plane = chainPresetOf(state).views[state.link];
	if (!plane.axisNames) return [];
	const right = toNumber(plane.view.x[1]);
	const top = toNumber(plane.view.y[1]);
	const axisX = yAxisX(plane.view);
	return [
		{ kind: 'axis-name', at: [right, 0], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: label(plane.axisNames.x, [right, 0], 'n') },
		{ kind: 'axis-name', at: [axisX, top], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: label(plane.axisNames.y, [axisX, top], 'e') },
	];
}

function curveMark(state: ChainState): Mark {
	const preset = chainPresetOf(state);
	const f = preset[state.link];
	const { view } = preset.views[state.link];
	return { kind: 'curve', coefficients: f.pieces[0].coefficients, domain: [toNumber(view.x[0]), toNumber(view.x[1])], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.curve };
}

/**
 * The dotted run and rise legs, the dashed ruler and its end. The legs are labeled when the run is long enough, and
 * the rise only when its leg is on the board: past the view's edge the edge sentence names the other end instead.
 */
function rulerMarks(r: Ruler, link: ChainLink, view: View, ochre: boolean): Mark[] {
	const start = plotted(r.start);
	const end = plotted(r.end);
	const corner: Vec = [end[0], start[1]];
	const labeled = Math.abs(toNumber(r.run)) >= LABELED_RUN;
	const riseSign = Math.sign(r.rise.numerator);
	const riseOnBoard = inside(corner[0], view.x);
	const runText = `run ${(runIsPosition(link) ? positionLine(r.run) : numberLine(exactNumber(r.run))).visible}`;
	const riseText = `rise ${numberLine(exactNumber(r.rise)).visible}`;
	// The run label sits on the side of the run leg away from the rise; the rise label outside the triangle.
	const runAttach: Attach = riseSign > 0 ? 's' : 'n';
	const riseAttach: Attach = r.run.numerator > 0 ? 'e' : 'w';
	const runMiddle: Vec = [(start[0] + corner[0]) / 2, start[1]];
	const riseMiddle: Vec = [corner[0], (corner[1] + end[1]) / 2];
	return [
		{ kind: 'run-leg', from: start, to: corner, color: 'muted', lineStyle: 'dotted', weight: WEIGHTS.leg, label: labeled ? label(runText, runMiddle, runAttach, along(start, corner, LEG_FRACTIONS)) : undefined },
		{ kind: 'rise-leg', from: corner, to: end, color: 'muted', lineStyle: 'dotted', weight: WEIGHTS.leg, label: labeled && riseSign !== 0 && riseOnBoard ? label(riseText, riseMiddle, riseAttach, along(corner, end, LEG_FRACTIONS)) : undefined },
		{ kind: 'ruler', from: start, to: end, color: ochre ? 'ochre' : 'ink', lineStyle: 'dashed', weight: WEIGHTS.ruler },
		{ kind: 'ruler-end', at: end, movable: false, color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot },
	];
}

/** Points on the line through `point` with this slope at these x offsets from it, keeping those inside the view. */
const onLine = (view: View, point: Vec, slope: number, offsets: readonly number[]): Vec[] =>
	offsets.map((offset): Vec => [point[0] + offset, point[1] + slope * offset]).filter((at) => inside(at[0], view.x) && inside(at[1], view.y));

/** "tangent" sits along the line, a unit to the side of the point that stays inside the view (as the ruler boards). */
function tangentMark(at: Vec, slope: number, view: View): Mark {
	const toLeft = at[0] - 1 >= toNumber(view.x[0]) + 0.5 && slope > 0;
	const side = toLeft ? -1 : 1;
	const labelAt: Vec = [at[0] + side, at[1] + side * slope];
	const alsoAt = onLine(view, at, slope, [0.5, 1.5, -0.5, -1, -1.5].map((offset) => side * offset));
	return { kind: 'tangent', point: at, slope, color: 'ochre', lineStyle: 'solid', weight: WEIGHTS.tangent, label: label('tangent', labelAt, slope > 0 ? (toLeft ? 'nw' : 'se') : 'ne', alsoAt) };
}

/** The plane's drawing in this state: the link's curve, its ruler, the tangent with the switch on, then the point. */
export function chainDrawing(state: ChainState): PlaneDrawing {
	const preset = chainPresetOf(state);
	const plane = preset.views[state.link];
	const x = chainPointOf(state);
	const point = linkPoint(preset, state.link, x);
	const r = chainRulersOf(state)[state.link];
	const tangent = drawsChainTangent(state);
	const marks: Mark[] = [...axisNameMarks(state), curveMark(state)];
	if (r !== null) marks.push(...rulerMarks(r, state.link, plane.view, !tangent));
	const at = plotted(point);
	if (tangent) marks.push(tangentMark(at, toNumber(linkSlope(preset[state.link], point.x)), plane.view));
	const across = runIsPosition(state.link) ? positionLine(point.x) : numberLine(exactNumber(point.x));
	marks.push({
		kind: 'point',
		at,
		// The drag is a pointer shortcut for Point x; on the outer link the point sits at u, which x doesn't map back to.
		movable: !chainCovered(state) && state.link !== 'outer',
		color: r === null && !tangent ? 'ochre' : 'ink',
		lineStyle: 'solid',
		weight: WEIGHTS.dot,
		label: label(`(${across.visible}, ${numberLine(exactNumber(point.y)).visible})`, at, 'w'),
	});
	return { plane, marks, optionalLabel: (mark) => OPTIONAL_LABELS.has(mark.kind) };
}
