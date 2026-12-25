// FunctionCurve's setups, presets, views and ladders. Every value the reader can pick is an index on a fixed grid,
// and every grid value is a Fraction built from integers, so nothing the board prints comes from a float.
// validateSetup runs at import. Design and reasoning: decision 0020; the per-preset records and families, 0026.
import { absoluteFraction, addFractions, compareFractions, formatFraction, fraction, multiplyFractions, toNumber, type Fraction } from '../boardMath.ts';
import { terminatesWithin } from '../boardText.ts';
import type { CheckMode } from '../guided/guided.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { FLOAT_CATALOG, validateFloatFunction } from './floatCurves.ts';
import { CATALOG, isFloatCurve, type CurveFunction, type CurveId, type ExactFunction } from './functions.ts';
import { CURVE_DECIMAL_PLACES, curveValue, inDomain, pointOffView, type View } from './model.ts';
import { MAX_POSITION_DENOMINATOR, isPrintablePosition } from './numbers.ts';

/** Still exported here for callers that reach it through setups.ts; it lives beside offBoard in model.ts. */
export { pointOffView } from './model.ts';

export type SetupId = 'ruler-to-tangent' | 'corner' | 'exp-slope' | 'activation-slopes';
/** The five islands, one per setup family (decision 0026). */
export type Family = 'rulers' | 'chain' | 'area' | 'layers' | 'jar';
/** Every setup id of every family; SetupId is the ruler family's, and grows as each setup lands. */
export type AnySetupId = SetupId | 'chain-of-rulers' | 'strips-to-area' | 'area-so-far' | 'stack-layers' | 'doubling-jar';

export const SETUP_FAMILIES: Readonly<Record<AnySetupId, Family>> = {
	'ruler-to-tangent': 'rulers',
	corner: 'rulers',
	'exp-slope': 'rulers',
	'activation-slopes': 'rulers',
	'chain-of-rulers': 'chain',
	'strips-to-area': 'area',
	'area-so-far': 'area',
	'stack-layers': 'layers',
	'doubling-jar': 'jar',
};

export const ISLAND_OF: Readonly<Record<Family, string>> = {
	rulers: 'FunctionCurve',
	chain: 'FunctionCurveChain',
	area: 'FunctionCurveArea',
	layers: 'FunctionCurveLayers',
	jar: 'FunctionCurveJar',
};

/**
 * The logit family's own registry (decision 0034), beside the two above, which stay as they are: its island,
 * FunctionCurveLogit, draws the sigmoid-logit setup.
 */
export type LogitFamily = 'logit';
export type LogitSetupId = 'sigmoid-logit';

export const LOGIT_SETUP_FAMILIES: Readonly<Record<LogitSetupId, LogitFamily>> = {
	'sigmoid-logit': 'logit',
};

export const LOGIT_ISLAND_OF: Readonly<Record<LogitFamily, string>> = {
	logit: 'FunctionCurveLogit',
};

/**
 * The open registry for every family from here on (decision 0036): one line per setup, with its family and the island
 * that draws it. The records above are complete and stay as they are.
 */
export const LATER_SETUPS = {
	'honest-forecast': { family: 'forecast', island: 'FunctionCurveForecast' },
} as const;
export type LaterSetupId = keyof typeof LATER_SETUPS;
export type LaterFamily = (typeof LATER_SETUPS)[LaterSetupId]['family'];
type AnyFamily = Family | LogitFamily | LaterFamily;

/** The family and island of a setup id from any registry, or null when none holds it. */
function setupHome(id: string): { family: AnyFamily; island: string } | null {
	if (Object.hasOwn(SETUP_FAMILIES, id)) {
		const family = SETUP_FAMILIES[id as AnySetupId];
		return { family, island: ISLAND_OF[family] };
	}
	if (Object.hasOwn(LOGIT_SETUP_FAMILIES, id)) {
		const family = LOGIT_SETUP_FAMILIES[id as LogitSetupId];
		return { family, island: LOGIT_ISLAND_OF[family] };
	}
	if (Object.hasOwn(LATER_SETUPS, id)) return LATER_SETUPS[id as LaterSetupId];
	return null;
}

/** Throws unless the setup exists and belongs to this island's family, naming the island that draws it. */
export function assertSetupFamily(island: string, family: AnyFamily, id: string): void {
	const home = setupHome(id);
	if (home === null) throw new Error(`FunctionCurve: unknown setup "${id}"`);
	if (home.family !== family) throw new Error(`${island}: setup "${id}" belongs to ${home.island}`);
}

export type Stage = 'slide' | 'ruler' | 'tangent' | 'slope-curve';
export type PresetId = 'bowl' | 's-curve' | 'loss' | 'hinge' | 'v' | 'smooth';
export type Choice = 'one' | 'two';

const f = fraction;

/** Ruler lengths h, short ones in the middle. 0 is never on it: a ruler of length 0 has no slope. */
export const H_LADDER: readonly Fraction[] = [f(-1, 1), f(-1, 2), f(-1, 4), f(-1, 10), f(-1, 100), f(-1, 1000), f(1, 1000), f(1, 100), f(1, 10), f(1, 4), f(1, 2), f(1, 1)];
/** Before Check only rulers of length 0.25 or more, so the reader commits before seeing them close in. */
export const PRE_CHECK_H_INDICES: readonly number[] = [0, 1, 2, 9, 10, 11];
export const ALL_H_INDICES: readonly number[] = H_LADDER.map((_, index) => index);
/** h = 1, the page's prediction ruler; also where Reset puts it. */
export const OPENING_H_INDEX = 11;

/** The guess is a quarter-step index: index 8 is slope 2. */
export const GUESS_STEP = f(1, 4);
export const guessValue = (index: number): Fraction => multiplyFractions(f(index, 1), GUESS_STEP);

/** The point's x is a half-step index, the same meaning on every range: xIndex = 2x. */
export const pointValue = (xIndex: number): Fraction => f(xIndex, 2);

export type StripNameSpot = 'top-left' | 'top-left-of-axis' | 'top-right-of-axis' | 'top-right';

export interface StripView {
	y: readonly [number, number];
	/**
	 * The y values the strip's grid lines step through, 0 included; every one but 0 is numbered. Each number sits clear
	 * of the slope curve, of the open dots on the y-axis and of the strip's name, "slope" (checked by check-boards).
	 */
	labels: readonly number[];
	/** Numbers drawn left of the y-axis, because the slope curve runs through their height on the right. */
	leftNumbers: readonly number[];
	/**
	 * Where the strip's name, "slope", hangs from the strip's top edge: inside its top-left or top-right corner, or just
	 * left or right of the y-axis where the slope curve is low there. Wherever it hangs it misses the slope curve, the dots, the
	 * numbers and the y-axis line (checked by check-boards).
	 */
	nameSpot: StripNameSpot;
}

export interface CurveView {
	view: View;
	/** True where the reader judges steepness, so one unit is as long across as up; the view must then be square. */
	equalScale: boolean;
	/** Grid spacing; the axis numbers sit on these lines (none in Slide). */
	xLines: number;
	yLines: number;
	/** Axis names drawn on the plane, only where the letters differ from x and y. */
	axisNames: { x: string; y: string } | null;
	/** The point's range as half-step indices. */
	xIndexRange: readonly [number, number];
	strip: StripView;
}

const range = (low: Fraction, high: Fraction) => [low, high] as const;
const EQUAL_VIEW: View = { x: range(f(-5, 2), f(5, 2)), y: range(f(-1, 2), f(9, 2)) };

export const CURVE_VIEWS: Readonly<Record<CurveId, CurveView>> = {
	// Numbered at ±2, not ±4: 4 sits too near the strip's edge for its number to fit on a phone; 2 is the slope at 1.
	// The 2 goes left of the axis, where 2x is negative.
	square: { view: EQUAL_VIEW, equalScale: true, xLines: 1, yLines: 1, axisNames: null, xIndexRange: [-4, 4], strip: { y: [-5, 5], labels: [-2, 0, 2], leftNumbers: [2], nameSpot: 'top-left' } },
	// ReLU's and |x|'s slopes are 1 right of 0, so the 1 is numbered on the left, where they are 0 or −1.
	relu: { view: EQUAL_VIEW, equalScale: true, xLines: 1, yLines: 1, axisNames: null, xIndexRange: [-4, 4], strip: { y: [-1.5, 1.5], labels: [-1, 0, 1], leftNumbers: [1], nameSpot: 'top-left' } },
	abs: { view: EQUAL_VIEW, equalScale: true, xLines: 1, yLines: 1, axisNames: null, xIndexRange: [-4, 4], strip: { y: [-1.5, 1.5], labels: [-1, 0, 1], leftNumbers: [1], nameSpot: 'top-left' } },
	// The strip's range follows the view, not the slider: 3x² reaches 12 at the view's edge, x = ±2. It is numbered at
	// 10, not 12: 12 sits too near the top edge for its number to fit on a phone. The name goes left of the y-axis, where
	// 3x² is low; in either top corner the slope curve runs through it.
	cube: { view: { x: range(f(-2, 1), f(2, 1)), y: range(f(-4, 1), f(4, 1)) }, equalScale: false, xLines: 1, yLines: 2, axisNames: null, xIndexRange: [-3, 3], strip: { y: [-1, 13], labels: [0, 10], leftNumbers: [], nameSpot: 'top-left-of-axis' } },
	loss: {
		// The view reaches 1.5 below the axis, about 34px on a 270px plane, so the w numbers (22px below the axis) fit.
		view: { x: range(f(-1, 2), f(13, 2)), y: range(f(-3, 2), f(21, 2)) },
		equalScale: false,
		xLines: 1,
		yLines: 2,
		axisNames: { x: 'w', y: 'loss' },
		xIndexRange: [0, 12],
		// The y-axis sits 0.5 from the left edge, so the number goes right of it, at −2: a positive one would run into the
		// strip's name, and the slope curve runs through −4 and −6 (the slope at w = 0) near the axis. The name goes just
		// right of the y-axis: in the corner it would cross the axis line, and 2(w − 3) stays low there.
		strip: { y: [-7.5, 7.5], labels: [-2, 0], leftNumbers: [], nameSpot: 'top-right-of-axis' },
	},
};

export interface CurvePreset {
	id: PresetId;
	/** The button's name: the symbols on screen, words for a screen reader ("x squared", "minus"). */
	label: SpokenLine;
	curve: CurveId;
	/** Where the preset puts the point, as a half-step index. */
	xIndex: number;
}

export const PRESETS: Readonly<Record<PresetId, CurvePreset>> = {
	bowl: { id: 'bowl', label: { visible: 'Bowl: x² at 1', spoken: 'Bowl: x squared at 1' }, curve: 'square', xIndex: 2 },
	's-curve': { id: 's-curve', label: { visible: 'S-curve: x³ at 1', spoken: 'S-curve: x cubed at 1' }, curve: 'cube', xIndex: 2 },
	loss: { id: 'loss', label: { visible: 'Loss: (w − 3)² at 0', spoken: 'Loss: w minus 3, squared, at 0' }, curve: 'loss', xIndex: 0 },
	hinge: { id: 'hinge', label: { visible: 'Hinge: ReLU at 0', spoken: 'Hinge: ReLU at 0' }, curve: 'relu', xIndex: 0 },
	v: { id: 'v', label: { visible: 'V: |x| at 0', spoken: 'V: the absolute value of x at 0' }, curve: 'abs', xIndex: 0 },
	smooth: { id: 'smooth', label: { visible: 'Smooth: x² at 0', spoken: 'Smooth: x squared at 0' }, curve: 'square', xIndex: 0 },
};

/** The week-3 ruler presets' ids, filled in as their setups land. */
export type WeekThreePresetId = 'base-e' | 'base-2' | 'base-3' | 'log' | 'sigmoid' | 'tanh' | 'gelu' | 'relu-activation';
export type RulerPresetId = PresetId | WeekThreePresetId;

/** Everything the ruler family reads from a preset: its button, its curve, where it puts the point, and its own view. */
export interface RulerPreset {
	id: RulerPresetId;
	/** The button's name; a SpokenLine replaces the accessible name, so its spoken form holds the visible words. */
	label: string | SpokenLine;
	curve: CurveFunction;
	/** Where the preset puts the point, as a half-step index. */
	xIndex: number;
	view: CurveView;
	/** The curve's name in sentences: the curve's own, unless the preset names it differently. */
	name: SpokenLine;
}

// exp-slope (decision 0026, spec "Views"). The bases share one view. y runs from −1.25 to 10.75, not the spec's −1 to
// 10.5, so every axis number keeps the 4px margin on a 270px plane; the same ruler ends are off the board either way.
const POWER_VIEW: View = { x: range(f(-5, 2), f(5, 2)), y: range(f(-5, 4), f(43, 4)) };
/**
 * The bases' slope strip numbers only 5, left of the y-axis, where every base's slope stays low: the plane's numbers
 * every 2 would crowd a strip a quarter as tall.
 */
const POWER_STRIP: StripView = { y: [-1.25, 10.75], labels: [0, 5], leftNumbers: [5], nameSpot: 'top-left' };
const powerView = (): CurveView => ({ view: POWER_VIEW, equalScale: false, xLines: 1, yLines: 2, axisNames: null, xIndexRange: [-4, 4], strip: POWER_STRIP });
/**
 * log x from x = 0.5 (ruling 12): the rulers that would reach x ≤ 0 are left out there (state.ts). Its slope 1/x runs off
 * the strip's top near the y-axis, so the strip's name hangs in the top-right corner, where 1/x is low; the strip reaches
 * 2.5, half a unit above the plane, so the name clears the slope's dot at x = 4.
 */
const LOG_VIEW: CurveView = {
	view: { x: range(f(-1, 2), f(9, 2)), y: range(f(-5, 2), f(2, 1)) },
	equalScale: false,
	xLines: 1,
	yLines: 1,
	axisNames: null,
	xIndexRange: [1, 8],
	strip: { y: [-2.5, 2.5], labels: [-1, 0, 1], leftNumbers: [], nameSpot: 'top-right' },
};

const week3Preset = (id: WeekThreePresetId, label: string | SpokenLine, curve: CurveFunction, xIndex: number, view: CurveView, name: SpokenLine = curve.name): RulerPreset => ({
	id,
	label,
	curve,
	xIndex,
	view,
	name,
});

// activation-slopes (decision 0026, spec "Views"). x runs to ±5.25, so a ruler from x = ±4 of length 1 ends on the board
// and no edge sentence exists. Each slope strip is numbered where its slope curve never runs.
const ACTIVATION_X = range(f(-21, 4), f(21, 4));
const activationView = (y: View['y'], yLines: number, strip: StripView): CurveView => ({ view: { x: ACTIVATION_X, y }, equalScale: false, xLines: 2, yLines, axisNames: null, xIndexRange: [-8, 8], strip });
/** sigmoid's slope peaks at 0.25, under the strip's one number, 0.5. */
const SIGMOID_STRIP: StripView = { y: [-0.25, 0.75], labels: [0, 0.5], leftNumbers: [], nameSpot: 'top-left' };
/**
 * tanh's slope peaks at 1 at x = 0, where any number near 1 meets it; its slope is never negative, so the strip is
 * numbered at −0.5 only and its gridline at 1 is drawn unnumbered (as Loss's strip numbers −2 only).
 */
const TANH_STRIP: StripView = { y: [-0.75, 1.25], labels: [-0.5, 0], leftNumbers: [], nameSpot: 'top-left' };
/** GELU's and ReLU's slopes reach 1 on the right; left of the y-axis they stay near 0, so the 1 goes there. */
const UNIT_SLOPE_STRIP: StripView = { y: [-0.5, 1.5], labels: [0, 1], leftNumbers: [1], nameSpot: 'top-left' };
const RAMP_Y = range(f(-1, 1), f(11, 2));

export const WEEK3_RULER_PRESETS: Readonly<Record<WeekThreePresetId, RulerPreset>> = {
	'base-e': week3Preset('base-e', { visible: 'Base e: eˣ at 0', spoken: 'Base e: e to the x at 0' }, FLOAT_CATALOG.exp, 0, powerView()),
	'base-2': week3Preset('base-2', { visible: 'Base 2: 2ˣ at 0', spoken: 'Base 2: 2 to the x at 0' }, FLOAT_CATALOG.pow2, 0, powerView()),
	'base-3': week3Preset('base-3', { visible: 'Base 3: 3ˣ at 0', spoken: 'Base 3: 3 to the x at 0' }, FLOAT_CATALOG.pow3, 0, powerView()),
	log: week3Preset('log', { visible: 'Log: log x at 2', spoken: 'Log: log x at 2' }, FLOAT_CATALOG.log, 4, LOG_VIEW),
	sigmoid: week3Preset('sigmoid', 'Sigmoid', FLOAT_CATALOG.sigmoid, 0, activationView(range(f(-1, 4), f(5, 4)), 0.5, SIGMOID_STRIP)),
	// A plain label: a spoken "tanch" would be an accessible name without the visible "Tanh" (ruling 11, WCAG 2.5.3).
	tanh: week3Preset('tanh', 'Tanh', FLOAT_CATALOG.tanh, 0, activationView(range(f(-5, 4), f(5, 4)), 0.5, TANH_STRIP)),
	gelu: week3Preset('gelu', { visible: 'GELU', spoken: 'gelu' }, FLOAT_CATALOG.gelu, 0, activationView(RAMP_Y, 1, UNIT_SLOPE_STRIP)),
	// The week-2 curve, named as this board's other activations are; the derivatives board keeps "ReLU".
	'relu-activation': week3Preset('relu-activation', { visible: 'ReLU', spoken: 'relu' }, CATALOG.relu, 0, activationView(RAMP_Y, 1, UNIT_SLOPE_STRIP), { visible: 'ReLU(x)', spoken: 'relu of x' }),
};

/** The week-2 presets as records: the frozen PRESETS fields, with the same CATALOG and CURVE_VIEWS objects. */
const WEEK2_RULER_PRESETS: Readonly<Record<PresetId, RulerPreset>> = Object.fromEntries(
	Object.values(PRESETS).map((preset) => {
		const curve = CATALOG[preset.curve];
		return [preset.id, { id: preset.id, label: preset.label, curve, xIndex: preset.xIndex, view: CURVE_VIEWS[preset.curve], name: curve.name }];
	}),
) as Record<PresetId, RulerPreset>;

export const isWeekTwoPreset = (id: RulerPresetId): id is PresetId => Object.hasOwn(PRESETS, id);

export function rulerPresetOf(id: RulerPresetId): RulerPreset {
	if (isWeekTwoPreset(id)) return WEEK2_RULER_PRESETS[id];
	if (!Object.hasOwn(WEEK3_RULER_PRESETS, id)) throw new Error(`FunctionCurve: unknown preset "${id}"`);
	return WEEK3_RULER_PRESETS[id];
}

/** Slopes of the line through the corner, by preset. Both hold 0.5, where the switch opens. */
export const LINE_SLOPES: Readonly<Partial<Record<PresetId, readonly Fraction[]>>> = {
	hinge: [f(-1, 2), f(0, 1), f(1, 4), f(1, 2), f(3, 4), f(1, 1), f(3, 2)],
	v: [f(-3, 2), f(-1, 1), f(-1, 2), f(0, 1), f(1, 2), f(1, 1), f(3, 2)],
};
export const OPENING_LINE_SLOPE = f(1, 2);

/** The seats the Slide picture covers (x from 1 to 2), as half-step indices: every pencil there slopes up. */
export const SLIDE_X_INDICES: readonly [number, number] = [2, 4];
export const SLIDE_PRESET: PresetId = 'bowl';

export interface GuessRule {
	/** Index range of the guess slider; the value is index × GUESS_STEP. */
	maxIndex: number;
	openingIndex: number;
	answerIndex: number;
}

export interface Setup {
	id: SetupId;
	presets: readonly RulerPresetId[];
	openingPreset: RulerPresetId;
	checkMode: CheckMode;
	/** The slope guess (ruler-to-tangent) or null for the one-shot choice (corner). */
	guess: GuessRule | null;
	choices: readonly Choice[] | null;
	answerChoice: Choice | null;
	/** Every stage the setup has, in order; stageAllowed in state.ts decides which are offered now. */
	stages: readonly Stage[];
	waitsForCheck: readonly Stage[];
	openingStage: Stage;
	// Week 3 (decision 0026): absent on the two published setups, which keep the week-2 values.
	/** The guess slider's step; GUESS_STEP when absent. */
	guessStep?: Fraction;
	/** The guess slider's label as a SpokenLine, where its symbols need words. */
	guessLabel?: SpokenLine;
	/** The x half-indices of the Slope curve table's rows. */
	tableValueRows?: readonly number[];
	/** The setup's own copy, written in floatRulerCopy.ts; the published setups use describe.ts's. */
	copy?: 'exp-slope' | 'activation-slopes';
}

export const SETUPS: Readonly<Record<SetupId, Setup>> = {
	'ruler-to-tangent': {
		id: 'ruler-to-tangent',
		presets: ['bowl', 's-curve', 'loss'],
		openingPreset: 'bowl',
		checkMode: 'retry',
		guess: { maxIndex: 16, openingIndex: 0, answerIndex: 8 },
		choices: null,
		answerChoice: null,
		stages: ['slide', 'ruler', 'tangent', 'slope-curve'],
		waitsForCheck: ['tangent', 'slope-curve'],
		openingStage: 'slide',
	},
	corner: {
		id: 'corner',
		presets: ['hinge', 'v', 'smooth'],
		openingPreset: 'hinge',
		checkMode: 'once',
		guess: null,
		choices: ['one', 'two'],
		answerChoice: 'two',
		stages: ['ruler', 'tangent', 'slope-curve'],
		waitsForCheck: ['tangent', 'slope-curve'],
		openingStage: 'ruler',
	},
	'exp-slope': {
		id: 'exp-slope',
		presets: ['base-e', 'base-2', 'base-3', 'log'],
		openingPreset: 'base-e',
		checkMode: 'retry',
		guess: { maxIndex: 8, openingIndex: 0, answerIndex: 4 },
		choices: null,
		answerChoice: null,
		stages: ['ruler', 'tangent', 'slope-curve'],
		waitsForCheck: ['tangent', 'slope-curve'],
		openingStage: 'ruler',
		guessStep: f(1, 4),
		guessLabel: { visible: 'Your slope at x = 0', spoken: 'Your slope at x equals 0' },
		copy: 'exp-slope',
	},
	'activation-slopes': {
		id: 'activation-slopes',
		presets: ['sigmoid', 'tanh', 'gelu', 'relu-activation'],
		openingPreset: 'sigmoid',
		checkMode: 'retry',
		guess: { maxIndex: 20, openingIndex: 0, answerIndex: 5 },
		choices: null,
		answerChoice: null,
		stages: ['ruler', 'tangent', 'slope-curve'],
		waitsForCheck: ['tangent', 'slope-curve'],
		openingStage: 'ruler',
		guessStep: f(1, 20),
		guessLabel: { visible: 'Your slope for sigmoid at x = 0', spoken: 'Your slope for sigmoid at x equals 0' },
		tableValueRows: [-8, -4, -2, 0, 2, 4, 8],
		copy: 'activation-slopes',
	},
};

export const MAX_PRESETS = 4;
/** The most rows a value table may have: its caption counts them in words, which floatRulerCopy.ts has up to twelve. */
export const MAX_TABLE_ROWS = 12;
const QUARTER = f(1, 4);

/** The shared grids validateSetup checks a setup against; check-boards passes broken ones to see it throw. */
export interface SetupGrids {
	ladder?: readonly Fraction[];
	preCheck?: readonly number[];
	views?: Readonly<Record<CurveId, CurveView>>;
	/** Preset records by id, used before rulerPresetOf; check-boards passes synthetic ones. */
	presets?: Readonly<Partial<Record<RulerPresetId, RulerPreset>>>;
}

export const curveOf = (preset: PresetId): ExactFunction => CATALOG[PRESETS[preset].curve];
export const viewOf = (preset: PresetId): CurveView => CURVE_VIEWS[PRESETS[preset].curve];

/** The guess slider's value at an index: index × the setup's step (GUESS_STEP on the published setups). */
export const setupGuessValue = (setup: Setup, index: number): Fraction => multiplyFractions(f(index, 1), setup.guessStep ?? GUESS_STEP);

/** The ladder indices among `indices` whose ruler from x stays inside the curve's domain: all of them on a curve with none. */
export function rulersInDomain(curve: CurveFunction, x: Fraction, indices: readonly number[], ladder: readonly Fraction[] = H_LADDER): number[] {
	return indices.filter((index) => inDomain(curve, addFractions(x, ladder[index])));
}

/** Every point the preset's slider reaches, low to high. */
function reachablePoints(curveView: CurveView): Fraction[] {
	const [low, high] = curveView.xIndexRange;
	return Array.from({ length: high - low + 1 }, (_, offset) => pointValue(low + offset));
}

type Fail = (why: string) => never;

/** Equal-scale views are square, and the point stays in its range, in its curve's domain (own copy) and on the board. */
function validatePreset(setup: Setup, preset: RulerPreset, fail: Fail): void {
	const { id, view: curveView } = preset;
	const { view } = curveView;
	if (curveView.equalScale) {
		const width = toNumber(view.x[1]) - toNumber(view.x[0]);
		const height = toNumber(view.y[1]) - toNumber(view.y[0]);
		if (width !== height) fail(`preset "${id}" has an equal-scale view that isn't square`);
	}
	const [low, high] = curveView.xIndexRange;
	if (preset.xIndex < low || preset.xIndex > high) fail(`preset "${id}" puts the point outside its range`);
	// The point has no edge sentence (only the ruler's other end does), so it must be on the board everywhere it can go.
	for (const x of reachablePoints(curveView)) {
		if (setup.copy && !inDomain(preset.curve, x)) fail(`preset "${id}" can put the point outside its curve's domain, at ${toNumber(x)}`);
		if (pointOffView(view, x, curveValue(preset.curve, x))) fail(`preset "${id}" can put the point off the board, at ${toNumber(x)}`);
	}
	for (const slope of isWeekTwoPreset(id) ? (LINE_SLOPES[id] ?? []) : []) {
		if (!terminatesWithin(slope, CURVE_DECIMAL_PLACES)) fail(`preset "${id}" has a line slope with no exact decimal`);
	}
}

/**
 * The rulers a point offers once those leaving the curve's domain are left out (as state.allowedHIndices does): at least
 * one is left on each side, where a moved h lands. Returns their other ends, which validateOwnCopy hands to
 * validateFloatFunction with the points.
 */
function checkedRulerEnds(preset: RulerPreset, x: Fraction, indices: readonly number[], ladder: readonly Fraction[], fail: Fail): Fraction[] {
	const allowed = rulersInDomain(preset.curve, x, indices, ladder);
	const ends = allowed.map((index) => addFractions(x, ladder[index]));
	for (const [side, sign] of [['left', -1], ['right', 1]] as const) {
		if (!allowed.some((index) => Math.sign(ladder[index].numerator) === sign)) fail(`preset "${preset.id}" leaves no ruler on the ${side} at ${toNumber(x)}`);
	}
	return ends;
}

/**
 * The rules for a setup with its own copy (decision 0026): every grid position prints, every reachable point keeps a
 * ruler on each side once the rulers leaving the curve's domain are left out (checkedRulerEnds), the opening ruler is
 * one of them, the answer is on the guess grid, and a float curve is checked at every point and ruler end it draws.
 */
function validateOwnCopy(setup: Setup, presets: readonly RulerPreset[], ladder: readonly Fraction[], preCheck: readonly number[], fail: Fail): void {
	const guessValues = setup.guess ? Array.from({ length: setup.guess.maxIndex + 1 }, (_, index) => setupGuessValue(setup, index)) : [];
	for (const position of [...ladder, ...guessValues, ...presets.flatMap((preset) => reachablePoints(preset.view))]) {
		if (!isPrintablePosition(position)) {
			fail(`a grid position ${formatFraction(position)} has no exact decimal and a denominator over ${MAX_POSITION_DENOMINATOR}`);
		}
	}
	const allIndices = ladder.map((_, index) => index);
	const reached = presets.map((preset) => {
		const xs: Fraction[] = [];
		for (const x of reachablePoints(preset.view)) xs.push(x, ...checkedRulerEnds(preset, x, allIndices, ladder, fail));
		return { curve: preset.curve, xs };
	});
	// Before Check the point stays at the opening preset's, with the long rulers only, starting at OPENING_H_INDEX.
	const opening = presets.find((preset) => preset.id === setup.openingPreset);
	if (opening) {
		const x = pointValue(opening.xIndex);
		checkedRulerEnds(opening, x, preCheck, ladder, fail);
		if (!rulersInDomain(opening.curve, x, preCheck, ladder).includes(OPENING_H_INDEX)) fail("opens on a ruler it doesn't offer");
	}
	if (setup.guess) {
		const { answerIndex, maxIndex } = setup.guess;
		if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex > maxIndex) {
			fail(`the answer ${toNumber(setupGuessValue(setup, answerIndex))} is not on the guess grid`);
		}
	}
	for (const { curve, xs } of reached) if (isFloatCurve(curve)) validateFloatFunction(curve, xs);
}

/**
 * A value table's rows: at least one and at most MAX_TABLE_ROWS, each a whole half-index, strictly increasing (a row's
 * position text is its key), and each a point every preset reaches on its curve, since the table follows the preset.
 */
function validateValueRows(rows: readonly number[], presets: readonly RulerPreset[], fail: Fail): void {
	if (rows.length === 0) fail('the value table has no rows');
	if (rows.length > MAX_TABLE_ROWS) fail(`the value table has ${rows.length} rows, more than ${MAX_TABLE_ROWS}`);
	rows.forEach((row, index) => {
		if (!Number.isInteger(row)) fail(`the value table row ${row} is not a whole half-index`);
		if (index > 0 && row <= rows[index - 1]) fail(`the value table rows are not strictly increasing at x = ${toNumber(pointValue(row))}`);
	});
	for (const preset of presets) {
		const [low, high] = preset.view.xIndexRange;
		for (const row of rows) {
			const x = pointValue(row);
			if (row < low || row > high) fail(`the value table row x = ${toNumber(x)} is outside preset "${preset.id}"'s range`);
			if (!inDomain(preset.curve, x)) fail(`the value table row x = ${toNumber(x)} is outside preset "${preset.id}"'s curve's domain`);
		}
	}
}

/**
 * Throws, naming the setup, when a ladder holds 0 or a value that doesn't print exactly, a pre-Check ruler is shorter
 * than 0.25, an equal-scale view isn't square, a preset's point is outside its range or can leave the board, the opening
 * guess is the answer, there are more than MAX_PRESETS presets, or a value table breaks validateValueRows. A setup with its
 * own copy is held to validateOwnCopy too.
 */
export function validateSetup(setup: Setup, grids: SetupGrids = {}): void {
	const { ladder = H_LADDER, preCheck = PRE_CHECK_H_INDICES, views = CURVE_VIEWS } = grids;
	const fail: Fail = (why) => {
		throw new Error(`FunctionCurve setup "${setup.id}": ${why}`);
	};
	for (const h of ladder) {
		if (h.numerator === 0) fail('the h ladder holds 0');
		if (!terminatesWithin(h, CURVE_DECIMAL_PLACES)) fail(`the h ladder holds ${toNumber(h)}, which has no exact decimal`);
	}
	for (const index of preCheck) {
		const h = ladder[index];
		if (!h) fail(`pre-Check index ${index} is not on the ladder`);
		if (compareFractions(absoluteFraction(h), QUARTER) < 0) fail(`the pre-Check ladder holds ${toNumber(h)}, shorter than 0.25`);
	}
	if (setup.presets.length > MAX_PRESETS) fail(`has ${setup.presets.length} presets, more than ${MAX_PRESETS}`);
	if (!setup.presets.includes(setup.openingPreset)) fail(`opens on preset "${setup.openingPreset}", which it doesn't offer`);
	if (setup.guess && setup.guess.openingIndex === setup.guess.answerIndex) fail('the opening guess is the answer');
	// A week-2 preset reads its view from `views`, so check-boards can break one curve's view.
	const presetFor = (id: RulerPresetId): RulerPreset =>
		grids.presets?.[id] ?? (isWeekTwoPreset(id) ? { ...rulerPresetOf(id), view: views[PRESETS[id].curve] } : rulerPresetOf(id));
	const presets = setup.presets.map(presetFor);
	// Before validatePreset: it fails on any reachable point off the curve's domain, so a row there would never be named.
	if (setup.tableValueRows !== undefined) validateValueRows(setup.tableValueRows, presets, fail);
	for (const preset of presets) validatePreset(setup, preset, fail);
	if (setup.copy) validateOwnCopy(setup, presets, ladder, preCheck, fail);
}

for (const setup of Object.values(SETUPS)) validateSetup(setup);

export function getSetup(id: string): Setup {
	if (!Object.hasOwn(SETUPS, id)) throw new Error(`FunctionCurve: unknown setup "${id}"`);
	return SETUPS[id as SetupId];
}
