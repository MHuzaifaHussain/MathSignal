// The layers family's setup, stack-layers: a two-unit network y = a₁ + v a₂, with a₁ = x and a₂ = x − 1 under no
// activation, or ReLU(x) and ReLU(x − 1) under ReLU. The weight v runs on one ladder before and after Check; the
// one-shot question asks which dot every line with no activation passes; after Check the target presets move only the
// dots. Every value is a Fraction, and validateLayersSetup proves at import that every stop prints exactly, the answer
// is the one dot every line passes, and every dot and output value the readouts name stays on the view. Design and
// reasoning: decision 0026 (spec "Setup stack-layers").
import { compareFractions, formatFraction, fraction, subtractFractions, type Fraction } from '../boardMath.ts';
import { terminatesWithin } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { evaluate, layerCurve, type Activation } from './functions.ts';
import { EXACT_DECIMAL_PLACES } from './numbers.ts';
import type { PlaneView } from './planeModel.ts';
import { MAX_PRESETS } from './setups.ts';

const f = fraction;
const whole = (value: number): Fraction => f(value, 1);

/** The weight v: −3 to 1 in halves, the same 9 stops before and after Check. */
export const V_STOPS: readonly Fraction[] = Array.from({ length: 9 }, (_, index) => f(index - 6, 2));
/** The board opens on v = 1 ("y = 2x − 1"), not on −2, the tent's weight. */
export const V_OPENING_INDEX = 8;

export const ACTIVATIONS: readonly Activation[] = ['none', 'relu'];

export type PivotChoice = '0,0' | '1,1' | '2,0';
export type Dot = readonly [Fraction, Fraction];

export interface PivotOption {
	value: PivotChoice;
	label: SpokenLine;
	at: Dot;
}

/** The question's options, each a target dot of the Tent, named in words for screen readers (ruling 11, R9). */
export const PIVOT_OPTIONS: readonly PivotOption[] = [
	{ value: '0,0', label: { visible: '(0, 0)', spoken: 'the dot at 0, 0' }, at: [whole(0), whole(0)] },
	{ value: '1,1', label: { visible: '(1, 1)', spoken: 'the dot at 1, 1' }, at: [whole(1), whole(1)] },
	{ value: '2,0', label: { visible: '(2, 0)', spoken: 'the dot at 2, 0' }, at: [whole(2), whole(0)] },
];
export const PIVOT_ANSWER: PivotChoice = '1,1';

export type TargetPresetId = 'tent' | 'plateau' | 'ramp';

export interface TargetPreset {
	id: TargetPresetId;
	/** The button: the dots it shows, named in words for screen readers (R9). */
	label: SpokenLine;
	/** What the board label calls the dots: "the Tent target dots". */
	name: string;
	dots: readonly Dot[];
}

const targets = (third: number): readonly Dot[] => [[whole(0), whole(0)], [whole(1), whole(1)], [whole(2), whole(third)]];

export const TARGET_PRESETS: Readonly<Record<TargetPresetId, TargetPreset>> = {
	tent: { id: 'tent', label: { visible: 'Tent: (0, 0), (1, 1), (2, 0)', spoken: 'Tent: dots at 0, 0; 1, 1; and 2, 0' }, name: 'Tent', dots: targets(0) },
	plateau: { id: 'plateau', label: { visible: 'Plateau: (0, 0), (1, 1), (2, 1)', spoken: 'Plateau: dots at 0, 0; 1, 1; and 2, 1' }, name: 'Plateau', dots: targets(1) },
	ramp: { id: 'ramp', label: { visible: 'Ramp: (0, 0), (1, 1), (2, 3)', spoken: 'Ramp: dots at 0, 0; 1, 1; and 2, 3' }, name: 'Ramp', dots: targets(3) },
};
/** Before Check, and after Reset, the dots are the Tent's: the question's three options. */
export const OPENING_PRESET: TargetPresetId = 'tent';

/** A preset button's id as a TargetPresetId (PresetButtons hands ids back as strings); an unknown id throws. */
export function targetPresetId(id: string): TargetPresetId {
	if (!Object.hasOwn(TARGET_PRESETS, id)) throw new Error(`FunctionCurve setup "stack-layers": no preset "${id}"`);
	return id as TargetPresetId;
}

/** The inputs the readouts read the output at. */
export const READ_XS: readonly Fraction[] = [whole(0), whole(1), whole(2)];
/** The inputs Table view lists. */
export const TABLE_XS: readonly Fraction[] = [-1, 0, 1, 2, 3].map(whole);

/**
 * [−1.5, 3.5] × [−3.5, 5.5], numbered every 1 on both axes, unequal scales: x and y are different quantities here and
 * nobody judges steepness by eye. It holds y(−1) and y(3) under no activation over the whole ladder (−3 to 5).
 */
export const LAYERS_PLANE: PlaneView = { view: { x: [f(-3, 2), f(7, 2)], y: [f(-7, 2), f(11, 2)] }, equalScale: false, xLines: 1, yLines: 1, axisNames: null, yScale: { kind: 'linear' } };

/** A unit's value at x: x − shift, or ReLU(x − shift) under ReLU. a₁ has shift 0, a₂ shift 1. */
export function unitValue(activation: Activation, shift: Fraction, x: Fraction): Fraction {
	const sum = subtractFractions(x, shift);
	return activation === 'relu' && sum.numerator < 0 ? whole(0) : sum;
}
/** Where each unit's weighted sum crosses 0: a₁ at 0, a₂ at 1. */
export const UNIT_SHIFTS: readonly [Fraction, Fraction] = [whole(0), whole(1)];

/** Everything validateLayersSetup reads; check-boards passes broken copies to see each rule fire. */
export interface LayersSetup {
	id: 'stack-layers';
	stops: readonly Fraction[];
	openingIndex: number;
	options: readonly PivotOption[];
	answer: PivotChoice;
	presets: Readonly<Record<string, TargetPreset>>;
	plane: PlaneView;
}

export const LAYERS_SETUP: LayersSetup = { id: 'stack-layers', stops: V_STOPS, openingIndex: V_OPENING_INDEX, options: PIVOT_OPTIONS, answer: PIVOT_ANSWER, presets: TARGET_PRESETS, plane: LAYERS_PLANE };

const inside = (value: Fraction, [low, high]: readonly [Fraction, Fraction]): boolean => compareFractions(value, low) >= 0 && compareFractions(value, high) <= 0;
const onView = (plane: PlaneView, [x, y]: Dot): boolean => inside(x, plane.view.x) && inside(y, plane.view.y);
const dotText = ([x, y]: Dot): string => `(${formatFraction(x)}, ${formatFraction(y)})`;
const passes = (activation: Activation, v: Fraction, [x, y]: Dot): boolean => compareFractions(evaluate(layerCurve(activation, v), x), y) === 0;

/**
 * Throws `FunctionCurve setup "stack-layers": <why>` when a v stop has no exact decimal, the opening isn't a stop,
 * the answer isn't an option or isn't on every line with no activation, a wrong option is, there are more than 4
 * presets, or a target dot or the output at x = 0, 1 or 2 (any v, either activation) leaves the view.
 */
export function validateLayersSetup(setup: LayersSetup = LAYERS_SETUP): void {
	const fail = (why: string): never => {
		throw new Error(`FunctionCurve setup "${setup.id}": ${why}`);
	};
	for (const v of setup.stops) {
		if (!terminatesWithin(v, EXACT_DECIMAL_PLACES)) fail(`the weight v = ${formatFraction(v)} has no exact decimal`);
	}
	if (!Number.isInteger(setup.openingIndex) || setup.openingIndex < 0 || setup.openingIndex >= setup.stops.length) fail('the board opens on a weight it does not offer');
	const answer = setup.options.find((option) => option.value === setup.answer);
	if (!answer) fail(`the answer "${setup.answer}" is not an option`);
	for (const option of setup.options) {
		const onEveryLine = setup.stops.every((v) => passes('none', v, option.at));
		if (option === answer && !onEveryLine) fail(`the answer ${dotText(option.at)} is not on every line with no activation`);
		if (option !== answer && onEveryLine) fail(`the option ${dotText(option.at)} is on every line too`);
	}
	const presets = Object.values(setup.presets);
	if (presets.length > MAX_PRESETS) fail(`it has ${presets.length} presets, more than ${MAX_PRESETS}`);
	for (const preset of presets) {
		for (const dot of preset.dots) if (!onView(setup.plane, dot)) fail(`preset "${preset.id}" has a target dot ${dotText(dot)} off the view`);
	}
	for (const activation of ACTIVATIONS) {
		for (const v of setup.stops) {
			for (const x of READ_XS) {
				const y = evaluate(layerCurve(activation, v), x);
				if (!onView(setup.plane, [x, y])) fail(`the output with ${activation} at v = ${formatFraction(v)} is ${formatFraction(y)} at x = ${formatFraction(x)}, off the view`);
			}
		}
	}
}

validateLayersSetup();
