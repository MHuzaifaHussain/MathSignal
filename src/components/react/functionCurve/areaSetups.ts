// The area family's setup strips-to-area: four presets of a curve and an interval, each with its own view, the strip
// counts before and after Check, the guess grid and the opening. Every grid value is a Fraction, and
// validateAreaSetups proves at import that the answer is the hill's area, every strip edge and width prints as a grid
// position (rule 3) and every strip top stays on its view. Design and reasoning: decision 0026 (spec "Setup
// strips-to-area").
import { compareFractions, formatFraction, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import { terminatesWithin } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { stripRows, type StripRule } from './area.ts';
import { WEEK3_CATALOG, areaBetween, type ExactFunction } from './functions.ts';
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
