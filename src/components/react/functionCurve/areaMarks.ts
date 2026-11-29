// What the strips board's plane draws, as plain data: in Strips one dashed ochre outline per strip, drawn and counted
// as one element; in Area the shaded area between the interval's ends, the one ochre element there. The curve is ink,
// drawn last so it lies over both. The plane carries no text: the readouts state every total. DrawnPlane draws the
// drawing and layoutLabels places its (empty) labels. Design and reasoning: decision 0026.
import { compareFractions, toNumber, type Fraction } from '../boardMath.ts';
import { stripRows } from './area.ts';
import type { AreaPreset } from './areaSetups.ts';
import { areaPresetOf, stripCountOf, type AreaState } from './areaState.ts';
import type { ExactFunction } from './functions.ts';
import { WEIGHTS, pieceDomain, type Mark } from './marks.ts';
import type { PlaneDrawing } from './planeModel.ts';

const maxOf = (a: Fraction, b: Fraction): Fraction => (compareFractions(a, b) >= 0 ? a : b);
const minOf = (a: Fraction, b: Fraction): Fraction => (compareFractions(a, b) <= 0 ? a : b);

/** The curve piece by piece across the view, so the hill's corner at 2 stays sharp. */
function curveMarks(f: ExactFunction, preset: AreaPreset): Mark[] {
	const { view } = preset.plane;
	const left = toNumber(view.x[0]);
	const right = toNumber(view.x[1]);
	return f.pieces.map((piece) => ({ kind: 'curve' as const, coefficients: piece.coefficients, domain: pieceDomain(piece, left, right), color: 'ink' as const, lineStyle: 'solid' as const, weight: WEIGHTS.curve }));
}

/** One ochre outline per strip, flat ones included: a strip of height 0 still counts in the total. */
function stripMarks(state: AreaState): Mark[] {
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

/** The area under the curve from the interval's start to its end, each piece over the stretch it covers there. */
function areaMark(preset: AreaPreset): Mark {
	const pieces = preset.curve.pieces.flatMap((piece) => {
		const low = piece.from === null ? preset.from : maxOf(piece.from, preset.from);
		const high = piece.to === null ? preset.to : minOf(piece.to, preset.to);
		return compareFractions(low, high) < 0 ? [{ coefficients: piece.coefficients, domain: [toNumber(low), toNumber(high)] as const }] : [];
	});
	return { kind: 'area', pieces, color: 'ochre', lineStyle: 'solid', weight: WEIGHTS.area };
}

/** The plane's drawing in this state: the strips or the area, then the curve over them. */
export function areaDrawing(state: AreaState): PlaneDrawing {
	const preset = areaPresetOf(state);
	const under = state.stage === 'area' ? [areaMark(preset)] : stripMarks(state);
	return { plane: preset.plane, marks: [...under, ...curveMarks(preset.curve, preset)], optionalLabel: () => false };
}
