// Every sentence of the running-total stairs, cdf-stairs (decision 0035): status, bar and running-total readouts, the
// reverse reading, verdicts, scope line and table, as { visible, spoken } pairs built from parts, so the two halves can't
// drift. What differs between counting heads and counting rolls is in stairsWords.ts. Every number goes through
// chanceNumbers.ts; curveDescribe.ts picks this copy and adds what every setup shares.
import { compareFractions, fraction, type Fraction } from '../boardMath.ts';
import { capitalize, joinWords } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { chanceTableCell, exactChance, positionLine } from '../distributionBoard/chanceNumbers.ts';
import { gateVerdictLead } from '../distributionBoard/guessGate.ts';
import { EQUALS, line, NO_BREAK_SPACE } from '../distributionBoard/spokenParts.ts';
import type { SupportAxis } from '../distributionBoard/supportAxis.ts';
import type { CurveCopy, CurveSliderId, CurveTable } from './curveDescribe.ts';
import { axisOf, STAGE_LABELS, type StairsPreset } from './curveSetups.ts';
import { activePreset, asksGuess, asStairs, chanceBack, checkedPreset, curveSetupOf, readingAt, readStops, type CurveState } from './curveState.ts';
import { totalName, withRounding } from './sharedCopy.ts';
import { barAt, firstReach, lastBarBy, readingStops, type StairsModel } from './stairsModel.ts';
import { lumpColumn, wordsFor, type StairsWords } from './stairsWords.ts';

/** Every preset has steps too short for an open dot (runningTotal.ts). */
const SMALL_STEPS = 'Very small steps show only the filled dot.';
const F_OF_K = totalName(line('k'));

const presetNow = (state: CurveState): StairsPreset => asStairs(activePreset(state));

/** The axis of a preset, the one showing unless another is named: the verdict stays about the preset the guess was. */
function supportOf(state: CurveState, preset = presetNow(state)): SupportAxis {
	const axis = axisOf(curveSetupOf(state).axis, preset);
	if (axis.kind !== 'discrete') throw new Error(`stairsCopy: setup "${state.setupId}" needs a discrete axis`);
	return axis.support;
}

const wordsNow = (state: CurveState): StairsWords => wordsFor(presetNow(state), supportOf(state));
const modelOf = (state: CurveState): StairsModel => presetNow(state).model;
const whole = (value: number): Fraction => fraction(value, 1);
/** The bar one value before this one, or null at the first. */
const barBefore = (model: StairsModel, value: number) => barAt(model, whole(value - 1));

/** How many: "2.5 heads", "1 roll", "−0.5 heads". */
function amount(state: CurveState, x: Fraction): SpokenLine {
	const { unit } = supportOf(state);
	return line(positionLine(x), ' ', compareFractions(x, whole(1)) === 0 ? unit.one : unit.many);
}

/** "F(2.5)" / "F of 2.5". */
const nameAt = (x: Fraction): SpokenLine => totalName(positionLine(x));

/** "F(2.5) = 11/16 = 0.6875". */
const totalWithValue = (words: StairsWords, model: StairsModel, x: Fraction): SpokenLine => words.total(nameAt(x), lastBarBy(model, x));

// ---- Status and labels ----

function status(state: CurveState): SpokenLine {
	const { variable, unit } = supportOf(state);
	const facts = line(`${wordsNow(state).experiment} `, variable, ` counts the ${unit.many}.`);
	return asksGuess(state) ? line(facts, ' Pick your guess for the running total at 2.5 heads, then press Check.') : facts;
}

function boardLabel(state: CurveState): string {
	const { bars, stairsNote } = wordsNow(state);
	if (asksGuess(state)) return `${bars} Read a bar with the Read at slider. Set Your guess for the running total at 2.5 heads, then press Check to see the running total.`;
	const presets = joinWords(curveSetupOf(state).presets.map(({ label }) => label.spoken));
	const stages = `between ${STAGE_LABELS.bars} and ${STAGE_LABELS.running} with Show as,`;
	if (state.stage === 'bars') return `${bars} Read a bar with Read at, switch ${stages} and switch presets between ${presets}.`;
	return `A running total of chance, drawn as stairs: each step is one bar, with a filled dot at the top of each step and an open dot at its bottom. Switch ${stages} read it at a point with Read at, or read back from a chance u, a number from 0 to 1, with Read back from a chance, and switch presets between ${presets}.${stairsNote} ${SMALL_STEPS}`;
}

const titles = (state: CurveState) => ({
	unit: wordsNow(state).axisTitle,
	...(state.stage === 'running' ? { heightUnit: STAGE_LABELS.running } : {}),
});

// ---- Readouts ----

/** The bar at the reading, or where the reading stands when no bar is there. It never names a running total. */
function barLine(state: CurveState): SpokenLine {
	const model = modelOf(state);
	const words = wordsNow(state);
	const x = readingAt(state);
	const bar = barAt(model, x);
	if (bar) return line(`${capitalize(words.valueName(bar.value))}: `, words.chance(bar), '.');
	const at = line(amount(state, x), ': ');
	const before = lastBarBy(model, x);
	if (!before) return line(at, 'left of every bar.');
	const after = barAt(model, whole(before.value + 1));
	if (after) return line(at, `between ${words.twoBars(before.value, after.value)}.`);
	return line(at, model.lump ? `between the bar for ${words.valueName(before.value)} and ${lumpColumn(supportOf(state))}.` : 'right of every bar.');
}

/** The step at a value, or why the running total holds still between values. */
function stepLine(state: CurveState): SpokenLine {
	const model = modelOf(state);
	const words = wordsNow(state);
	const x = readingAt(state);
	const at = positionLine(x);
	const bar = lastBarBy(model, x);
	if (!bar) return line('No value lies at or below ', at, '.');
	const name = words.valueName(bar.value);
	if (barAt(model, x)) {
		const { before, after, pause } = words.levels(barBefore(model, bar.value), bar);
		return line(`Step at ${name}: the running total jumps by `, words.chance(bar), ', from ', before, pause, ' to ', after, '.');
	}
	if (barAt(model, whole(bar.value + 1))) return line(`Flat since ${name}: no value lies between ${bar.value} and `, at, '.');
	// Past the last bar a lump still holds a share, so the running total is not 1 yet.
	if (words.rest) return line(`Flat since ${name}: the rest, `, words.rest, `, is in ${lumpColumn(supportOf(state))}; with it the total is 1.`);
	return line('Every value lies at or below ', at, '.');
}

/** From a chance back to the value where the running total first reaches it, or past the last bar into the lump. */
function backLine(state: CurveState): SpokenLine {
	const model = modelOf(state);
	const words = wordsNow(state);
	const u = chanceBack(state);
	const shown = positionLine(u);
	const lead = line('u', EQUALS, shown, ': the running total ');
	const value = firstReach(model, u);
	if (value === 'lump') {
		const last = model.bars[model.bars.length - 1];
		return line(lead, 'is still ', words.total(nameAt(whole(last.value)), last), ` at ${words.valueName(last.value)}, below `, shown, `, so u lands in ${lumpColumn(supportOf(state))}.`);
	}
	const bar = barAt(model, whole(value));
	if (!bar) throw new Error(`stairsCopy: no bar stands at ${value}, where the running total reaches the chance read back`);
	// The board opens Read back on this chance, so its line is the one that says what u is.
	const named = state.readBack === curveSetupOf(state).readBack?.opening ? line('the chance ', shown) : shown;
	const reaches = line(lead, 'first reaches ', named, ` at ${words.valueName(value)}: `);
	const earlier = barBefore(model, value);
	const { before, after, pause } = words.levels(earlier, bar);
	const reached = line(nameAt(whole(value)), EQUALS, after, pause);
	if (!earlier) return line(reaches, reached, ' already reaches it.');
	return line(reaches, nameAt(whole(earlier.value)), EQUALS, before, pause, ' is below it, and ', reached, ' is not.');
}

function readouts(state: CurveState): SpokenLine[] {
	if (state.stage === 'bars') return [barLine(state)];
	if (state.reader === 'back') return [backLine(state)];
	const x = readingAt(state);
	return [line('At most ', amount(state, x), ': ', totalWithValue(wordsNow(state), modelOf(state), x), '.'), stepLine(state)];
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
const holds = (words: StairsWords, model: StairsModel, x: Fraction, before: number): SpokenLine => line(nameAt(x), EQUALS, totalWithValue(words, model, whole(before)));

/** Always in the checked preset's own words: on First six the verdict is still about heads. */
function verdict(state: CurveState): SpokenLine {
	const { gate } = curveSetupOf(state);
	if (!gate || state.guess === null) throw new Error(`stairsCopy: setup "${state.setupId}" has no guess to answer`);
	const preset = asStairs(checkedPreset(state));
	const { model } = preset;
	const support = supportOf(state, preset);
	const words = wordsFor(preset, support);
	const { x, before } = asked(state);
	const at = positionLine(x);
	const read = words.valueName(before);
	const gap = line(`no value lies between ${before} and `, at);
	const picked = gate.options.find(({ id }) => id === state.guess);
	const earlier = joinWords(model.bars.filter(({ value }) => value < before).map(({ value }) => String(value)));
	const why: Readonly<Record<string, SpokenLine>> = {
		total: line(`No value lies between ${before} and `, at, ', so the running total stays where ', read, ' left it: ', holds(words, model, x, before)),
		bar: line(picked?.label ?? '', ' is the bar for ', read, ` alone; the running total adds the bars for ${earlier} ${support.unit.many} too: `, totalWithValue(words, model, x)),
		between: line('the running total climbs only at a value ', support.variable, ' can take, and ', gap, ': ', holds(words, model, x, before)),
	};
	const reason = why[state.guess];
	if (!reason) throw new Error(`stairsCopy: setup "${state.setupId}" doesn't say why "${state.guess}" is what it is`);
	return line(gateVerdictLead(gate, state.guess), ' ', reason, '.');
}

function scope(state: CurveState): SpokenLine | null {
	const checked = asStairs(checkedPreset(state));
	if (state.preset === checked.id) return null;
	const { asked: checkedCount } = wordsFor(checked, supportOf(state, checked));
	if (checkedCount === null) throw new Error(`stairsCopy: preset "${checked.id}" has no name for its scope line`);
	const words = wordsNow(state);
	const { x, before } = asked(state);
	return line(`That verdict is for ${checkedCount}. On `, activePreset(state).label, ' ', words.alsoFlat(before, positionLine(x)), ': ', holds(words, modelOf(state), x, before), '.');
}

// ---- Table ----

/** A row for each bar, then the lump's, where the total is 1 at last. On a narrow screen "16 or more" breaks before "or" only. */
function rowsOf(state: CurveState): { name: SpokenLine; chance: Fraction; total: Fraction }[] {
	const { bars, lump: rest } = modelOf(state);
	const { lump } = supportOf(state);
	const rows = bars.map(({ value, chance, total }) => ({ name: line(String(value)), chance, total }));
	if (!lump || !rest) return rows;
	return [...rows, { name: { visible: lump.words.replace('or more', `or${NO_BREAK_SPACE}more`), spoken: lump.words }, chance: rest, total: whole(1) }];
}

function table(state: CurveState): CurveTable {
	const { caption, header } = wordsNow(state);
	const cell = (value: Fraction): SpokenLine => chanceTableCell(exactChance(value));
	const rows = rowsOf(state);
	if (asksGuess(state)) return { caption: line(`${caption}: the chance of each number of ${supportOf(state).unit.many}`), headers: [header, 'Chance'], rows: rows.map(({ name, chance }) => [name, cell(chance)]) };
	return {
		caption: line(`${caption}: each chance and the running total `, F_OF_K),
		headers: [header, 'Chance', STAGE_LABELS.running],
		rows: rows.map(({ name, chance, total }) => [name, cell(chance), cell(total)]),
	};
}

function tableBody(state: CurveState): SpokenLine {
	const { listed, ending } = wordsNow(state);
	if (asksGuess(state)) return line(`It lists ${listed} and their chances; together they add up to 1.`);
	return withRounding(line(`It lists ${listed}, their chances and the running total `, F_OF_K, `, which includes k itself; ${ending}.`), table(state).rows);
}

function stopText(state: CurveState, control: CurveSliderId, index: number): SpokenLine {
	const stop = control === 'readAt' ? readStops(state)[index] : undefined;
	if (!stop) throw new Error(`stairsCopy: setup "${state.setupId}" has no ${control} stop ${index}`);
	return amount(state, stop);
}

export const stairsCopy: CurveCopy = {
	boardLabel,
	status,
	titles,
	cover: null,
	readouts,
	spread: null,
	stretch: null,
	reading: null,
	counts: null,
	verdict,
	scope,
	table,
	tableBody,
	stopText,
};
