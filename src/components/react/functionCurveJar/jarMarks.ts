// What the doubling jar draws, as plain data. The one ochre element is the point, a filled dot: the night's point on
// Jar and Log scale, the target's point on Backward (ruling 5; a line would have no length at night 0 or target 1).
// Muted dotted reading lines run from it to both axes, where they have length. The curve is ink: 2ˣ, 10ˣ or eˣ on
// Jar, the same curve read backward on Backward, and on Log scale the jar through log_b, a straight line, with its
// gridline labels. The point's label repeats the readout, so it may give way; Backward's small targets (1, 2, 8)
// carry none. Marks hold plotted coordinates: on Log scale the point and the reading lines go through logY here.
// DrawnPlane draws the drawing and layoutLabels places its labels. Design and reasoning: decision 0026.
import { fraction, toNumber } from '../boardMath.ts';
import { asFloat, curveValue } from '../functionCurve/model.ts';
import { WEIGHTS, markLabel, type Mark, type Vec } from '../functionCurve/marks.ts';
import { numberLine, positionLine, type BoardNumber } from '../functionCurve/numbers.ts';
import { gridlineLabelMarks, logY, yAxisX, type PlaneDrawing, type PlaneView } from '../functionCurve/planeModel.ts';
import { PRE_CHECK_PLANE, UNLABELED_TARGETS, backCurveOf, jarCurveOf, type JarPreset } from './jarSetups.ts';
import { jarCovered, jarPresetOf, nightOf, targetOf, type JarState } from './jarState.ts';

/** The plane the jar draws on now: before Check the first week's view, after it the stage's view for the preset. */
export function jarPlaneOf(state: JarState): PlaneView {
	if (jarCovered(state)) return PRE_CHECK_PLANE;
	const preset = jarPresetOf(state);
	if (state.stage === 'backward') return preset.backwardPlane;
	if (state.stage === 'log-scale') {
		if (!preset.logPlane) throw new Error(`FunctionCurveJar: Log scale is not drawn on "${preset.id}"`);
		return preset.logPlane;
	}
	return preset.jarPlane;
}

/** The point as the readout states it: its x and its value, before any log scale. */
interface JarPoint {
	x: BoardNumber;
	y: BoardNumber;
	labeled: boolean;
}

function pointOf(state: JarState, preset: JarPreset): JarPoint {
	if (!jarCovered(state) && state.stage === 'backward') {
		const target = targetOf(state);
		const x = fraction(target, 1);
		return { x: { kind: 'exact', value: x }, y: curveValue(backCurveOf(preset), x), labeled: !UNLABELED_TARGETS.includes(target) };
	}
	const night = nightOf(state);
	return { x: { kind: 'exact', value: night }, y: curveValue(jarCurveOf(preset), night), labeled: true };
}

/** "(10, 1,024)", "(9.5, ≈ 724.0773)", "(1,000, ≈ 9.9658)". */
function pointText(point: JarPoint): string {
	if (point.x.kind !== 'exact') throw new Error('FunctionCurveJar: a point sits at a grid position');
	return `(${positionLine(point.x.value).visible}, ${numberLine(point.y).visible})`;
}

const MUTED_DOTTED = { color: 'muted', lineStyle: 'dotted', weight: WEIGHTS.readingLine } as const;

/** The reading lines from the point down (or up) to the x-axis and across to the y-axis, each only where it has length. */
function readingLines(at: Vec, plane: PlaneView): Mark[] {
	const axisX = yAxisX(plane.view);
	const lines: Mark[] = [];
	if (at[1] !== 0) lines.push({ kind: 'reading-line', from: at, to: [at[0], 0], ...MUTED_DOTTED });
	if (at[0] !== axisX) lines.push({ kind: 'reading-line', from: at, to: [axisX, at[1]], ...MUTED_DOTTED });
	return lines;
}

/** The axis names at the ends of their axes, where the plane names them. */
function axisNameMarks(plane: PlaneView): Mark[] {
	if (!plane.axisNames) return [];
	const right = toNumber(plane.view.x[1]);
	const top = toNumber(plane.view.y[1]);
	const axisX = yAxisX(plane.view);
	return [
		{ kind: 'axis-name', at: [right, 0], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: markLabel(plane.axisNames.x, [right, 0], 'n') },
		{ kind: 'axis-name', at: [axisX, top], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: markLabel(plane.axisNames.y, [axisX, top], 'e') },
	];
}

/** The plane's drawing in this state: axis names, the ink curve, the reading lines, gridline labels, then the ochre point. */
export function jarDrawing(state: JarState): PlaneDrawing {
	const preset = jarPresetOf(state);
	const plane = jarPlaneOf(state);
	const backward = !jarCovered(state) && state.stage === 'backward';
	const right = toNumber(plane.view.x[1]);
	// The jar starts on night 0; the log curve starts where it leaves the view (planeModel's drawnDomain).
	const curve: Mark = backward
		? { kind: 'float-curve', curve: preset.backCurve, of: 'value', domain: [toNumber(plane.view.x[0]), right], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.curve }
		: { kind: 'float-curve', curve: preset.curve, of: 'value', domain: [0, right], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.curve };
	const point = pointOf(state, preset);
	const y = asFloat(point.y);
	const at: Vec = [asFloat(point.x), plane.yScale.kind === 'log' ? logY(y, plane.yScale.base) : y];
	const dot: Mark = {
		kind: 'point',
		at,
		movable: false,
		color: 'ochre',
		lineStyle: 'solid',
		weight: WEIGHTS.dot,
		label: point.labeled ? markLabel(pointText(point), at, 'nw') : undefined,
	};
	const gridlines = plane.yScale.kind === 'log' ? gridlineLabelMarks(plane) : [];
	return { plane, marks: [...axisNameMarks(plane), curve, ...readingLines(at, plane), ...gridlines, dot], optionalLabel: (mark) => mark.kind === 'point' };
}
