// What the layers board draws, as plain data: while "Show the units" is on, the units a₁ and a₂ muted and dotted;
// then the network's output, the one ochre element, piece by piece so ReLU's corners stay sharp; then the target dots
// as hollow ink rings on top. No text: the readouts and Table view state every value. DrawnPlane draws the drawing,
// and layoutLabels places its (no) labels. Design and reasoning: decision 0026 (spec "Setup stack-layers").
import { fraction, toNumber, type Fraction } from '../boardMath.ts';
import type { Activation, ExactFunction, Piece } from './functions.ts';
import { LAYERS_PLANE, UNIT_SHIFTS } from './layersSetups.ts';
import { layersCovered, outputCurveOf, targetPresetOf, type LayersState } from './layersState.ts';
import { WEIGHTS, pieceDomain, type Mark, type MarkColor } from './marks.ts';
import type { PlaneDrawing } from './planeModel.ts';

const ZERO = fraction(0, 1);
const ONE = fraction(1, 1);

/** A unit as straight pieces: x − shift, or under ReLU 0 up to the shift and x − shift after it. */
function unitPieces(activation: Activation, shift: Fraction): readonly Piece[] {
	const line: readonly Fraction[] = [fraction(-shift.numerator, shift.denominator), ONE];
	if (activation === 'none') return [{ from: null, to: null, coefficients: line }];
	return [
		{ from: null, to: shift, coefficients: [ZERO] },
		{ from: shift, to: null, coefficients: line },
	];
}

const left = toNumber(LAYERS_PLANE.view.x[0]);
const right = toNumber(LAYERS_PLANE.view.x[1]);

function pieceMarks(pieces: readonly Piece[], color: MarkColor, lineStyle: 'solid' | 'dotted', weight: number): Mark[] {
	return pieces.map((piece) => ({ kind: 'curve' as const, coefficients: piece.coefficients, domain: pieceDomain(piece, left, right), color, lineStyle, weight }));
}

const outputMarks = (curve: ExactFunction): Mark[] => pieceMarks(curve.pieces, 'ochre', 'solid', WEIGHTS.curve);

/** The plane's drawing in this state. */
export function layersDrawing(state: LayersState): PlaneDrawing {
	const units = !layersCovered(state) && state.unitsOn ? UNIT_SHIFTS.flatMap((shift) => pieceMarks(unitPieces(state.activation, shift), 'muted', 'dotted', WEIGHTS.readingLine)) : [];
	const dots: Mark[] = targetPresetOf(state).dots.map(([x, y]) => ({ kind: 'target-dot', at: [toNumber(x), toNumber(y)], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.targetDot }));
	return { plane: LAYERS_PLANE, marks: [...units, ...outputMarks(outputCurveOf(state)), ...dots], optionalLabel: () => false };
}
