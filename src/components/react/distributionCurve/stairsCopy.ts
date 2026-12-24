// Every sentence of the running-total stairs, cdf-stairs (decision 0035): status, bar and running-total readouts, the
// reverse reading, verdicts, scope line and table, as { visible, spoken } pairs built from parts, so the two halves can't
// drift. Every number goes through chanceNumbers.ts; curveDescribe.ts picks this copy and adds what every setup shares.
import { compareFractions, fraction, type Fraction } from '../boardMath.ts';
import { joinWords } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { amountLine, chanceClause, chanceTableCell, exactChance, positionLine, ratioLine, ROUNDED_TABLE_SENTENCE } from '../distributionBoard/chanceNumbers.ts';
import { gateVerdictLead } from '../distributionBoard/guessGate.ts';
import { chanceOf, EQUALS, line, withValue } from '../distributionBoard/spokenParts.ts';
import type { SupportAxis } from '../distributionBoard/supportAxis.ts';
import type { CurveCopy, CurveSliderId, CurveTable } from './curveDescribe.ts';
import { STAGE_LABELS, type CurvePreset } from './curveSetups.ts';
import { activePreset, asksGuess, asStairs, chanceBack, checkedPreset, curveSetupOf, readingAt, readStops, type CurveState } from './curveState.ts';
import { barAt, firstReach, lastBarBy, readingStops, runningTotalAt, stepAt, type StairsBar, type StairsModel } from './stairsModel.ts';

/** How sentences name each preset's experiment. */
const EXPERIMENTS: Readonly<Record<string, { coins: string; count: string }>> = {
	'coins-4': { coins: 'Four fair coins', count: 'four coins' },
	'coins-10': { coins: 'Ten fair coins', count: 'ten coins' },
};
/** Every preset has steps too short for an open dot (runningTotal.ts). */
const SMALL_STEPS = 'Very small steps show only the filled dot.';
const F_OF_K: SpokenLine = { visible: 'F(k)', spoken: 'F of k' };

function experimentOf(preset: CurvePreset): { coins: string; count: string } {
	const found = EXPERIMENTS[preset.id];
	if (!found) throw new Error(`stairsCopy: preset "${preset.id}" has no experiment to name`);
	return found;
}

function supportOf(state: CurveState): SupportAxis {
	const { axis } = curveSetupOf(state);
	if (axis.kind !== 'discrete') throw new Error(`stairsCopy: setup "${state.setupId}" needs a discrete axis`);
	return axis.support;
}

const modelOf = (state: CurveState): StairsModel => asStairs(activePreset(state)).model;
const whole = (value: number): Fraction => fraction(value, 1);

/** "2.5 heads", "1 head", "−0.5 heads". */
function heads(state: CurveState, x: Fraction): SpokenLine {
	const { unit } = supportOf(state);
	return line(positionLine(x), ' ', compareFractions(x, whole(1)) === 0 ? unit.one : unit.many);
}

/** "F(2.5)" / "F of 2.5". */
function totalName(x: Fraction): SpokenLine {
	const at = positionLine(x);
	return { visible: `F(${at.visible})`, spoken: `F of ${at.spoken}` };
}

/** "F(2.5) = 11/16 = 0.6875". */
const totalWithValue = (model: StairsModel, x: Fraction): SpokenLine => withValue(totalName(x), chanceClause(exactChance(runningTotalAt(model, x))));

/** "P(X = 2) = 3/8 = 0.375". */
const barWithValue = (state: CurveState, bar: StairsBar): SpokenLine => withValue(chanceOf(supportOf(state).variable, '=', bar.value), chanceClause(exactChance(bar.chance)));

/** A level inside a calculation, bare: "5/16", "0", "1" (0027 rule 5). */
const level = (value: Fraction): SpokenLine => (value.denominator === 1 ? amountLine(value) : ratioLine(value.numerator, value.denominator));

// ---- Status and labels ----

function status(state: CurveState): SpokenLine {
	const { variable, unit } = supportOf(state);
	const facts = line(`${experimentOf(activePreset(state)).coins} are flipped. `, variable, ` counts the ${unit.many}.`);
	return asksGuess(state) ? line(facts, ' Pick your guess for the running total at 2.5 heads, then press Check.') : facts;
}

function boardLabel(state: CurveState): string {
	const { unit } = supportOf(state);
	const bars = `${experimentOf(activePreset(state)).coins}, drawn as bars, one for each number of ${unit.many}.`;
	if (asksGuess(state)) return `${bars} Read a bar with the Read at slider. Set Your guess for the running total at 2.5 heads, then press Check to see the running total.`;
	const presets = joinWords(curveSetupOf(state).presets.map(({ label }) => label.spoken));
	const stages = `between ${STAGE_LABELS.bars} and ${STAGE_LABELS.running} with Show as,`;
	if (state.stage === 'bars') return `${bars} Read a bar with Read at, switch ${stages} and switch presets between ${presets}.`;
	return `A running total of chance, drawn as stairs: each step is one bar, with a filled dot at the top of each step and an open dot at its bottom. Switch ${stages} read it at a point with Read at, or read back from a chance u, a number from 0 to 1, with Read back from a chance, and switch presets between ${presets}. ${SMALL_STEPS}`;
}

const titles = (state: CurveState) => ({
	unit: `Number of ${supportOf(state).unit.many}`,
	...(state.stage === 'running' ? { heightUnit: STAGE_LABELS.running } : {}),
});

// ---- Readouts ----

/** The bar at the reading, or where the reading stands when no bar is there. It never names a running total. */
function barLine(state: CurveState): SpokenLine {
	const model = modelOf(state);
	const x = readingAt(state);
	const at = line(heads(state, x), ': ');
	const bar = barAt(model, x);
	if (bar) return line(at, barWithValue(state, bar), '.');
	const before = lastBarBy(model, x);
	if (!before) return line(at, 'left of every bar.');
	const after = barAt(model, whole(before.value + 1));
	return line(at, after ? `between the bars for ${before.value} and ${after.value} ${supportOf(state).unit.many}.` : 'right of every bar.');
}

/** The step at a value, or why the running total holds still between values. */
function stepLine(state: CurveState): SpokenLine {
	const model = modelOf(state);
	const x = readingAt(state);
	const at = positionLine(x);
	const before = lastBarBy(model, x);
	if (!before) return line('No value lies at or below ', at, '.');
	if (barAt(model, x)) {
		const step = stepAt(model, before.value);
		return line('Step at ', heads(state, x), ': the running total jumps by ', barWithValue(state, before), ', from ', level(step.before), ' to ', level(step.after), '.');
	}
	if (!barAt(model, whole(before.value + 1))) return line('Every value lies at or below ', at, '.');
	return line('Flat since ', heads(state, whole(before.value)), `: no value lies between ${before.value} and `, at, '.');
}

/** From a chance back to the value where the running total first reaches it. */
function backLine(state: CurveState): SpokenLine {
	const model = modelOf(state);
	const u = chanceBack(state);
	const value = firstReach(model, u);
	if (value === 'lump') throw new Error(`stairsCopy: the running total of "${state.preset}" never reaches the chance read back`);
	const shown = positionLine(u);
	// The board opens Read back on this chance, so its line is the one that says what u is.
	const named = state.readBack === curveSetupOf(state).readBack?.opening ? line('the chance ', shown) : shown;
	const reaches = line('u', EQUALS, shown, ': the running total first reaches ', named, ' at ', heads(state, whole(value)), ': ');
	const { before, after } = stepAt(model, value);
	const reached = line(totalName(whole(value)), EQUALS, level(after));
	if (value === model.bars[0].value) return line(reaches, reached, ' already reaches it.');
	return line(reaches, totalName(whole(value - 1)), EQUALS, level(before), ' is below it, and ', reached, ' is not.');
}

function readouts(state: CurveState): SpokenLine[] {
	if (state.stage === 'bars') return [barLine(state)];
	if (state.reader === 'back') return [backLine(state)];
	const x = readingAt(state);
	return [line('At most ', heads(state, x), ': ', totalWithValue(modelOf(state), x), '.'), stepLine(state)];
}

// ---- Verdict and scope ----

/** What the question asked: the reading Check sets on the opening preset, and the last value before it. */
function asked(state: CurveState): { x: Fraction; before: number } {
	const { gate } = curveSetupOf(state);
	const { model } = asStairs(checkedPreset(state));
	if (!gate || !('readAt' in gate.onCheck)) throw new Error(`stairsCopy: setup "${state.setupId}" has no reading to check`);
	const x = readingStops(model)[gate.onCheck.readAt];
	const bar = lastBarBy(model, x);
	if (!bar) throw new Error(`stairsCopy: setup "${state.setupId}" asks about a reading before every value`);
	return { x, before: bar.value };
}

/** "F(2.5) = F(2) = 11/16 = 0.6875". */
const holds = (model: StairsModel, x: Fraction, before: number): SpokenLine => line(totalName(x), EQUALS, totalWithValue(model, whole(before)));

function verdict(state: CurveState): SpokenLine {
	const { gate } = curveSetupOf(state);
	if (!gate || state.guess === null) throw new Error(`stairsCopy: setup "${state.setupId}" has no guess to answer`);
	const { model } = asStairs(checkedPreset(state));
	const { x, before } = asked(state);
	const at = positionLine(x);
	const read = heads(state, whole(before));
	const gap = line(`no value lies between ${before} and `, at);
	const picked = gate.options.find(({ id }) => id === state.guess);
	const earlier = joinWords(model.bars.filter(({ value }) => value < before).map(({ value }) => String(value)));
	const why: Readonly<Record<string, SpokenLine>> = {
		total: line(`No value lies between ${before} and `, at, ', so the running total stays where ', read, ' left it: ', holds(model, x, before)),
		bar: line(picked?.label ?? '', ' is the bar for ', read, ` alone; the running total adds the bars for ${earlier} heads too: `, totalWithValue(model, x)),
		between: line('the running total climbs only at a value ', supportOf(state).variable, ' can take, and ', gap, ': ', holds(model, x, before)),
	};
	const reason = why[state.guess];
	if (!reason) throw new Error(`stairsCopy: setup "${state.setupId}" doesn't say why "${state.guess}" is what it is`);
	return line(gateVerdictLead(gate, state.guess), ' ', reason, '.');
}

function scope(state: CurveState): SpokenLine | null {
	const checked = checkedPreset(state);
	if (state.preset === checked.id) return null;
	const { x, before } = asked(state);
	return line(`That verdict is for ${experimentOf(checked).count}. On `, activePreset(state).label, ` no value lies between ${before} and `, positionLine(x), ' either: ', holds(modelOf(state), x, before), '.');
}

// ---- Table ----

function table(state: CurveState): CurveTable {
	const { unit } = supportOf(state);
	const { coins } = experimentOf(activePreset(state));
	const { bars } = modelOf(state);
	const chances = bars.map(({ value, chance }) => [String(value), chanceTableCell(exactChance(chance))]);
	if (asksGuess(state)) return { caption: line(`${coins}: the chance of each number of ${unit.many}`), headers: ['Heads', 'Chance'], rows: chances };
	return {
		caption: line(`${coins}: each chance and the running total `, F_OF_K),
		headers: ['Heads', 'Chance', STAGE_LABELS.running],
		rows: chances.map((row, index) => [...row, chanceTableCell(exactChance(bars[index].total))]),
	};
}

function tableBody(state: CurveState): SpokenLine {
	const { unit } = supportOf(state);
	const { bars } = modelOf(state);
	const values = `It lists ${bars[0].value} to ${bars[bars.length - 1].value} ${unit.many}`;
	if (asksGuess(state)) return line(`${values} and their chances; together they add up to 1.`);
	const body = line(`${values}, their chances and the running total `, F_OF_K, ', which includes k itself; the last running total is 1.');
	const rounded = table(state).rows.flat().some((cell) => typeof cell !== 'string' && cell.visible.startsWith('≈'));
	return rounded ? line(body, ' ', ROUNDED_TABLE_SENTENCE) : body;
}

function stopText(state: CurveState, control: CurveSliderId, index: number): SpokenLine {
	const stop = control === 'readAt' ? readStops(state)[index] : undefined;
	if (!stop) throw new Error(`stairsCopy: setup "${state.setupId}" has no ${control} stop ${index}`);
	return heads(state, stop);
}

export const stairsCopy: CurveCopy = {
	boardLabel,
	status,
	titles,
	cover: null,
	readouts,
	spread: null,
	stretch: null,
	verdict,
	scope,
	table,
	tableBody,
	stopText,
};
