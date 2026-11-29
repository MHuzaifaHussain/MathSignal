// The area family's setups. strips-to-area: four presets of a curve and an interval, each with its own view, the
// strip counts before and after Check, the guess grid and the opening. area-so-far: the hill shaded from 0 to a To
// stop, the one-shot choice and the lower panel's view. Every grid value is a Fraction, and validateAreaSetups and
// validateToSetup prove at import that the answers are right, every edge and stop prints as a grid position (rule 3)
// and everything drawn stays on its view. Design and reasoning: decision 0026 (spec "Setup strips-to-area", "Setup
// area-so-far").
import { compareFractions, formatFraction, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import { terminatesWithin } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { areaSoFar, stripRows, type StripRule } from './area.ts';
import { WEEK3_CATALOG, areaBetween, evaluate, slopeAt, type ExactFunction } from './functions.ts';
import { EXACT_DECIMAL_PLACES, MAX_POSITION_DENOMINATOR, exactNumber, numberLine, positionLine } from './numbers.ts';
import type { PlaneView } from './planeModel.ts';
import { CURVE_VIEWS, MAX_PRESETS } from './setups.ts';

const f = fraction;

export type AreaPresetId = 'hill' | 'whole-hill' | 'right-half' | 'bowl';

export interface AreaPreset {
	id: AreaPresetId;
	label: SpokenLine;
	curve: ExactFunction;
	/** What the board calls the curve: "The hill y = …", "The bowl y = x² …". */
	noun: string;
	from: Fraction;
	to: Fraction;
	plane: PlaneView;
}

/** Every strip count after Check; before Check only the first three. */
export const STRIP_COUNTS: readonly number[] = [1, 2, 4, 8, 16, 32, 64];
export const PRE_CHECK_STRIPS: readonly number[] = [1, 2, 4];
export const STRIP_RULES: readonly StripRule[] = ['left', 'right', 'middle'];

/** "Your area from 0 to 1": 0 to 0.75 in sixteenths, opening at 0; the answer is 5/16. */
export interface StripsGuess {
	readonly step: Fraction;
	readonly maxIndex: number;
	readonly openingIndex: number;
	readonly answerIndex: number;
}
export const STRIPS_GUESS: StripsGuess = { step: f(1, 16), maxIndex: 12, openingIndex: 0, answerIndex: 5 };
export const stripsGuessValue = (index: number, guess: StripsGuess = STRIPS_GUESS): Fraction => multiplyFractions(f(index, 1), guess.step);

/** Where the board opens and Reset returns: the hill, 4 strips, heights at left edges, a staircase under the curve. */
export interface StripsOpening {
	readonly preset: AreaPresetId;
	readonly stripIndex: number;
	readonly rule: StripRule;
}
export const STRIPS_OPENING: StripsOpening = { preset: 'hill', stripIndex: STRIP_COUNTS.indexOf(4), rule: 'left' };

// ---- Views ----
// The spec's hill view, [−0.25, 2.25] × [−0.15, 1.05], with its top moved to 1.1 (rulings 15 and 18): at 1.05 the
// y number 1 sits about 11px under the top of a 270px plane, short of its 9.9px of ink and the 4px margin. No strip
// top or area reaches past the hill's 8/9, so no state reads differently. Bowl keeps the derivatives board's square
// view object, unchanged.
const LINEAR = { kind: 'linear' } as const;
const HILL_PLANE: PlaneView = { view: { x: [f(-1, 4), f(9, 4)], y: [f(-3, 20), f(11, 10)] }, equalScale: false, xLines: 0.5, yLines: 0.25, axisNames: null, yScale: LINEAR };
const BOWL_PLANE: PlaneView = { view: CURVE_VIEWS.square.view, equalScale: true, xLines: 1, yLines: 1, axisNames: null, yScale: LINEAR };

const HILL = WEEK3_CATALOG['beta-hill'];

export const AREA_PRESETS: Readonly<Record<AreaPresetId, AreaPreset>> = {
	hill: { id: 'hill', label: { visible: 'Hill: 0 to 1', spoken: 'Hill: 0 to 1' }, curve: HILL, noun: 'hill', from: f(0, 1), to: f(1, 1), plane: HILL_PLANE },
	'whole-hill': { id: 'whole-hill', label: { visible: 'Whole hill: 0 to 2', spoken: 'Whole hill: 0 to 2' }, curve: HILL, noun: 'hill', from: f(0, 1), to: f(2, 1), plane: HILL_PLANE },
	'right-half': { id: 'right-half', label: { visible: 'Right half: 1 to 2', spoken: 'Right half: 1 to 2' }, curve: HILL, noun: 'hill', from: f(1, 1), to: f(2, 1), plane: HILL_PLANE },
	bowl: {
		id: 'bowl',
		label: { visible: 'Bowl: x² from 0 to 2', spoken: 'Bowl: x squared from 0 to 2' },
		curve: WEEK3_CATALOG['bowl-area'],
		noun: 'bowl',
		from: f(0, 1),
		to: f(2, 1),
		plane: BOWL_PLANE,
	},
};

/** Everything validateAreaSetups reads; check-boards passes broken copies to see each rule fire. */
export interface StripsSetup {
	id: 'strips-to-area';
	presets: Readonly<Record<string, AreaPreset>>;
	guess: StripsGuess;
	counts: readonly number[];
	/** The counts offered before Check. */
	preCheckCounts: readonly number[];
	opening: StripsOpening;
	/** The preset the guess asks about. */
	questionPreset: AreaPresetId;
}

export const STRIPS_SETUP: StripsSetup = { id: 'strips-to-area', presets: AREA_PRESETS, guess: STRIPS_GUESS, counts: STRIP_COUNTS, preCheckCounts: PRE_CHECK_STRIPS, opening: STRIPS_OPENING, questionPreset: STRIPS_OPENING.preset };

const isPosition = (value: Fraction): boolean => terminatesWithin(value, EXACT_DECIMAL_PLACES) || value.denominator <= MAX_POSITION_DENOMINATOR;

function validatePreset(setup: StripsSetup, preset: AreaPreset, fail: (why: string) => never): void {
	const { view } = preset.plane;
	const width = subtractFractions(view.x[1], view.x[0]);
	const height = subtractFractions(view.y[1], view.y[0]);
	if (preset.plane.equalScale && compareFractions(width, height) !== 0) fail(`preset "${preset.id}" has an equal-scale view that isn't square`);
	for (const n of setup.counts) {
		for (const rule of STRIP_RULES) {
			const rows = stripRows(preset.curve, preset.from, preset.to, n, rule);
			for (const edge of [rows[0].from, ...rows.map((row) => row.to)]) {
				if (!isPosition(edge)) fail(`preset "${preset.id}" has a strip edge ${formatFraction(edge)} that breaks rule 3`);
			}
			const stripWidth = subtractFractions(rows[0].to, rows[0].from);
			if (!isPosition(stripWidth)) fail(`preset "${preset.id}" has a strip width ${formatFraction(stripWidth)} that breaks rule 3`);
			for (const row of rows) {
				if (compareFractions(row.height, view.y[1]) > 0 || compareFractions(row.height, view.y[0]) < 0) {
					fail(`preset "${preset.id}" has a strip top at ${numberLine(exactNumber(row.height)).visible} that leaves the view`);
				}
			}
		}
	}
	if (toNumber(preset.from) < toNumber(view.x[0]) || toNumber(preset.to) > toNumber(view.x[1])) fail(`preset "${preset.id}" has an interval off its view`);
}

/**
 * Throws `FunctionCurve setup "<id>": <why>` when the answer is off its grid, isn't the question preset's area or is
 * the opening guess; when a setup has more than 4 presets; when an equal-scale view isn't square; when a strip edge or
 * width breaks rule 3; or when a strip top leaves the view.
 */
export function validateAreaSetups(setups: readonly StripsSetup[] = [STRIPS_SETUP]): void {
	for (const setup of setups) {
		const fail = (why: string): never => {
			throw new Error(`FunctionCurve setup "${setup.id}": ${why}`);
		};
		const { guess } = setup;
		if (!Number.isInteger(guess.answerIndex) || guess.answerIndex < 0 || guess.answerIndex > guess.maxIndex) fail('the answer is off its guess grid');
		const question = setup.presets[setup.questionPreset];
		const exact = areaBetween(question.curve, question.from, question.to);
		const answer = stripsGuessValue(guess.answerIndex, guess);
		if (compareFractions(answer, exact) !== 0) fail(`the answer ${positionLine(answer).visible} is not the area ${numberLine(exactNumber(exact)).visible}`);
		if (guess.openingIndex === guess.answerIndex) fail('the guess opens on the answer');
		for (let index = 0; index <= guess.maxIndex; index += 1) {
			if (!terminatesWithin(stripsGuessValue(index, guess), EXACT_DECIMAL_PLACES)) fail(`the guess value ${index} has no exact decimal`);
		}
		const presets = Object.values(setup.presets);
		if (presets.length > MAX_PRESETS) fail(`it has ${presets.length} presets, more than ${MAX_PRESETS}`);
		for (const preset of presets) validatePreset(setup, preset, fail);
		if (!setup.preCheckCounts.every((n) => setup.counts.includes(n))) fail('a strip count offered before Check is missing after it');
		if (!setup.preCheckCounts.includes(setup.counts[setup.opening.stripIndex])) fail('the board opens on strips it does not offer before Check');
	}
}

validateAreaSetups();

// ---- area-so-far ----

/** Every To stop after Check; before Check only 0, 0.5 and 1 (indices on TO_STOPS). 4/3 is the hill's top. */
export const TO_STOPS: readonly Fraction[] = [f(0, 1), f(1, 2), f(1, 1), f(4, 3), f(3, 2), f(2, 1)];
export const PRE_CHECK_TO: readonly number[] = [0, 1, 2];
/** The board opens shaded from 0 to 0.5, as the spec's board label shows. */
export const TO_OPENING_INDEX = 1;
/** The step line looks back this far, so it appears at the half stops only. */
export const TO_STEP = f(1, 2);

export type FastestChoice = 'near-0' | 'top' | 'near-2';
export const FASTEST_CHOICES: readonly FastestChoice[] = ['near-0', 'top', 'near-2'];
export const FASTEST_ANSWER: FastestChoice = 'top';

/**
 * The hill view with its right edge moved from 2.25 to 2.15 (rulings 15 and 18): at 2.25 the tick at the hill's top,
 * 4/3, reaches 0.25px into the box of the x number 1.5 on a 270px plane; at 2.15 it clears it by 0.5px, and the number
 * 2 still fits with the 4px margin. The hill is flat past 2, so nothing reads differently.
 */
const TO_PLANE: PlaneView = { ...HILL_PLANE, view: { x: [HILL_PLANE.view.x[0], f(43, 20)], y: HILL_PLANE.view.y } };

/** The hill area-so-far shades from 0, on its own view; its top is where the slope is 0 inside. */
export const TO_PRESET: AreaPreset = { ...AREA_PRESETS.hill, plane: TO_PLANE };
export const HILL_TOP: Fraction = f(4, 3);
/** The hill's own ends, where it starts and stops: the Whole hill preset's interval. */
export const HILL_ENDS: readonly [Fraction, Fraction] = [AREA_PRESETS['whole-hill'].from, AREA_PRESETS['whole-hill'].to];

/**
 * The lower panel's view: the plane's x range, and the area so far's 0 to 1 with room for the value dot. Its one
 * number, 1, sits left of the y-axis, so the name "area so far" can hang right of the axis from the top edge.
 */
export const PANEL_PLANE: PlaneView = { view: { x: TO_PLANE.view.x, y: [f(-1, 4), f(5, 4)] }, equalScale: false, xLines: 0.5, yLines: 0.5, axisNames: null, yScale: LINEAR };
export const PANEL_NUMBERS: readonly { value: number; onLeft: boolean }[] = [{ value: 1, onLeft: true }];

export interface ToSetup {
	id: 'area-so-far';
	preset: AreaPreset;
	stops: readonly Fraction[];
	preCheck: readonly number[];
	openingIndex: number;
	top: Fraction;
	panel: PlaneView;
}

export const TO_SETUP: ToSetup = { id: 'area-so-far', preset: TO_PRESET, stops: TO_STOPS, preCheck: PRE_CHECK_TO, openingIndex: TO_OPENING_INDEX, top: HILL_TOP, panel: PANEL_PLANE };

const insideView = (value: Fraction, [low, high]: readonly [Fraction, Fraction]): boolean => compareFractions(value, low) >= 0 && compareFractions(value, high) <= 0;

/**
 * Throws `FunctionCurve setup "area-so-far": <why>` when a stop breaks rule 3, the stops don't rise inside the hill's
 * ends, the pre-Check stops or the opening aren't stops, the top isn't a stop with slope 0 and the tallest height,
 * or the area so far leaves the lower panel.
 */
export function validateToSetup(setup: ToSetup = TO_SETUP): void {
	const fail = (why: string): never => {
		throw new Error(`FunctionCurve setup "${setup.id}": ${why}`);
	};
	const { curve, plane } = setup.preset;
	for (const stop of setup.stops) {
		if (!isPosition(stop)) fail(`the To stop ${formatFraction(stop)} breaks rule 3`);
		if (!insideView(stop, [HILL_ENDS[0], HILL_ENDS[1]]) || !insideView(stop, plane.view.x)) fail(`the To stop ${formatFraction(stop)} is off the hill`);
		if (!insideView(areaSoFar(curve, stop), setup.panel.view.y)) fail(`the area so far at ${formatFraction(stop)} leaves the lower panel`);
	}
	if (!setup.stops.every((stop, index) => index === 0 || compareFractions(setup.stops[index - 1], stop) < 0)) fail('the To stops do not rise');
	if (!setup.preCheck.every((index) => Number.isInteger(index) && index >= 0 && index < setup.stops.length)) fail('a To stop before Check is not a stop');
	if (!setup.preCheck.includes(setup.openingIndex)) fail('the board opens on a To stop it does not offer before Check');
	if (!setup.stops.some((stop) => compareFractions(stop, setup.top) === 0)) fail('the top is not a To stop');
	const slope = slopeAt(curve, setup.top);
	if (slope.kind !== 'exact' || slope.value.numerator !== 0) fail(`the hill is not flat at its top ${formatFraction(setup.top)}`);
	const tallest = evaluate(curve, setup.top);
	if (setup.stops.some((stop) => compareFractions(evaluate(curve, stop), tallest) > 0)) fail('a To stop is taller than the top');
}

validateToSetup();
