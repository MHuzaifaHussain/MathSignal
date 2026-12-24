// Every sentence of the poured sand, cdf-sand (decision 0035): status, height and running-total readouts, verdicts, scope
// lines and table, as { visible, spoken } pairs built from parts, so the two halves can't drift. Every number goes
// through chanceNumbers.ts; curveDescribe.ts picks this copy and adds what every setup shares.
import { compareFractions, toNumber, type Fraction } from '../boardMath.ts';
import { joinWords } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { amountCell, amountLine, chanceClause, chanceTableCell, exactChance, positionLine, positionText, ROUNDED_TABLE_SENTENCE } from '../distributionBoard/chanceNumbers.ts';
import type { Exactness } from '../distributionBoard/density.ts';
import { gateVerdictLead } from '../distributionBoard/guessGate.ts';
import { EQUALS, line, withValue } from '../distributionBoard/spokenParts.ts';
import { stopsOf, type ContinuousAxis } from './curveAxis.ts';
import type { CurveCopy, CurveSliderId, CurveTable } from './curveDescribe.ts';
import type { CurveShape } from './curveShapes.ts';
import { STAGE_LABELS, type CurvePreset } from './curveSetups.ts';
import { activePreset, asksGuess, checkedPreset, curveSetupOf, readingAt, readStops, shapeOf, shapeOfPreset, type CurveState } from './curveState.ts';

/** How sentences name each pile, and how its sand lies. */
const PILES: Readonly<Record<string, { name: string; poured: string }>> = {
	even: { name: 'Even sand', poured: 'spread evenly' },
	heap: { name: 'The Sand heap', poured: 'poured' },
	lopsided: { name: 'The Lopsided heap', poured: 'poured' },
};
const F_OF_X: SpokenLine = { visible: 'F(x)', spoken: 'F of x' };

function pileOf(preset: CurvePreset): { name: string; poured: string } {
	const found = PILES[preset.id];
	if (!found) throw new Error(`sandCopy: preset "${preset.id}" has no pile to name`);
	return found;
}

function rulerOf(state: CurveState): ContinuousAxis {
	const { axis } = curveSetupOf(state);
	if (axis.kind !== 'continuous') throw new Error(`sandCopy: setup "${state.setupId}" needs a continuous axis`);
	return axis;
}

const exactOf = (value: Exactness): Fraction => {
	if (!value.exact) throw new Error('sandCopy: every height and running total of the sand is exact');
	return value.value;
};

/** "1.5 cm". */
const cm = (state: CurveState, x: Fraction): string => `${positionText(x)} ${rulerOf(state).unit.many}`;
/** "5/12 ≈ 0.4167 per cm". */
const perCm = (state: CurveState, height: Fraction): SpokenLine => line(amountLine(height), ' ', rulerOf(state).per);
const heightAt = (state: CurveState, x: Fraction): Fraction => exactOf(shapeOf(state).heightAt(x));
const totalAt = (state: CurveState, x: Fraction): Fraction => exactOf(shapeOf(state).cdf(x));

// ---- Status and labels ----

function status(state: CurveState): SpokenLine {
	const { name, poured } = pileOf(activePreset(state));
	const ask = asksGuess(state) ? ' Pick where the running total climbs fastest, then press Check.' : '';
	return line(`${name}: one bag of sand ${poured} along a ${cm(state, rulerOf(state).to)} ruler. `, rulerOf(state).variable, EQUALS, 'where one grain, picked at random, lies.', ask);
}

function boardLabel(state: CurveState): string {
	const poured = `Sand poured along a ${cm(state, rulerOf(state).to)} ruler, drawn as a curve`;
	if (asksGuess(state)) return `${poured}. Read the height of the pile with the Read at slider. Set Your guess for where the running total climbs fastest, then press Check to see the running total.`;
	const presets = joinWords(curveSetupOf(state).presets.map(({ label }) => label.spoken));
	return `${poured} or as its running total, a smooth ramp from 0 to 1. Switch between ${STAGE_LABELS.curve} and ${STAGE_LABELS.running} with Show as, read both with Read at, and switch presets between ${presets}.`;
}

const titles = (state: CurveState) => ({
	unit: 'Position on the ruler (cm)',
	heightUnit: state.stage === 'running' ? STAGE_LABELS.running : `Height (${rulerOf(state).per.visible})`,
});

// ---- Readouts ----

const heightLine = (state: CurveState, x: Fraction): SpokenLine => line(`Height of the pile at ${cm(state, x)}: `, perCm(state, heightAt(state, x)), '.');

/** "F(1.5) = 23/48 ≈ 0.4792 of the sand"; at the ends "F(0) = 0, none of the sand", because "0 of the sand" is no phrase. */
function totalLine(state: CurveState, x: Fraction): SpokenLine {
	const at = positionLine(x);
	const share = totalAt(state, x);
	const words = share.numerator === 0 ? ', none of the sand' : share.numerator === share.denominator ? ', all the sand' : ` ${rulerOf(state).noun}`;
	const name: SpokenLine = { visible: `F(${at.visible})`, spoken: `F of ${at.spoken}` };
	return line(`${STAGE_LABELS.running} at ${cm(state, x)}: `, withValue(name, chanceClause(exactChance(share))), words, '.');
}

/** How fast the running total climbs at x: the height there, or at an end where the pile drops at once, the height on its one side. */
function climbLine(state: CurveState, x: Fraction): SpokenLine {
	const height = heightAt(state, x);
	const lead = `At ${cm(state, x)} the running total `;
	if (height.numerator === 0) return line(lead, 'is flat: the pile has no height there.');
	const [start, end] = shapeOf(state).support;
	if (compareFractions(x, start) === 0) return line(lead, 'starts to climb, at ', perCm(state, height), `, the height of the pile just right of ${positionText(x)}.`);
	if (compareFractions(x, end) === 0) return line(lead, 'stops climbing: the pile ends there, after ', perCm(state, height), ` just left of ${positionText(x)}.`);
	return line(lead, 'climbs at ', perCm(state, height), ', the height of the pile there.');
}

function readouts(state: CurveState): SpokenLine[] {
	const x = readingAt(state);
	return state.stage === 'running' ? [totalLine(state, x), climbLine(state, x)] : [heightLine(state, x)];
}

// ---- Verdict and scope ----

/** Where a heap is tallest, "2 cm", and how tall, "0.5 per cm"; null on a flat pile. */
function tallestOf(state: CurveState, shape: CurveShape): { at: string; height: SpokenLine } | null {
	const peak = shape.peak();
	return peak && { at: cm(state, peak.at), height: perCm(state, exactOf(peak.height)) };
}

function verdict(state: CurveState): SpokenLine {
	const { gate } = curveSetupOf(state);
	const tallest = tallestOf(state, shapeOfPreset(checkedPreset(state)));
	if (!gate || state.guess === null || !tallest) throw new Error(`sandCopy: setup "${state.setupId}" has no guess to answer`);
	const fastest = line(` It climbs fastest at ${tallest.at}, at `, tallest.height, ', the height of the pile there.');
	const why: Readonly<Record<string, SpokenLine>> = {
		one: line(`The running total climbs at the height of the pile, and the pile is tallest at ${tallest.at}: there it climbs at `, tallest.height, '.'),
		zero: line('near 0 cm the pile is almost empty, so the running total barely moves.', fastest),
		four: line('near 4 cm the running total is almost 1, but it gets there slowly, because the pile is almost empty.', fastest),
	};
	const reason = why[state.guess];
	if (!reason) throw new Error(`sandCopy: setup "${state.setupId}" doesn't say why "${state.guess}" is what it is`);
	return line(gateVerdictLead(gate, state.guess), ' ', reason);
}

function scope(state: CurveState): SpokenLine | null {
	const checked = checkedPreset(state);
	if (state.preset === checked.id) return null;
	const lead = line('That verdict is for the ', checked.label, '. On ', activePreset(state).label, ' the pile is ');
	const tallest = tallestOf(state, shapeOf(state));
	if (tallest) return line(lead, `tallest at ${tallest.at}, so the running total climbs fastest there, at `, tallest.height, '.');
	return line(lead, 'flat, so the running total climbs at ', perCm(state, heightAt(state, rulerOf(state).from)), ' everywhere: a straight ramp.');
}

// ---- Table ----

/** The running total has a column in its own view only, so the table lists what is drawn (0017). */
function table(state: CurveState): CurveTable {
	const running = state.stage === 'running';
	return {
		caption: line(`${pileOf(activePreset(state)).name}: the height of the pile at each quarter centimeter`),
		headers: ['Position', 'Height', ...(running ? [STAGE_LABELS.running] : [])],
		rows: stopsOf(rulerOf(state)).map((x) => [positionText(x), amountCell(heightAt(state, x)), ...(running ? [chanceTableCell(exactChance(totalAt(state, x)))] : [])]),
	};
}

function tableBody(state: CurveState): SpokenLine {
	const { from, to } = rulerOf(state);
	const heights = `It lists the height of the pile, in sand ${rulerOf(state).per.visible}, at every quarter centimeter from ${toNumber(from)} to ${cm(state, to)}`;
	const body = state.stage === 'running' ? line(heights, ', and the running total ', F_OF_X, ', the share of the sand left of x.') : line(heights, '.');
	const rounded = table(state).rows.flat().some((cell) => typeof cell !== 'string' && cell.visible.startsWith('≈'));
	return rounded ? line(body, ' ', ROUNDED_TABLE_SENTENCE) : body;
}

function stopText(state: CurveState, control: CurveSliderId, index: number): SpokenLine {
	const stop = control === 'readAt' ? readStops(state)[index] : undefined;
	if (!stop) throw new Error(`sandCopy: setup "${state.setupId}" has no ${control} stop ${index}`);
	return line(cm(state, stop));
}

export const sandCopy: CurveCopy = {
	boardLabel,
	status,
	titles,
	cover: null,
	readouts,
	spread: null,
	stretch: null,
	counts: null,
	verdict,
	scope,
	table,
	tableBody,
	stopText,
};
