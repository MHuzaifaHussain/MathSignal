// The logit family's one setup, sigmoid-logit: a sigmoid read by a probability. The guess grid, the stages, the outcomes
// and each stage's plane; the probability ladder comes from logitModel.ts and the rulers from the ruler family.
// validateLogitSetup proves at import that the answer is the one guess the rulers close in on, that every point and
// ruler end sits on its plane (so no edge sentence exists), and that the curves the planes draw agree with the numbers
// the board prints. Design and reasoning: decision 0034.
import { absoluteFraction, compareFractions, formatFraction, fraction, multiplyFractions, toNumber, type Fraction } from '../boardMath.ts';
import { FLOAT_CATALOG, LOGIT_FAMILY_CURVES, validateFloatFunction, type FloatFunction, type LogitCurveId } from '../functionCurve/floatCurves.ts';
import { asFloat, viewNumbers } from '../functionCurve/model.ts';
import { isPrintablePosition, type BoardNumber } from '../functionCurve/numbers.ts';
import type { PlaneView, YScale } from '../functionCurve/planeModel.ts';
import { H_LADDER, OPENING_H_INDEX, PRE_CHECK_H_INDICES, type LogitSetupId } from '../functionCurve/setups.ts';
import type { CheckMode } from '../guided/guided.ts';
import { PROBABILITY_LADDER, QUESTION_P_INDEX, lossOf, lossSlopeOf, sigmoidRuler, sigmoidSlopeOf, zOf, type LogitOutcome } from './logitModel.ts';

/** Exported here for callers that read the setup's grids; they live beside the model that reads them. */
export { PROBABILITY_LADDER, QUESTION_P_INDEX } from './logitModel.ts';

const f = fraction;

export type LogitStage = 'ruler' | 'tangent' | 'logit' | 'loss';

/** The guess slider counts sixteenths, 0 to 0.5; it opens on 0 and the answer is 3/16 = 0.1875. */
export const GUESS_STEP = f(1, 16);
export const ANSWER_INDEX = 3;
/** 0.25, the sigmoid's slope at z = 0: the wrong answer to expect, which gets a miss sentence of its own. */
export const MISS_HINT_INDEX = 4;

export interface LogitGuess {
	step: Fraction;
	/** Index range of the guess slider; the value is index × step. */
	maxIndex: number;
	openingIndex: number;
	answerIndex: number;
	missHintIndex: number;
}

/** The guess slider's value at an index. */
export const logitGuessValue = (index: number, step: Fraction = GUESS_STEP): Fraction => multiplyFractions(f(index, 1), step);

const LINEAR: YScale = { kind: 'linear' };
const range = (low: Fraction, high: Fraction) => [low, high] as const;
/** z to ±6: at p = 0.01 and 0.99 a ruler of length 1 reaches ±5.5951. */
const Z_RANGE = range(f(-6, 1), f(6, 1));

/** sigmoid(z), on the Ruler and Tangent stages. */
const SIGMOID_PLANE: PlaneView = {
	view: { x: Z_RANGE, y: range(f(-1, 4), f(5, 4)) },
	equalScale: false,
	xLines: 2,
	yLines: 0.5,
	axisNames: { x: 'z', y: 'p' },
	yScale: LINEAR,
};
/**
 * logit(p), with the letters swapped: p across, z up. Mafs numbers nothing, because the family draws every number on
 * this plane itself. The view runs past 0 and 1 to make room for them; the curve has no value there, so its mark needs a
 * domain strictly inside (0, 1).
 */
const LOGIT_PLANE: PlaneView = {
	view: { x: range(f(-1, 5), f(11, 10)), y: range(f(-21, 4), f(21, 4)) },
	equalScale: false,
	xLines: 0.25,
	yLines: 2,
	axisNames: { x: 'p', y: 'z' },
	yScale: LINEAR,
	numbered: { x: [], y: [] },
};
/** The loss along z. It never goes below 0; the room under the axis is what the z numbers need on a 320px page with a 24px font. */
const LOSS_PLANE: PlaneView = {
	view: { x: Z_RANGE, y: range(f(-3, 2), f(13, 2)) },
	equalScale: false,
	xLines: 2,
	yLines: 2,
	axisNames: { x: 'z', y: 'loss' },
	yScale: LINEAR,
};

/** Everything validateLogitSetup reads; check-boards passes broken copies to see each rule fire. */
export interface LogitSetup {
	id: LogitSetupId;
	checkMode: CheckMode;
	probabilities: readonly Fraction[];
	questionPIndex: number;
	hLadder: readonly Fraction[];
	preCheckHIndices: readonly number[];
	openingHIndex: number;
	guess: LogitGuess;
	stages: readonly LogitStage[];
	waitsForCheck: readonly LogitStage[];
	openingStage: LogitStage;
	outcomes: readonly LogitOutcome[];
	openingOutcome: LogitOutcome;
	planes: Readonly<Record<LogitStage, PlaneView>>;
}

export const LOGIT_SETUP: LogitSetup = {
	id: 'sigmoid-logit',
	checkMode: 'retry',
	probabilities: PROBABILITY_LADDER,
	questionPIndex: QUESTION_P_INDEX,
	hLadder: H_LADDER,
	preCheckHIndices: PRE_CHECK_H_INDICES,
	openingHIndex: OPENING_H_INDEX,
	guess: { step: GUESS_STEP, maxIndex: 8, openingIndex: 0, answerIndex: ANSWER_INDEX, missHintIndex: MISS_HINT_INDEX },
	stages: ['ruler', 'tangent', 'logit', 'loss'],
	waitsForCheck: ['tangent', 'logit', 'loss'],
	openingStage: 'ruler',
	outcomes: [1, 0],
	openingOutcome: 1,
	planes: { ruler: SIGMOID_PLANE, tangent: SIGMOID_PLANE, logit: LOGIT_PLANE, loss: LOSS_PLANE },
};

/** The curves the four planes draw; check-boards passes broken ones to see them refused. */
export interface LogitCurves extends Readonly<Record<LogitCurveId, FloatFunction<LogitCurveId>>> {
	sigmoid: FloatFunction;
}
const LOGIT_CURVES: LogitCurves = { sigmoid: FLOAT_CATALOG.sigmoid, ...LOGIT_FAMILY_CURVES };

const ZERO = f(0, 1);
const HALF = f(1, 2);
const ONE = f(1, 1);
/** The length of the shortest ruler offered before Check. */
const SHORTEST_PRE_CHECK_H = f(1, 4);
/** That ruler on each side of the point: both are offered, and the answer is the one guess between their slopes. */
const SHORTEST_PRE_CHECK_RULERS: readonly Fraction[] = [SHORTEST_PRE_CHECK_H, multiplyFractions(f(-1, 1), SHORTEST_PRE_CHECK_H)];
/** How closely a drawn curve must agree with the model at every p. */
const MODEL_AGREEMENT = 1e-12;
/** The logit is so curved near p = 0 and 1 that the default difference step would refuse its correct slope. */
const LOGIT_SLOPE_CHECK_STEP = 1e-7;
/** z = −6 to 6 in halves, the Loss plane's width, where the two losses are checked. */
const LOSS_CHECK_GRID: readonly Fraction[] = Array.from({ length: 25 }, (_, index) => f(index - 12, 2));

type Fail = (why: string) => never;

/** Every p lies strictly between 0 and 1 (so its odds are whole numbers), rises and prints exactly; the question is one of them. */
function validateProbabilities({ probabilities, questionPIndex }: LogitSetup, fail: Fail): void {
	probabilities.forEach((p, index) => {
		const name = `p = ${formatFraction(p)}`;
		if (compareFractions(p, ZERO) <= 0 || compareFractions(p, ONE) >= 0) fail(`${name} is not strictly between 0 and 1`);
		if (!isPrintablePosition(p)) fail(`${name} does not print as an exact position`);
		if (index > 0 && compareFractions(p, probabilities[index - 1]) <= 0) fail(`the probabilities are not strictly increasing at ${name}`);
	});
	if (probabilities[questionPIndex] === undefined) fail('the question point is off the probability ladder');
}

/** No ruler has length 0; before Check none is shorter than 0.25, both of that length are offered, and so is the opening one. */
function validateRulers({ hLadder, preCheckHIndices, openingHIndex }: LogitSetup, fail: Fail): void {
	if (hLadder.some((h) => h.numerator === 0)) fail('the ruler ladder holds h = 0');
	for (const index of preCheckHIndices) {
		const h = hLadder[index];
		if (h === undefined) fail(`pre-Check index ${index} is not on the ruler ladder`);
		if (compareFractions(absoluteFraction(h), SHORTEST_PRE_CHECK_H) < 0) fail(`the pre-Check ladder holds h = ${formatFraction(h)}, shorter than 0.25`);
	}
	for (const shortest of SHORTEST_PRE_CHECK_RULERS) {
		if (!preCheckHIndices.some((index) => compareFractions(hLadder[index], shortest) === 0)) fail(`the ruler h = ${formatFraction(shortest)} is not offered before Check`);
	}
	if (!preCheckHIndices.includes(openingHIndex)) fail('the board opens on a ruler it does not offer before Check');
}

/** The answer is the sigmoid's exact slope at the question point and the only guess the shortest pre-Check rulers leave. */
function validateGuess(setup: LogitSetup, fail: Fail): void {
	const { step, maxIndex, openingIndex, answerIndex, missHintIndex } = setup.guess;
	const onGrid = (index: number) => Number.isInteger(index) && index >= 0 && index <= maxIndex;
	if (!onGrid(answerIndex)) fail('the answer is off its guess grid');
	if (!onGrid(openingIndex)) fail('the opening guess is off its guess grid');
	if (!onGrid(missHintIndex)) fail('the miss hint is off its guess grid');
	if (openingIndex === answerIndex) fail('the guess opens on the answer');
	const question = setup.probabilities[setup.questionPIndex];
	const sideSlopes = SHORTEST_PRE_CHECK_RULERS.map((h) => asFloat(sigmoidRuler(question, h).slope));
	const between = Array.from({ length: maxIndex + 1 }, (_, index) => index).filter((index) => {
		const guess = toNumber(logitGuessValue(index, step));
		return guess > Math.min(...sideSlopes) && guess < Math.max(...sideSlopes);
	});
	if (between.length !== 1 || between[0] !== answerIndex) fail('the answer is not the only guess between the slopes of the ±0.25 rulers');
	const isSlopeAt = (guess: Fraction, p: Fraction) => compareFractions(guess, exactSlopeOf(p)) === 0;
	const answer = logitGuessValue(answerIndex, step);
	if (!isSlopeAt(answer, question)) fail(`the answer ${formatFraction(answer)} is not the sigmoid's slope ${formatFraction(exactSlopeOf(question))}`);
	const missHint = logitGuessValue(missHintIndex, step);
	if (!isSlopeAt(missHint, HALF)) fail(`the miss hint ${formatFraction(missHint)} is not the sigmoid's slope at p = 1/2`);
}

/** The board opens on a stage and an outcome it has, and on a stage it offers before Check. */
function validateOpening({ stages, waitsForCheck, openingStage, outcomes, openingOutcome }: LogitSetup, fail: Fail): void {
	if (!stages.includes(openingStage)) fail(`the opening stage "${openingStage}" is not one of its stages`);
	if (waitsForCheck.includes(openingStage)) fail('the opening stage waits for Check');
	if (!outcomes.includes(openingOutcome)) fail(`the opening outcome y = ${openingOutcome} is not one of its outcomes`);
}

/** The sigmoid's slope as a Fraction; the model always gives it exactly. */
function exactSlopeOf(p: Fraction): Fraction {
	const slope = sigmoidSlopeOf(p);
	if (slope.kind !== 'exact') throw new Error(`logitSetups: the sigmoid's slope at p = ${formatFraction(p)} is not exact`);
	return slope.value;
}

/** Every point, and every ruler end, lies on its stage's plane, so no label or sentence has to speak of the edge. */
function validatePlanes({ probabilities, hLadder, outcomes, planes }: LogitSetup, fail: Fail): void {
	const onPlane = (stage: LogitStage, across: number, up: number): boolean => {
		const { x, y } = viewNumbers(planes[stage].view);
		return across >= x[0] && across <= x[1] && up >= y[0] && up <= y[1];
	};
	for (const p of probabilities) {
		const name = `p = ${formatFraction(p)}`;
		const height = toNumber(p);
		const z = asFloat(zOf(p));
		for (const stage of ['ruler', 'tangent'] as const) {
			if (!onPlane(stage, z, height)) fail(`the point at ${name} is off the ${stage} plane`);
			for (const h of hLadder) {
				const ruler = sigmoidRuler(p, h);
				if (!onPlane(stage, asFloat(ruler.end), height + asFloat(ruler.rise))) fail(`the ruler from ${name} with h = ${formatFraction(h)} ends off the ${stage} plane`);
			}
		}
		if (!onPlane('logit', height, z)) fail(`the point at ${name} is off the logit plane`);
		for (const y of outcomes) if (!onPlane('loss', z, asFloat(lossOf(p, y)))) fail(`the point at ${name} with y = ${y} is off the loss plane`);
	}
}

/**
 * Each curve agrees with its own slope function, and at every p with the model, so the drawing and the readouts never
 * tell two stories. It runs here and not in floatCurves.ts, so no other island's page pays for it.
 */
function validateCurves({ probabilities }: LogitSetup, curves: LogitCurves, fail: Fail): void {
	validateFloatFunction(curves.logit, probabilities, LOGIT_SLOPE_CHECK_STEP);
	validateFloatFunction(curves['bce-positive'], LOSS_CHECK_GRID);
	validateFloatFunction(curves['bce-negative'], LOSS_CHECK_GRID);
	for (const p of probabilities) {
		const agree = (id: string, quantity: 'value' | 'slope', drawn: number, printed: BoardNumber) => {
			const expected = asFloat(printed);
			if (!(Math.abs(drawn - expected) <= MODEL_AGREEMENT)) fail(`${id}'s ${quantity} at p = ${formatFraction(p)} is ${drawn}, but the model gives ${expected}`);
		};
		const z = zOf(p);
		const at = asFloat(z);
		agree('sigmoid', 'value', curves.sigmoid.value(at), { kind: 'exact', value: p });
		agree('sigmoid', 'slope', curves.sigmoid.slope(at), sigmoidSlopeOf(p));
		agree('logit', 'value', curves.logit.value(toNumber(p)), z);
		for (const [id, y] of [['bce-positive', 1], ['bce-negative', 0]] as const) {
			agree(id, 'value', curves[id].value(at), lossOf(p, y));
			agree(id, 'slope', curves[id].slope(at), lossSlopeOf(p, y));
		}
	}
}

/**
 * Throws `FunctionCurve setup "sigmoid-logit": <why>` when a grid, the guess, the opening or a plane breaks one of the
 * rules above, or a curve disagrees with the model; a curve that disagrees with its own slope throws
 * validateFloatFunction's error, which names the curve.
 */
export function validateLogitSetup(setup: LogitSetup, curves: LogitCurves = LOGIT_CURVES): void {
	const fail: Fail = (why) => {
		throw new Error(`FunctionCurve setup "${setup.id}": ${why}`);
	};
	validateProbabilities(setup, fail);
	validateRulers(setup, fail);
	validateGuess(setup, fail);
	validateOpening(setup, fail);
	validatePlanes(setup, fail);
	validateCurves(setup, curves, fail);
}

validateLogitSetup(LOGIT_SETUP);
