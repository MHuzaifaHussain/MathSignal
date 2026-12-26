// The forecast family's one setup, honest-forecast: the grids of forecasts and chances, the three rules, the guess and
// each rule's plane. validateForecastSetup proves at import that the answer is the one best guess, that every point sits
// on its plane, that every exact number prints without rounding, and that the log curves agree with the numbers the board
// prints. Design and reasoning: decision 0036.
import { compareFractions, formatFraction, fraction, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import { terminatesWithin } from '../boardText.ts';
import { validateFloatFunction, type FloatFunction } from '../functionCurve/floatCurves.ts';
import { asFloat, viewNumbers } from '../functionCurve/model.ts';
import { EXACT_DECIMAL_PLACES } from '../functionCurve/numbers.ts';
import type { PlaneView } from '../functionCurve/planeModel.ts';
import type { LaterSetupId } from '../functionCurve/setups.ts';
import type { CheckMode } from '../guided/guided.ts';
import { LOG_AVERAGES, averageOf, chargeOf, hasAverage, logAverageId, slopeOf, type Rule } from './forecastModel.ts';

const f = fraction;
const wholeRange = (low: number, high: number): readonly number[] => Array.from({ length: high - low + 1 }, (_, offset) => low + offset);

/** The Forecast slider counts twentieths, 0 to 1. */
const FORECAST_STEPS = 20;
export const MAX_FORECAST_INDEX = FORECAST_STEPS;
export const forecastAt = (index: number): Fraction => f(index, FORECAST_STEPS);

/** The guess and the chance of rain count tenths: the guess 0 to 1, the chance 0.1 to 0.9. */
const TENTHS = 10;
export const guessAt = (index: number): Fraction => f(index, TENTHS);
export const chanceAt = (index: number): Fraction => f(index, TENTHS);
export const MIN_CHANCE_INDEX = 1;
export const MAX_CHANCE_INDEX = TENTHS - 1;

const FORECAST_INDICES = wholeRange(0, MAX_FORECAST_INDEX);

/** The forecasts a rule can charge: all 21, but for 0 and 1 under the log rule. */
export const forecastIndicesFor = (rule: Rule): readonly number[] => FORECAST_INDICES.filter((index) => hasAverage(rule, forecastAt(index)));

export interface ForecastGuess {
	/** Index range of the guess slider, in tenths. */
	maxIndex: number;
	openingIndex: number;
	answerIndex: number;
}

/** Everything validateForecastSetup reads; check-boards passes broken copies to see each rule fire. */
export interface ForecastSetup {
	id: LaterSetupId;
	checkMode: CheckMode;
	/** Every forecast and every chance of rain the board's numbers are checked at. */
	forecasts: readonly Fraction[];
	chances: readonly Fraction[];
	rules: readonly Rule[];
	/** The rule the question is about, the only one before Check. */
	openingRule: Rule;
	/** Tenths. */
	openingChanceIndex: number;
	/** The forecasts the reader can try before Check, in twentieths. */
	preCheckForecastIndices: readonly number[];
	openingForecastIndex: number;
	guess: ForecastGuess;
	planes: Readonly<Record<Rule, PlaneView>>;
}

/** Both planes run past 0 and 1, which leaves room for the axis numbers, in large text too, and for the point's label. */
const ACROSS = [f(-1, 5), f(23, 20)] as const;
const SHARED_PLANE = {
	xLines: 0.25,
	axisNames: { x: 'q', y: 'average' },
	yScale: { kind: 'linear' },
	// The curve falls through the place Mafs would write the y numbers in, so the family draws those itself. Grid steps
	// are quarters because the layout adds steps up as floats, and 0.2 would print "0.6000000000000001".
	numbered: { x: [0.25, 0.5, 0.75, 1], y: [] },
} as const satisfies Partial<PlaneView>;
/** One unit is as long across as up, so a slope of −0.4 looks like −0.4. */
const EXACT_PLANE: PlaneView = { ...SHARED_PLANE, view: { x: ACROSS, y: [f(-1, 4), f(11, 10)] }, equalScale: true, yLines: 0.25 };
/** The largest average the reader can reach is ≈ 2.7013, at a chance of 0.9 and a forecast of 0.05. */
const LOG_PLANE: PlaneView = { ...SHARED_PLANE, view: { x: ACROSS, y: [f(-7, 10), f(16, 5)] }, equalScale: false, yLines: 1 };

export const FORECAST_SETUP: ForecastSetup = {
	id: 'honest-forecast',
	checkMode: 'retry',
	forecasts: FORECAST_INDICES.map(forecastAt),
	chances: wholeRange(MIN_CHANCE_INDEX, MAX_CHANCE_INDEX).map(chanceAt),
	rules: ['absolute', 'squared', 'log'],
	openingRule: 'absolute',
	openingChanceIndex: 7,
	// 0.5, 0.6, 0.7 and 0.8: the averages fall by 0.04 a step, and the reader works out where that ends.
	preCheckForecastIndices: [10, 12, 14, 16],
	openingForecastIndex: 10,
	guess: { maxIndex: TENTHS, openingIndex: 5, answerIndex: TENTHS },
	planes: { absolute: EXACT_PLANE, squared: EXACT_PLANE, log: LOG_PLANE },
};

/** The log curves by id; check-boards passes broken ones to see them refused. */
export type ForecastCurves = Readonly<Record<string, FloatFunction<string>>>;

/** How closely a drawn log curve must agree with the model at every forecast. */
const MODEL_AGREEMENT = 1e-12;

type Fail = (why: string) => never;
const holds = (values: readonly Fraction[], wanted: Fraction): boolean => values.some((value) => compareFractions(value, wanted) === 0);

/** The guess opens off the answer, and the answer is the one guess whose average is the smallest. */
function validateGuess({ guess, openingRule, openingChanceIndex }: ForecastSetup, fail: Fail): void {
	const { maxIndex, openingIndex, answerIndex } = guess;
	const guesses = wholeRange(0, maxIndex);
	if (!guesses.includes(answerIndex)) fail('the answer is off its guess grid');
	if (!guesses.includes(openingIndex)) fail('the opening guess is off its guess grid');
	if (openingIndex === answerIndex) fail('the guess opens on the answer');
	// Equal reduced Fractions give equal floats, so a tie between exact averages is still a tie here.
	const averages = guesses.map((index) => asFloat(averageOf(openingRule, guessAt(index), chanceAt(openingChanceIndex))));
	const smallest = Math.min(...averages);
	const best = guesses.filter((index) => averages[index] === smallest);
	if (best.length !== 1 || best[0] !== answerIndex) fail(`the answer is not the one guess with the smallest average, ${best.map((index) => formatFraction(guessAt(index))).join(', ')}`);
}

/** The board opens on a rule it has and a chance on the grid, and offers no forecast before Check that gives the answer away. */
function validateOpening(setup: ForecastSetup, fail: Fail): void {
	const { chances, rules, openingRule, openingChanceIndex, preCheckForecastIndices, openingForecastIndex, guess } = setup;
	if (!rules.includes(openingRule)) fail(`the opening rule "${openingRule}" is not one of its rules`);
	if (!holds(chances, chanceAt(openingChanceIndex))) fail(`the opening chance ${formatFraction(chanceAt(openingChanceIndex))} is not one of its chances`);
	for (const index of preCheckForecastIndices) {
		if (!forecastIndicesFor(openingRule).includes(index)) fail(`the pre-Check forecast index ${index} is off the grid of forecasts`);
		if (compareFractions(forecastAt(index), guessAt(guess.answerIndex)) === 0) fail(`the answer ${formatFraction(forecastAt(index))} is offered as a forecast before Check`);
	}
	if (!preCheckForecastIndices.includes(openingForecastIndex)) fail('the board opens on a forecast it does not offer before Check');
}

const lengthOf = ([low, high]: readonly [Fraction, Fraction]): Fraction => subtractFractions(high, low);

/** On every rule, at every chance and forecast, the point lies on its plane and every exact number ends within 9 places. */
function validatePoints({ forecasts, chances, rules, planes }: ForecastSetup, fail: Fail): void {
	for (const rule of rules) {
		const { view, equalScale } = planes[rule];
		if (equalScale && compareFractions(lengthOf(view.x), lengthOf(view.y)) !== 0) fail(`the ${rule} plane has equal scales but isn't square`);
		const { x, y } = viewNumbers(view);
		for (const q of forecasts.filter((forecast) => hasAverage(rule, forecast))) {
			for (const p of chances) {
				const where = `at a forecast of ${formatFraction(q)} and a chance of ${formatFraction(p)}`;
				const average = averageOf(rule, q, p);
				const [across, up] = [toNumber(q), asFloat(average)];
				if (across < x[0] || across > x[1] || up < y[0] || up > y[1]) fail(`the ${rule} point ${where} is off its plane`);
				for (const number of [average, chargeOf(rule, q, 'rain'), chargeOf(rule, q, 'dry')]) {
					if (number.kind === 'exact' && !terminatesWithin(number.value, EXACT_DECIMAL_PLACES)) fail(`the ${rule} number ${formatFraction(number.value)} ${where} has no exact decimal`);
				}
			}
		}
	}
}

/** Each log curve agrees with its own slope, and at every forecast with the model, so the drawing and the readouts tell one story. */
function validateLogCurves({ forecasts, chances, openingChanceIndex }: ForecastSetup, curves: ForecastCurves, fail: Fail): void {
	const drawnForecasts = forecasts.filter((forecast) => hasAverage('log', forecast));
	const openingId = logAverageId(chanceAt(openingChanceIndex));
	if (!Object.hasOwn(curves, openingId)) fail(`has no log curve "${openingId}" for its opening chance`);
	for (const p of chances) {
		const curve = curves[logAverageId(p)];
		if (curve === undefined) continue;
		for (const q of drawnForecasts) {
			const drawn = curve.value(toNumber(q));
			const expected = asFloat(averageOf('log', q, p));
			if (!(Math.abs(drawn - expected) <= MODEL_AGREEMENT)) fail(`${curve.id}'s value at a forecast of ${formatFraction(q)} is ${drawn}, but the model gives ${expected}`);
			const exactSlope = curve.exactSlope(q);
			if (exactSlope === null || compareFractions(exactSlope, slopeOf('log', q, p)) !== 0) fail(`${curve.id}'s exact slope at a forecast of ${formatFraction(q)} is not the model's`);
		}
		validateFloatFunction(curve, drawnForecasts);
	}
}

/**
 * Throws `FunctionCurve setup "honest-forecast": <why>` when the guess, the opening, a plane or a number breaks one of the
 * rules above, or a log curve disagrees with the model. A curve that disagrees with its own slope throws
 * validateFloatFunction's error, which names the curve.
 */
export function validateForecastSetup(setup: ForecastSetup, curves: ForecastCurves = LOG_AVERAGES): void {
	const fail: Fail = (why) => {
		throw new Error(`FunctionCurve setup "${setup.id}": ${why}`);
	};
	validateOpening(setup, fail);
	validateGuess(setup, fail);
	validatePoints(setup, fail);
	validateLogCurves(setup, curves, fail);
}

validateForecastSetup(FORECAST_SETUP);
