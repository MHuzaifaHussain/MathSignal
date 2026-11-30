// The jar family's one setup, doubling-jar: a jar of candies that doubles every night (2ˣ), with Tenfold (10ˣ) and
// Base e (eˣ) after Check. The nights, the Target ladder, the guess grid, the opening and each stage's view. Every
// grid value is a Fraction, and validateJarSetup proves at import that the answer is right and off the opening, that
// every point a reachable state draws sits on its stage's view (a point has no edge sentence), and that each jar curve
// agrees with its slope at every night or target it reaches. Design and reasoning: decision 0026 (spec "Setup
// doubling-jar"). This family lives outside functionCurve/ because the frozen file scan there bans a word the
// jar's spec used; the board says "candies" (ruling 14).
import { compareFractions, fraction, toNumber, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { FLOAT_CATALOG, validateFloatFunction, type FloatCurveId, type FloatFunction } from '../functionCurve/floatCurves.ts';
import { asFloat, curveValue } from '../functionCurve/model.ts';
import { logY, type PlaneView, type YScale } from '../functionCurve/planeModel.ts';
import { MAX_PRESETS } from '../functionCurve/setups.ts';

const f = fraction;

export type JarPresetId = 'doubling' | 'tenfold' | 'base-e';
export type JarStage = 'jar' | 'backward' | 'log-scale';

/** A night is a whole or half night: a night index counts half nights, so index 19 is night 9.5. */
export const NIGHT_STEP: Fraction = f(1, 2);
export const nightValue = (nightIndex: number): Fraction => f(nightIndex, 2);
/** Before Check: whole nights 0 to 6 (indices 0, 2, …, 12); the board opens on night 0. */
export const PRE_CHECK_NIGHT_INDICES: readonly number[] = [0, 2, 4, 6, 8, 10, 12];
export const NIGHT_OPENING_INDEX = 0;

/** The Target ladder of Backward, in candies; it opens on 1,000. */
export const TARGETS: readonly number[] = [1, 2, 8, 64, 100, 1000];
export const TARGET_OPENING_INDEX = 5;
/** Backward's small targets sit on or beside the y-axis of a candies axis that runs past 1,000: no point label. */
export const UNLABELED_TARGETS: readonly number[] = [1, 2, 8];

/** "First night with at least 1,000 candies": whole nights 7 to 20, opening on 7; the answer is night 10. */
export interface JarGuess {
	readonly nights: readonly number[];
	readonly openingIndex: number;
	readonly answerIndex: number;
	/** The count the guess asks the jar to reach. */
	readonly goal: number;
}
export const GUESS_NIGHTS: readonly number[] = Array.from({ length: 14 }, (_, index) => 7 + index);
export const JAR_GUESS: JarGuess = { nights: GUESS_NIGHTS, openingIndex: 0, answerIndex: GUESS_NIGHTS.indexOf(10), goal: 1000 };

export interface JarPreset {
	id: JarPresetId;
	label: SpokenLine;
	/** The jar's curve (2ˣ, 10ˣ, eˣ) and Backward's curve, the same curve read backward (log₂, log₁₀, log). */
	curve: FloatCurveId;
	backCurve: FloatCurveId;
	base: number;
	/** How the jar grows each night, in the board label: "doubling", "growing tenfold", "growing by e". */
	growth: string;
	/** The name of a step, one and many ("doubling", "doublings"); Base e has none. */
	step: { one: string; many: string } | null;
	/** What Backward reads off: "doublings", "tenfolds", "log". */
	backNoun: string;
	/** The log as written and spoken before a target: "log₂" / "log base 2 of". */
	logName: SpokenLine;
	/** The highest night index after Check, and the night a press of this preset puts the jar on. */
	maxNightIndex: number;
	pinnedNightIndex: number;
	jarPlane: PlaneView;
	backwardPlane: PlaneView;
	/** The Log scale stage's plane; null where Log scale is not offered (ruling 8: Base e). */
	logPlane: PlaneView | null;
}

const LINEAR: YScale = { kind: 'linear' };
const JAR_NAMES = { x: 'night', y: 'candies' } as const;
const view = (x: readonly [Fraction, Fraction], y: readonly [Fraction, Fraction]) => ({ x, y });

// ---- Views ----
// The spec's views with edges moved (rulings 15 and 18). Below the x-axis an x number needs about 26px of a 270px
// plane, so the lower edges drop: before Check −5 to −8.5, Jar −200 to −500 (Base e −100 to −250), Backward Doubling
// −1 to −1.5. The right edges move so the last x number fits (Doubling nights 12.5 to 13) and so the axis names keep
// clear of the reading lines at the last night or the 1,000 target: before Check 7 to 7.5 and the top 70 to 75;
// Backward 1,140 to 1,400, with its tops at 12 (Doubling) and 8 (Base e). As the spec's Views table has it, Jar and Log
// scale after Check name no axes. No point leaves its view and no sentence changes.

/** Before Check: nights 0 to 6 and up to 75 candies, so 1,000 is far above the top. */
export const PRE_CHECK_PLANE: PlaneView = { view: view([f(-1, 2), f(15, 2)], [f(-17, 2), f(75, 1)]), equalScale: false, xLines: 1, yLines: 10, axisNames: JAR_NAMES, yScale: LINEAR };

/**
 * Backward's candies are numbered every 500: at 200 apart, "1,000" and "1,200" ran into each other on a 270px plane.
 * 500 keeps the goal 1,000 numbered.
 */
const BACKWARD_X_LINES = 500;

const backwardPlane = (y: readonly [Fraction, Fraction], yLines: number, name: string): PlaneView => ({
	view: view([f(-60, 1), f(1400, 1)], y),
	equalScale: false,
	xLines: BACKWARD_X_LINES,
	yLines,
	axisNames: { x: 'candies', y: name },
	yScale: LINEAR,
});

/** A log plane: log_b of the candies on a linear view, a gridline at every power of the base (yLines 1). */
const logPlane = (x: readonly [Fraction, Fraction], xLines: number, y: readonly [Fraction, Fraction], base: number, gridlines: readonly number[], labeled: readonly number[]): PlaneView => ({
	view: view(x, y),
	equalScale: false,
	xLines,
	yLines: 1,
	axisNames: null,
	yScale: { kind: 'log', base, gridlines, labeled },
});

const POWERS_OF_TWO = Array.from({ length: 13 }, (_, k) => 2 ** k);
const DOUBLING_X = [f(-1, 2), f(13, 1)] as const;
const TENFOLD_X = [f(-1, 4), f(15, 4)] as const;

export const JAR_PRESETS: Readonly<Record<JarPresetId, JarPreset>> = {
	doubling: {
		id: 'doubling',
		label: { visible: 'Doubling: 2ˣ', spoken: 'Doubling: 2 to the x' },
		curve: 'pow2',
		backCurve: 'log2',
		base: 2,
		growth: 'doubling',
		step: { one: 'doubling', many: 'doublings' },
		backNoun: 'doublings',
		logName: { visible: 'log₂', spoken: 'log base 2 of' },
		maxNightIndex: 24,
		pinnedNightIndex: 20,
		jarPlane: { view: view(DOUBLING_X, [f(-500, 1), f(4400, 1)]), equalScale: false, xLines: 2, yLines: 1000, axisNames: null, yScale: LINEAR },
		backwardPlane: backwardPlane([f(-3, 2), f(12, 1)], 2, 'doublings'),
		// The spec's log₂ view [−1, 12.75] with the bottom at −1.5: at −1 the gridline label "1" had no clear spot on a
		// 270px plane with 2ˣ drawn (Task 6), and the x numbers no room below the axis.
		logPlane: logPlane(DOUBLING_X, 2, [f(-3, 2), f(51, 4)], 2, POWERS_OF_TWO, [1, 4, 16, 64, 256, 1024, 4096]),
	},
	tenfold: {
		id: 'tenfold',
		label: { visible: 'Tenfold: 10ˣ', spoken: 'Tenfold: 10 to the x' },
		curve: 'pow10',
		backCurve: 'log10',
		base: 10,
		growth: 'growing tenfold',
		step: { one: 'tenfold', many: 'tenfolds' },
		backNoun: 'tenfolds',
		logName: { visible: 'log₁₀', spoken: 'log base 10 of' },
		maxNightIndex: 7,
		pinnedNightIndex: 6,
		jarPlane: { view: view(TENFOLD_X, [f(-500, 1), f(4400, 1)]), equalScale: false, xLines: 1, yLines: 1000, axisNames: null, yScale: LINEAR },
		backwardPlane: backwardPlane([f(-1, 2), f(7, 2)], 1, 'tenfolds'),
		// The spec's log₁₀ view [−0.25, 3.75] with the bottom at −0.75, for the x numbers and the label "1".
		logPlane: logPlane(TENFOLD_X, 1, [f(-3, 4), f(15, 4)], 10, [1, 10, 100, 1000], [1, 10, 100, 1000]),
	},
	'base-e': {
		id: 'base-e',
		label: { visible: 'Base e: eˣ', spoken: 'Base e: e to the x' },
		curve: 'exp',
		backCurve: 'log',
		base: Math.E,
		growth: 'growing by e',
		step: null,
		backNoun: 'log',
		logName: { visible: 'log', spoken: 'log' },
		maxNightIndex: 15,
		pinnedNightIndex: 14,
		jarPlane: { view: view([f(-1, 2), f(8, 1)], [f(-250, 1), f(2200, 1)]), equalScale: false, xLines: 1, yLines: 500, axisNames: null, yScale: LINEAR },
		backwardPlane: backwardPlane([f(-1, 1), f(8, 1)], 1, 'log'),
		logPlane: null,
	},
};

export const JAR_OPENING_PRESET: JarPresetId = 'doubling';

export const jarCurveOf = (preset: JarPreset): FloatFunction => FLOAT_CATALOG[preset.curve];
export const backCurveOf = (preset: JarPreset): FloatFunction => FLOAT_CATALOG[preset.backCurve];
export const targetValue = (targetIndex: number): Fraction => f(TARGETS[targetIndex], 1);

/** Everything validateJarSetup reads; check-boards passes broken copies to see each rule fire. */
export interface JarSetup {
	id: 'doubling-jar';
	presets: Readonly<Record<string, JarPreset>>;
	guess: JarGuess;
	preCheckNights: readonly number[];
	preCheckPlane: PlaneView;
	targets: readonly number[];
}

export const JAR_SETUP: JarSetup = { id: 'doubling-jar', presets: JAR_PRESETS, guess: JAR_GUESS, preCheckNights: PRE_CHECK_NIGHT_INDICES, preCheckPlane: PRE_CHECK_PLANE, targets: TARGETS };

const inside = (value: number, [low, high]: readonly [Fraction, Fraction]): boolean => value >= toNumber(low) && value <= toNumber(high);

/** The whole first night, up to `lastNight`, whose count reaches the goal on the curve, from its exact values. */
function firstNightReaching(curve: FloatFunction, goal: number, lastNight: number): number {
	const goalFraction = f(goal, 1);
	for (let night = 0; night <= lastNight; night += 1) {
		const value = curve.exactValue(f(night, 1));
		if (value === null) throw new Error(`jarSetups: ${curve.id} has no exact value at night ${night}`);
		if (compareFractions(value, goalFraction) >= 0) return night;
	}
	throw new Error(`jarSetups: ${curve.id} does not reach ${goal} by night ${lastNight}`);
}

/**
 * Throws `FunctionCurve setup "doubling-jar": <why>` when the answer is off the guess grid, is not the first night the
 * jar reaches the goal, or is the opening; when there are more than 4 presets; when a night's or target's point leaves
 * its stage's view; or when a jar curve's slope disagrees with its values at a night or target it reaches.
 */
export function validateJarSetup(setup: JarSetup = JAR_SETUP): void {
	const fail = (why: string): never => {
		throw new Error(`FunctionCurve setup "${setup.id}": ${why}`);
	};
	const { guess } = setup;
	if (!Number.isInteger(guess.answerIndex) || guess.answerIndex < 0 || guess.answerIndex >= guess.nights.length) fail('the answer is off its guess grid');
	if (guess.openingIndex === guess.answerIndex) fail('the guess opens on the answer');
	const opening = setup.presets[JAR_OPENING_PRESET];
	const answer = firstNightReaching(jarCurveOf(opening), guess.goal, guess.nights[guess.nights.length - 1]);
	if (guess.nights[guess.answerIndex] !== answer) fail(`the answer is night ${guess.nights[guess.answerIndex]}, but the jar first reaches ${guess.goal} on night ${answer}`);
	const presets = Object.values(setup.presets);
	if (presets.length > MAX_PRESETS) fail(`it has ${presets.length} presets, more than ${MAX_PRESETS}`);
	const nightPoint = (preset: JarPreset, index: number, plane: PlaneView, where: string): void => {
		const x = nightValue(index);
		const y = asFloat(curveValue(jarCurveOf(preset), x));
		const plotted = plane.yScale.kind === 'log' ? logY(y, plane.yScale.base) : y;
		if (!inside(toNumber(x), plane.view.x) || !inside(plotted, plane.view.y)) fail(`night ${toNumber(x)} on ${preset.id} ${where} is off its view`);
	};
	for (const index of setup.preCheckNights) nightPoint(opening, index, setup.preCheckPlane, 'before Check');
	for (const preset of presets) {
		const nights = Array.from({ length: preset.maxNightIndex + 1 }, (_, index) => index);
		if (!nights.includes(preset.pinnedNightIndex)) fail(`preset "${preset.id}" pins a night it does not offer`);
		for (const index of nights) {
			nightPoint(preset, index, preset.jarPlane, 'on Jar');
			if (preset.logPlane) nightPoint(preset, index, preset.logPlane, 'on Log scale');
		}
		for (const target of setup.targets) {
			const y = asFloat(curveValue(backCurveOf(preset), f(target, 1)));
			if (!inside(target, preset.backwardPlane.view.x) || !inside(y, preset.backwardPlane.view.y)) fail(`target ${target} on ${preset.id} Backward is off its view`);
		}
		// Each curve over only the nights and targets the board plots: 2ˣ far past them (night 20) would fail the
		// absolute slope tolerance on a correct slope.
		validateFloatFunction(jarCurveOf(preset), nights.map(nightValue));
		validateFloatFunction(backCurveOf(preset), setup.targets.map((target) => f(target, 1)));
	}
	if (!setup.preCheckNights.every((index) => Number.isInteger(index) && index % 2 === 0)) fail('a night before Check is not a whole night');
	if (!setup.preCheckNights.includes(NIGHT_OPENING_INDEX)) fail('the board opens on a night it does not offer before Check');
}

validateJarSetup();
