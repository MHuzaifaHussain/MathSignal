// What the area boards draw, as plain data. strips-to-area's plane: in Strips one dashed ochre outline per strip, drawn
// and counted as one element; in Area the shaded area between the interval's ends, the one ochre element there; no
// text, since the readouts state every total. area-so-far's plane: the area shaded from 0 to To in ochre (none at
// To = 0, where it has no width), and an ink tick labeled "top" at the hill's top; its lower panel, in the Area-so-far
// curve stage: the area so far in ink with an ink dot at To, its number 1 and its name. The curves are ink, drawn
// last so they lie over the strips and the area. DrawnPlane and DrawnStrip draw the drawings, and layoutLabels places
// the plane's labels. Design and reasoning: decision 0026.
import { compareFractions, toNumber, type Fraction } from '../boardMath.ts';
import { areaSoFar, areaSoFarCurve, stripRows } from './area.ts';
import { HILL_TOP, PANEL_NUMBERS, PANEL_PLANE, TO_PRESET, type AreaPreset } from './areaSetups.ts';
import { areaPresetOf, stripCountOf, stripsCovered, toOf, type AreaState, type StripsState, type ToState } from './areaState.ts';
import { TO_LABELS } from './areaDescribe.ts';
import type { ExactFunction } from './functions.ts';
import { axisNumber } from './model.ts';
import { WEIGHTS, markLabel, pieceDomain, type Mark, type MarkLabel } from './marks.ts';
import type { PlaneDrawing, PlaneView } from './planeModel.ts';

const maxOf = (a: Fraction, b: Fraction): Fraction => (compareFractions(a, b) >= 0 ? a : b);
const minOf = (a: Fraction, b: Fraction): Fraction => (compareFractions(a, b) <= 0 ? a : b);

/** The curve piece by piece across the view, so the hill's corner at 2 stays sharp. */
function curveMarks(f: ExactFunction, plane: PlaneView): Mark[] {
	const left = toNumber(plane.view.x[0]);
	const right = toNumber(plane.view.x[1]);
	return f.pieces.map((piece) => ({ kind: 'curve' as const, coefficients: piece.coefficients, domain: pieceDomain(piece, left, right), color: 'ink' as const, lineStyle: 'solid' as const, weight: WEIGHTS.curve }));
}

/** One ochre outline per strip, flat ones included: a strip of height 0 still counts in the total. */
function stripMarks(state: StripsState): Mark[] {
	const preset = areaPresetOf(state);
	return stripRows(preset.curve, preset.from, preset.to, stripCountOf(state), state.rule).map((row) => ({
		kind: 'strip' as const,
		from: [toNumber(row.from), 0] as const,
		to: [toNumber(row.to), toNumber(row.height)] as const,
		color: 'ochre' as const,
		lineStyle: 'dashed' as const,
		weight: WEIGHTS.strip,
	}));
}

/** The area under the curve from `from` to `to`, each piece over the stretch it covers there; null when it has no width. */
function areaMark(curve: ExactFunction, from: Fraction, to: Fraction): Mark | null {
	const pieces = curve.pieces.flatMap((piece) => {
		const low = piece.from === null ? from : maxOf(piece.from, from);
		const high = piece.to === null ? to : minOf(piece.to, to);
		return compareFractions(low, high) < 0 ? [{ coefficients: piece.coefficients, domain: [toNumber(low), toNumber(high)] as const }] : [];
	});
	if (pieces.length === 0) return null;
	return { kind: 'area', pieces, color: 'ochre', lineStyle: 'solid', weight: WEIGHTS.area };
}

function stripsDrawing(state: StripsState): PlaneDrawing {
	const preset: AreaPreset = areaPresetOf(state);
	const shaded = areaMark(preset.curve, preset.from, preset.to);
	const under = state.stage === 'area' && shaded ? [shaded] : stripMarks(state);
	return { plane: preset.plane, marks: [...under, ...curveMarks(preset.curve, preset.plane)], optionalLabel: () => false };
}

/** The ink tick at the hill's top, labeled "top" above the axis, clear of the x numbers below it. */
const topTick = (): Mark => ({ kind: 'top-tick', at: [toNumber(HILL_TOP), 0], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.tick, label: markLabel(TO_LABELS.top, [toNumber(HILL_TOP), 0], 'n') });

function toDrawing(state: ToState): PlaneDrawing {
	const { curve, plane, from } = TO_PRESET;
	const shaded = areaMark(curve, from, toOf(state));
	// "top" is required: nothing on the board says it in words, so it never gives way.
	return { plane, marks: [...(shaded ? [shaded] : []), ...curveMarks(curve, plane), topTick()], optionalLabel: () => false };
}

/** The plane's drawing in this state. */
export function areaDrawing(state: AreaState): PlaneDrawing {
	return state.setupId === 'area-so-far' ? toDrawing(state) : stripsDrawing(state);
}

/** The panel's name, hanging from its top edge just right of the y-axis, where the area so far is still near 0. */
export const panelNameLabel = (): MarkLabel => markLabel(TO_LABELS.panel, [0, toNumber(PANEL_PLANE.view.y[1])], 'se');

/**
 * The lower panel under the plane in the Area-so-far curve stage (after Check), or null: the area so far G in ink,
 * an ink dot at (To, G(To)), its numbers clear of the y-axis and its name. Nothing on it is ochre.
 */
export function panelDrawing(state: AreaState): PlaneDrawing | null {
	if (state.setupId !== 'area-so-far' || stripsCovered(state) || state.stage !== 'area-so-far') return null;
	const { curve } = TO_PRESET;
	const to = toOf(state);
	const numbers = PANEL_NUMBERS.map(({ value, onLeft }): Mark => ({
		kind: 'axis-number',
		at: [0, value],
		color: 'axis',
		lineStyle: 'solid',
		weight: WEIGHTS.dot,
		label: { text: axisNumber(value), at: [0, value], attach: onLeft ? 'w' : 'e', color: 'axis', alsoAt: [] },
	}));
	const name = panelNameLabel();
	return {
		plane: PANEL_PLANE,
		marks: [
			...curveMarks(areaSoFarCurve(curve), PANEL_PLANE),
			{ kind: 'value-dot', at: [toNumber(to), toNumber(areaSoFar(curve, to))], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot },
			...numbers,
			{ kind: 'axis-name', at: name.at, color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: name },
		],
		optionalLabel: () => false,
	};
}
