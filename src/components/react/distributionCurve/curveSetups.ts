// The DistributionCurve setups (decision 0035) and their validator, which runs at import over every state a setup can
// reach and throws naming the setup, so a bad setup fails the build before any board renders. Only the setups built so
// far are registered; each later setup adds its record and the controls it draws.
import { compareFractions, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { positionText } from '../distributionBoard/chanceNumbers.ts';
import type { Gridline } from '../distributionBoard/familySetups.ts';
import { gateProblem, type CoverRule, type GuessGate } from '../distributionBoard/guessGate.ts';
import { line } from '../distributionBoard/spokenParts.ts';
import { stopsOf, validateCurveAxis, type ContinuousAxis, type CurveAxis } from './curveAxis.ts';
import { exponentialShape, valueOf, WAIT_AXIS_END, type CurveShape } from './curveShapes.ts';
import type { CurveSetupId } from './curveSetupIds.ts';
import { waitedView } from './waitedView.ts';

/** "Show as": bars or a curve, and the running total. */
export type CurveStage = 'bars' | 'curve' | 'running';
const STAGES: readonly CurveStage[] = ['bars', 'curve', 'running'];

export type CurveControlId = 'stage' | 'waited' | 'heads' | 'tails' | 'guess' | 'check' | 'readAt' | 'readBack' | 'from' | 'to' | 'spread' | 'presets' | 'table';
/** The tray, in one order (spec "The tray"): the question before the readings it unlocks, "Show as" first. */
export const TRAY_ORDER: readonly CurveControlId[] = ['stage', 'waited', 'heads', 'tails', 'guess', 'check', 'readAt', 'readBack', 'from', 'to', 'spread', 'presets', 'table'];
/** The controls CurveBoard draws so far; a setup offering another fails here rather than drawing nothing. */
const DRAWN_CONTROLS: readonly CurveControlId[] = ['waited', 'guess', 'check', 'from', 'to', 'spread', 'presets', 'table'];

/** The covers a curve board draws; the count mode's `dial-from` and the sums mode's `marks` would leave its chart showing. */
const CURVE_COVERS: readonly CoverRule['kind'][] = ['all', 'conditional', 'stage', 'controls'];

/** A board offers at most this many presets, as every published board does; check-boards ties it to sharedState's. */
export const MAX_PRESETS = 4;

export interface CurvePreset {
	id: string;
	label: SpokenLine;
	shape: CurveShape;
}

/** What Check sets: From and To, as stop positions (To's last one is the lump, "beyond"), or the wait, as its position. */
export type CurveCheckEffect = Readonly<{ from: number; to: number }> | Readonly<{ waited: number }>;

export interface CurveGate extends GuessGate {
	onCheck: CurveCheckEffect;
}

/** What the board opens on, and Reset restores. */
export interface CurveOpening {
	preset: string;
	stage: CurveStage;
	/** From and To, as stop positions; 0 on a setup without them. */
	from: number;
	to: number;
	/** "Minutes already waited", as a position in the setup's waits; 0 on a setup without it. */
	waited: number;
}

export interface CurveSetup {
	id: CurveSetupId;
	axis: CurveAxis;
	/** The fixed top of the height scale; every reachable drawn height fits under it, so the scale never moves. */
	yMax: Fraction;
	gridlines: readonly Gridline[];
	stages: readonly CurveStage[];
	/** Stages that would answer the question, so they wait for Check (0013). */
	waitsForCheck: readonly CurveStage[];
	/** The setup's own controls, in the tray's order; controlsFor drops the ones the gate holds back. */
	controls: readonly CurveControlId[];
	/** The minutes "Minutes already waited" stops at, or null on a setup without it. */
	waits: readonly Fraction[] | null;
	gate: CurveGate | null;
	presets: readonly CurvePreset[];
	opening: CurveOpening;
}

const ZERO = fraction(0, 1);

/** From's stops, then To's, which add the lump slot ("beyond") on an axis with a lump. */
export function stretchPositions(axis: CurveAxis): { from: number; to: number } {
	if (axis.kind !== 'continuous') throw new Error('curveSetups.stretchPositions: From and To need a continuous axis');
	const stops = stopsOf(axis).length;
	return { from: stops, to: stops + (axis.lump ? 1 : 0) };
}

const within = (position: number, count: number): boolean => Number.isInteger(position) && position >= 0 && position < count;

// ---- bus-wait (E board 1) ----

/** One stop every 2.5 minutes, 0 to 40. */
const WAIT_STEP = fraction(5, 2);
/** The tallest any exponential preset stands: 0.2 per minute, at 0 on Every 5 minutes. */
const WAIT_SCALE_TOP = fraction(1, 5);
const WAIT_GRIDLINES = [fraction(1, 10), WAIT_SCALE_TOP];

const WAIT_AXIS: ContinuousAxis = {
	kind: 'continuous',
	from: ZERO,
	to: WAIT_AXIS_END,
	step: WAIT_STEP,
	lump: { from: toNumber(WAIT_AXIS_END), relation: '>', short: `>${positionText(WAIT_AXIS_END)}`, words: `more than ${positionText(WAIT_AXIS_END)}` },
	variable: line('T'),
	unit: { one: 'minute', many: 'minutes' },
	per: line('per minute'),
	noun: 'of the waits',
	// No "40": the end-aligned ">40" is wider than its slot, and a centered "40" would overlap it at every width.
	ticks: [0, 10, 20, 30].map((minutes) => ({ at: fraction(minutes, 1), label: positionText(fraction(minutes, 1)) })),
};

/** "Every 10 minutes": buses at rate 1/10 a minute. */
function busPreset(meanMinutes: number): CurvePreset {
	const label = `Every ${meanMinutes} minutes`;
	return { id: `every-${meanMinutes}`, label: line(label), shape: exponentialShape(fraction(1, meanMinutes)) };
}

const WAIT_SCALE = { axis: WAIT_AXIS, yMax: WAIT_SCALE_TOP, gridlines: WAIT_GRIDLINES.map((value) => ({ value, label: positionText(value), solid: false })) };

// ---- bus-memory (E board 2) ----

const MINUTES_WAITED = [0, 5, 10, 15, 20].map((minutes) => fraction(minutes, 1));

export const CURVE_SETUPS: Readonly<Partial<Record<CurveSetupId, CurveSetup>>> = {
	'bus-wait': {
		id: 'bus-wait',
		...WAIT_SCALE,
		stages: ['curve'],
		waitsForCheck: [],
		controls: ['guess', 'check', 'from', 'to', 'spread', 'presets', 'table'],
		waits: null,
		gate: {
			question: line('Your guess for the most likely stretch'),
			options: [
				{ id: 'zero', label: line('0 to 2.5 minutes') },
				{ id: 'five', label: line('5 to 7.5 minutes') },
				{ id: 'ten', label: line('10 to 12.5 minutes, around the average') },
			],
			answer: 'zero',
			cover: { kind: 'all' },
			// 0 to 2.5 minutes: the stretch the answer names.
			onCheck: { from: 0, to: 1 },
		},
		presets: [busPreset(10), busPreset(5), busPreset(20)],
		opening: { preset: 'every-10', stage: 'curve', from: 0, to: 1, waited: 0 },
	},
	'bus-memory': {
		id: 'bus-memory',
		...WAIT_SCALE,
		stages: ['curve'],
		waitsForCheck: [],
		controls: ['waited', 'guess', 'check', 'table'],
		waits: MINUTES_WAITED,
		gate: {
			question: line('Your guess: after 10 minutes with no bus, the chance of more than 10 more minutes is'),
			options: [
				{ id: 'higher', label: line('Higher than at the start: a bus is due') },
				{ id: 'same', label: line('The same as at the start') },
				{ id: 'lower', label: line('Lower than at the start') },
			],
			answer: 'same',
			cover: { kind: 'conditional' },
			// 10 minutes waited: the wait the question asks about.
			onCheck: { waited: 2 },
		},
		// One wait to test, so no preset buttons.
		presets: [busPreset(10)],
		opening: { preset: 'every-10', stage: 'curve', from: 0, to: 0, waited: 0 },
	},
};

// ---- Validation ----

/** μ ± σ inside [from, to], compared exactly by σ², so the spread never runs over the lump or off the axis. */
function spreadInside(mean: Fraction, variance: Fraction, axis: ContinuousAxis): boolean {
	const room = [subtractFractions(mean, axis.from), subtractFractions(axis.to, mean)];
	return room.every((distance) => distance.numerator >= 0 && compareFractions(variance, multiplyFractions(distance, distance)) <= 0);
}

/** The tallest height a preset draws: its curve, its peak and its lump column (the tail spread over one slot). */
function tallestDrawn(shape: CurveShape, axis: ContinuousAxis): number {
	const peak = shape.peak();
	const tail = shape.tail();
	const lumpHeight = tail && axis.lump ? valueOf(tail) / toNumber(axis.step) : 0;
	return Math.max(...shape.drawPoints(axis).map(([, height]) => height), peak ? valueOf(peak.height) : 0, lumpHeight);
}

/** The gate's own rules (guessGate), and a cover this island knows how to draw. */
function curveGateProblem({ gate }: CurveSetup): string | null {
	if (!gate) return null;
	return CURVE_COVERS.includes(gate.cover.kind) ? gateProblem(gate) : `has a "${gate.cover.kind}" cover, which no curve board draws`;
}

function controlsProblem({ controls }: CurveSetup): string | null {
	const notDrawn = controls.find((control) => !DRAWN_CONTROLS.includes(control));
	if (notDrawn) return `offers "${notDrawn}", which the board does not draw yet`;
	const order = controls.map((control) => TRAY_ORDER.indexOf(control));
	if (order.some((place, index) => index > 0 && place <= order[index - 1])) return 'lists its controls out of the tray order';
	return null;
}

function stagesProblem({ stages, waitsForCheck, opening }: CurveSetup): string | null {
	if (stages.length === 0 || stages.some((stage) => !STAGES.includes(stage))) return `has the stages ${stages.join(', ')}`;
	if (!stages.includes(opening.stage)) return `opens on the stage "${opening.stage}", which it doesn't have`;
	const missing = waitsForCheck.find((stage) => !stages.includes(stage));
	return missing ? `holds back the stage "${missing}", which it doesn't have` : null;
}

function presetsProblem({ presets, opening }: CurveSetup): string | null {
	if (presets.length > MAX_PRESETS) return `has ${presets.length} presets, more than ${MAX_PRESETS}`;
	if (new Set(presets.map((preset) => preset.id)).size !== presets.length) return 'has two presets with the same id';
	return presets.some((preset) => preset.id === opening.preset) ? null : `opens on preset "${opening.preset}", which is not one of its presets`;
}

/** Every preset's drawing on the scale, its tail where the axis ends, and μ ± σ inside the axis wherever the spread shows. */
function drawingProblem(setup: CurveSetup): string | null {
	const { axis, yMax, gridlines, presets, controls } = setup;
	if (axis.kind !== 'continuous') return 'needs a continuous axis for its curve';
	for (const { id, shape } of presets) {
		if (shape.tail() && compareFractions(shape.support[1], axis.to) !== 0) return `has presets whose tail starts at ${positionText(shape.support[1])}, but its axis ends at ${positionText(axis.to)}`;
		if (tallestDrawn(shape, axis) > toNumber(yMax)) return `draws "${id}" above its scale`;
		if (!controls.includes('spread')) continue;
		const [mean, variance] = [shape.mean(), shape.variance()];
		// Every curve's μ and σ² have closed forms (spec "Number formatting"), so the marks and their lines are exact.
		if (!mean.exact || !variance.exact) return `has "${id}", whose mean or variance is not exact`;
		if (!spreadInside(mean.value, variance.value, axis)) return `draws μ ± σ past its axis on "${id}"`;
	}
	const high = gridlines.find((gridline) => compareFractions(gridline.value, yMax) > 0);
	return high ? `has the gridline ${high.label} above its scale` : null;
}

/** From and To open and land on stops their sliders reach, From never past To; the gate's own rules too. */
function stretchProblem(setup: CurveSetup): string | null {
	const { axis, gate, opening, controls } = setup;
	if (!controls.includes('from')) return null;
	const positions = stretchPositions(axis);
	if (!within(opening.from, positions.from) || !within(opening.to, positions.to) || opening.from > opening.to) return `opens on the stretch ${opening.from} to ${opening.to}, which its sliders can't show`;
	if (!gate) return null;
	if (!('from' in gate.onCheck)) return "has Check set a wait, which it has no slider for";
	const { from, to } = gate.onCheck;
	if (!within(from, positions.from)) return `has Check set From ${from}, which its slider can't reach`;
	if (!within(to, positions.to) || from > to) return `has Check set To ${to}, which its slider can't reach`;
	// A stretch that shows before Check must not open on the one Check reveals as the answer.
	if (gate.cover.kind !== 'all' && opening.from === from && opening.to === to) return 'opens on the stretch Check sets, which shows before Check';
	return null;
}

/** Every wait a stop with a stretch after it, in order, on a slider that reaches Check's; the opening is not Check's. */
function waitsProblem({ axis, waits, controls, opening, gate }: CurveSetup): string | null {
	const drawn = controls.includes('waited');
	if (!waits) return drawn ? 'offers Minutes already waited with no minutes to have waited' : null;
	if (!drawn) return 'has waits but no Minutes already waited slider';
	if (axis.kind !== 'continuous') return 'needs a continuous axis for its waits';
	const stops = stopsOf(axis);
	const offStop = waits.find((wait) => !stops.some((stop) => compareFractions(stop, wait) === 0));
	if (offStop) return `offers ${positionText(offStop)} minutes waited, which is not a stop`;
	if (waits.some((wait, index) => index > 0 && compareFractions(wait, waits[index - 1]) <= 0)) return 'lists its waits out of order';
	const tooLate = waits.find((wait) => compareFractions(wait, axis.to) >= 0);
	if (tooLate) return `offers ${positionText(tooLate)} minutes waited, which leave no stretch on its axis`;
	if (!within(opening.waited, waits.length)) return `opens on wait ${opening.waited}, which its slider can't show`;
	if (!gate) return null;
	if (!('waited' in gate.onCheck)) return 'has Check set From and To, which it has no sliders for';
	if (!within(gate.onCheck.waited, waits.length)) return `has Check set wait ${gate.onCheck.waited}, which its slider can't reach`;
	return opening.waited === gate.onCheck.waited ? 'opens on the wait Check sets, which shows before Check' : null;
}

/** Every curve, outline and lump after every wait, before and after Check, on the scale. */
function waitedDrawingProblem({ axis, waits, presets, yMax }: CurveSetup): string | null {
	if (!waits || axis.kind !== 'continuous') return null;
	for (const { shape } of presets) {
		for (const wait of waits) {
			for (const revealed of [false, true]) {
				const { gone, left, startOutline, lump } = waitedView(shape, axis, wait, revealed);
				const tallest = Math.max(lump / toNumber(axis.step), ...[...gone, ...left, ...(startOutline ?? [])].map(([, height]) => height));
				if (tallest > toNumber(yMax)) return `draws the curve after ${positionText(wait)} minutes waited above its scale`;
			}
		}
	}
	return null;
}

/** Throws, naming the setup and its first problem; returns the setup when every reachable state is sound. */
export function validateCurveSetup(setup: CurveSetup): CurveSetup {
	validateCurveAxis(setup.axis, setup.id);
	const problem = controlsProblem(setup) ?? stagesProblem(setup) ?? presetsProblem(setup) ?? drawingProblem(setup) ?? curveGateProblem(setup) ?? stretchProblem(setup) ?? waitsProblem(setup) ?? waitedDrawingProblem(setup);
	if (problem) throw new Error(`DistributionCurve: setup "${setup.id}" ${problem}.`);
	return setup;
}

for (const setup of Object.values(CURVE_SETUPS)) if (setup) validateCurveSetup(setup);

/** The setup for a known id; throws for one whose setup isn't built yet, so a page can't render an empty board. */
export function getCurveSetup(id: CurveSetupId): CurveSetup {
	const setup = CURVE_SETUPS[id];
	if (!setup) throw new Error(`DistributionCurve: setup "${id}" is not built yet.`);
	return setup;
}
