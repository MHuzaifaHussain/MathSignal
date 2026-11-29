// What the chain board's plane draws, as plain data: the current link's curve, its ruler (or none on the outer link
// when Δu = 0), the tangent with the switch on, and the point. Exactly one mark is ochre: the ruler, else the tangent
// with the switch on, else the point on the outer link when Δu = 0 (the one exception to 0020 P1's ink point).
// The ruler, legs and tangent are marks.ts's own shapes. DrawnPlane draws the drawing and layoutLabels places its
// labels. Design and reasoning: decision 0026.
import { toNumber, type Fraction } from '../boardMath.ts';
import { linkPoint, linkSlope, type ChainLink } from './chainSetups.ts';
import { chainCovered, chainPointOf, chainPresetOf, chainRulersOf, drawsChainTangent, type ChainState } from './chainState.ts';
import { LABELED_RUN, OPTIONAL_RULER_LABELS, WEIGHTS, insideRange, markLabel, rulerShapeMarks, tangentShape, type Mark, type Vec } from './marks.ts';
import type { Ruler, View } from './model.ts';
import { exactNumber, numberLine, positionLine } from './numbers.ts';
import { yAxisX, type PlaneDrawing } from './planeModel.ts';

const plotted = (point: { x: Fraction; y: Fraction }): Vec => [toNumber(point.x), toNumber(point.y)];

/** The link's plotted variable across: x (or w) on the inner link and the whole chain, u on the outer link. */
const runIsPosition = (link: ChainLink): boolean => link !== 'outer';

function axisNameMarks(state: ChainState): Mark[] {
	const plane = chainPresetOf(state).views[state.link];
	if (!plane.axisNames) return [];
	const right = toNumber(plane.view.x[1]);
	const top = toNumber(plane.view.y[1]);
	const axisX = yAxisX(plane.view);
	return [
		{ kind: 'axis-name', at: [right, 0], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: markLabel(plane.axisNames.x, [right, 0], 'n') },
		{ kind: 'axis-name', at: [axisX, top], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: markLabel(plane.axisNames.y, [axisX, top], 'e') },
	];
}

function curveMark(state: ChainState): Mark {
	const preset = chainPresetOf(state);
	const curve = preset[state.link];
	const { view } = preset.views[state.link];
	return { kind: 'curve', coefficients: curve.pieces[0].coefficients, domain: [toNumber(view.x[0]), toNumber(view.x[1])], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.curve };
}

/**
 * The link's ruler as marks.ts draws a ruler. The legs are labeled when the run is long enough, and the rise only when
 * its leg is on the board: past the view's edge the edge sentence names the other end instead.
 */
function rulerMarks(r: Ruler, link: ChainLink, view: View, ochre: boolean): Mark[] {
	const start = plotted(r.start);
	const end = plotted(r.end);
	const labeled = Math.abs(toNumber(r.run)) >= LABELED_RUN;
	const run = runIsPosition(link) ? positionLine(r.run) : numberLine(exactNumber(r.run));
	const rise = insideRange(end[0], view.x) ? `rise ${numberLine(exactNumber(r.rise)).visible}` : null;
	const words = labeled ? { run: `run ${run.visible}`, rise } : null;
	return rulerShapeMarks({ start, end, riseSign: Math.sign(r.rise.numerator), runPositive: r.run.numerator > 0, words, ochre });
}

/** The plane's drawing in this state: the link's curve, its ruler, the tangent with the switch on, then the point. */
export function chainDrawing(state: ChainState): PlaneDrawing {
	const preset = chainPresetOf(state);
	const plane = preset.views[state.link];
	const point = linkPoint(preset, state.link, chainPointOf(state));
	const r = chainRulersOf(state)[state.link];
	const tangent = drawsChainTangent(state);
	const marks: Mark[] = [...axisNameMarks(state), curveMark(state)];
	if (r !== null) marks.push(...rulerMarks(r, state.link, plane.view, !tangent));
	const at = plotted(point);
	if (tangent) marks.push(tangentShape(at, toNumber(linkSlope(preset[state.link], point.x)), plane.view));
	const across = runIsPosition(state.link) ? positionLine(point.x) : numberLine(exactNumber(point.x));
	marks.push({
		kind: 'point',
		at,
		// The drag is a pointer shortcut for Point x; on the outer link the point sits at u, which x doesn't map back to.
		movable: !chainCovered(state) && state.link !== 'outer',
		color: r === null && !tangent ? 'ochre' : 'ink',
		lineStyle: 'solid',
		weight: WEIGHTS.dot,
		label: markLabel(`(${across.visible}, ${numberLine(exactNumber(point.y)).visible})`, at, 'w'),
	});
	return { plane, marks, optionalLabel: (mark) => OPTIONAL_RULER_LABELS.has(mark.kind) };
}
