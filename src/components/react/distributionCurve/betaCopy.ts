// Every sentence of the bent coin's boards (decision 0035), beta-flips' and then beta-sure's: status, readouts, verdicts,
// scope lines and tables, as { visible, spoken } pairs built from parts, so the two halves can't drift. An area is a
// chance on these boards and a height never is, and no sentence of beta-flips gives an area below a value or a running
// total: those are beta-sure's question. Every number goes through chanceNumbers.ts; curveDescribe.ts picks each copy
// and adds what every setup shares.
import { fraction, type Fraction } from '../boardMath.ts';
import { joinWords, terminatesWithin } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { amountCell, amountLine, CHANCE_PLACES, chanceClause, chanceLine, chanceTableCell, floatChance, MAX_SHOWN_DENOMINATOR, namedAmountLine, ratioLine, sigmaLine, sizeLine, type ChanceOptions } from '../distributionBoard/chanceNumbers.ts';
import type { Exactness } from '../distributionBoard/density.ts';
import { gateVerdictLead } from '../distributionBoard/guessGate.ts';
import { aside, EQUALS, line, MU, NO_BREAK_SPACE, withValue } from '../distributionBoard/spokenParts.ts';
import { bareFraction, stopAt, stopsOf, type ContinuousAxis } from './curveAxis.ts';
import type { CurveCopy, CurveSliderId, CurveTable } from './curveDescribe.ts';
import { shareBetween } from './curveShapes.ts';
import { beliefAfter, isBeliefPreset, STAGE_LABELS, type CurvePreset } from './curveSetups.ts';
import { activePreset, asksGuess, checkedPreset, curveSetupOf, readingAt, shapeOf, shapeOfPreset, type CurveState } from './curveState.ts';
import { chanceOfShare, ghostLine, runningTotalLine, totalName, varianceOf, withRounding } from './sharedCopy.ts';

const HALF = fraction(1, 2);
const EVERY_SIXTEENTH = 'at every sixteenth';

interface Flips {
	heads: number;
	tails: number;
}

const headsText = (count: number): string => `${count} ${count === 1 ? 'head' : 'heads'}`;
const tailsText = (count: number): string => `${count} ${count === 1 ? 'tail' : 'tails'}`;
/** "3 heads and 1 tail". */
const flipsText = ({ heads, tails }: Flips): string => `${headsText(heads)} and ${tailsText(tails)}`;

/** "Beta(4, 2)" / "Beta of 4 and 2" after 3 heads and 1 tail; the shown name never breaks after its comma. */
function betaName({ heads, tails }: Flips): SpokenLine {
	const [alpha, beta] = [heads + 1, tails + 1];
	return { visible: `Beta(${alpha},${NO_BREAK_SPACE}${beta})`, spoken: `Beta of ${alpha} and ${beta}` };
}

const exactOf = (value: Exactness): Fraction => {
	if (!value.exact) throw new Error('betaCopy: every height after at most 5 heads and 5 tails is exact');
	return value.value;
};

const heightAt = (state: CurveState, x: Fraction): Fraction => exactOf(shapeOf(state).heightAt(x));

/** "3/4: 135/64 ≈ 2.1094" is where a curve is tallest and how tall; null on the flat one. */
function tallestOf({ heads, tails }: Flips): { at: SpokenLine; height: SpokenLine } | null {
	const peak = beliefAfter(heads, tails).peak();
	return peak && { at: bareFraction(peak.at), height: namedAmountLine(exactOf(peak.height)) };
}

/** A height with its fraction kept: "5/4 = 1.25", "3/16 = 0.1875", "693/256 ≈ 2.7070", "1"; past a denominator of 10,000 "≈ 1.5573". */
function heightWithFraction(height: Fraction): SpokenLine {
	const decimal = namedAmountLine(height);
	if (height.denominator === 1 || !terminatesWithin(height, CHANCE_PLACES)) return decimal;
	return line(ratioLine(height.numerator, height.denominator), EQUALS, decimal);
}

// ---- Status and labels ----

/** The flips the guess is about, which Check sets. */
function askedFlips(state: CurveState): Flips {
	const { gate } = curveSetupOf(state);
	if (!gate || !('heads' in gate.onCheck)) throw new Error(`betaCopy: setup "${state.setupId}" has no flips to ask about`);
	return gate.onCheck;
}

function status(state: CurveState): SpokenLine {
	const ask = asksGuess(state) ? ` Pick where the curve will be tallest after ${flipsText(askedFlips(state))}, then press Check.` : '';
	return line(`A bent coin with an unknown chance of heads. The curve shows how believable each chance is after the flips so far.${ask}`);
}

function boardLabel(state: CurveState): string {
	const drawn = "A bent coin's chance of heads, from 0 to 1, drawn as a";
	if (asksGuess(state)) return `${drawn} flat curve: no flips yet. Set Your guess for where the curve is tallest after ${flipsText(askedFlips(state))}, then press Check.`;
	const sliders = `Set Heads seen and Tails seen, from 0 to ${curveSetupOf(state).flips} each; the curve`;
	// The flat curve has no tallest point to mark.
	if (!tallestOf(state)) return `${drawn} flat curve: no flips yet. ${sliders} adds the flips you set.`;
	return `${drawn} curve of how believable each chance is, with its tallest point marked. ${sliders} starts flat and adds the flips you set.`;
}

const AXIS_TITLE = "The coin's chance of heads";
const titles = () => ({ unit: AXIS_TITLE, heightUnit: 'Height' });

// ---- Readouts ----

/** The flips and the curve they make: "3 heads, 1 tail: Beta(4, 2). Tallest at 3/4: 135/64 ≈ 2.1094." */
function counts(state: CurveState): SpokenLine {
	const tallest = tallestOf(state);
	if (!tallest) return line('No flips yet: ', betaName(state), ', height ', amountLine(heightAt(state, HALF)), ' everywhere.');
	return line(`${headsText(state.heads)}, ${tailsText(state.tails)}: `, betaName(state), '. Tallest at ', tallest.at, ': ', tallest.height, '.');
}

/** Before Check the one line leaves out "Beta(1, 1)", which the page defines after this board. */
function readouts(state: CurveState): SpokenLine[] {
	if (asksGuess(state)) return [line('No flips yet: every chance from 0 to 1 is equally believable. Height ', amountLine(heightAt(state, HALF)), ' everywhere.')];
	return [counts(state), line('Height at ', bareFraction(HALF), ': ', heightWithFraction(heightAt(state, HALF)), '.'), line('The area under the curve is 1 for every number of flips.')];
}

// ---- Verdict ----

/** About the flips Check set, whatever the sliders show since; it names them, so it needs no scope line. */
function verdict(state: CurveState): SpokenLine {
	const { gate } = curveSetupOf(state);
	const flips = askedFlips(state);
	const tallest = tallestOf(flips);
	if (!gate || state.guess === null || !tallest) throw new Error(`betaCopy: setup "${state.setupId}" has no guess to answer`);
	const { at, height } = tallest;
	const why: Readonly<Record<string, SpokenLine>> = {
		'three-quarters': line(`${headsText(flips.heads)} in ${flips.heads + flips.tails} flips make the curve `, betaName(flips), ', tallest at ', at, ', the share of heads you saw, where it stands ', height, ' tall.'),
		half: line(bareFraction(HALF), ` is the middle of the flat curve, but ${flipsText(flips)} move the peak to `, at, ', where the curve stands ', height, ' tall.'),
		'two-thirds': line(`${flipsText(flips)} put the peak at `, at, ', the share of heads you saw; the curve stands ', height, ' tall there.'),
	};
	const reason = why[state.guess];
	if (!reason) throw new Error(`betaCopy: setup "${state.setupId}" doesn't say why "${state.guess}" is what it is`);
	return line(gateVerdictLead(gate, state.guess), ' ', reason);
}

// ---- Table ----

function table(state: CurveState): CurveTable {
	const caption = asksGuess(state) ? line(`No flips yet: the height of the flat curve ${EVERY_SIXTEENTH}`) : line(betaName(state), `, after ${flipsText(state)}: the height ${EVERY_SIXTEENTH}`);
	return { caption, headers: ['Chance', 'Height'], rows: stopsOf(curveSetupOf(state).axis).map((x) => [bareFraction(x), amountCell(heightAt(state, x))]) };
}

const tableBody = (state: CurveState): SpokenLine => withRounding(line(`It lists the height of the curve ${EVERY_SIXTEENTH} from 0 to 1.`), table(state).rows);

function stopText(state: CurveState, control: CurveSliderId, index: number): SpokenLine {
	const { flips } = curveSetupOf(state);
	if ((control !== 'heads' && control !== 'tails') || flips === null || !Number.isInteger(index) || index < 0 || index > flips) {
		throw new Error(`betaCopy: setup "${state.setupId}" has no ${control} stop ${index}`);
	}
	return line(control === 'heads' ? headsText(index) : tailsText(index));
}

export const betaFlipsCopy: CurveCopy = {
	boardLabel,
	status,
	titles,
	cover: null,
	readouts,
	spread: null,
	stretch: null,
	reading: null,
	counts,
	verdict,
	scope: () => null,
	table,
	tableBody,
	stopText,
};

// ---- beta-sure: how likely the coin's chance of heads, X, is to lie in a stretch ----

/** Beta(4, 2)'s shares past a denominator of 10,000 print after their name, and Beta(31, 11)'s may round to 1. */
const AFTER_NAME: ChanceOptions = { named: true, nearOne: true };

function chanceAxis(state: CurveState): ContinuousAxis {
	const { axis } = curveSetupOf(state);
	if (axis.kind !== 'continuous') throw new Error(`betaCopy: setup "${state.setupId}" needs a continuous axis`);
	return axis;
}

/** The flips a preset stands for. */
function seenBy(preset: CurvePreset): Flips {
	if (!isBeliefPreset(preset)) throw new Error(`betaCopy: preset "${preset.id}" stands for no flips`);
	return preset.seen;
}

const noFlips = ({ heads, tails }: Flips): boolean => heads + tails === 0;

/** "A bent coin after 3 heads and 1 tail". */
const coinAfter = (flips: Flips): string => `A bent coin ${noFlips(flips) ? 'before any flips' : `after ${flipsText(flips)}`}`;

function sureStatus(state: CurveState): SpokenLine {
	const flips = seenBy(activePreset(state));
	const ask = asksGuess(state) ? ' Pick your guess, then press Check.' : '';
	return line(`${coinAfter(flips)}: `, betaName(flips), '. ', chanceAxis(state).variable, EQUALS, `the coin's chance of heads.${ask}`);
}

function sureLabel(state: CurveState): string {
	const { gate, presets } = curveSetupOf(state);
	if (gate && asksGuess(state)) return `${coinAfter(seenBy(activePreset(state)))}. Set ${gate.question.spoken}, then press Check; the curve appears after.`;
	return `A bent coin's chance of heads, drawn as a curve of belief. Shade a stretch with From and To: its area is the chance that the coin's chance of heads lies in it. Switch to ${STAGE_LABELS.running} with Show as and read it with Read at, show the mean and spread, and switch presets between ${joinWords(presets.map(({ label }) => label.spoken))}.`;
}

const sureTitles = (state: CurveState) => ({ unit: AXIS_TITLE, heightUnit: state.stage === 'running' ? STAGE_LABELS.running : 'Height' });

/** A variance past a denominator of 10,000 is written as its formula: "31 × 11/(42² × 43) ≈ 0.0045". */
function varianceLine(state: CurveState): SpokenLine {
	const variance = varianceOf(state);
	if (variance.denominator <= MAX_SHOWN_DENOMINATOR) return amountLine(variance);
	const { heads, tails } = seenBy(activePreset(state));
	const [alpha, beta] = [heads + 1, tails + 1];
	const sum = alpha + beta;
	return withValue({ visible: `${alpha} × ${beta}/(${sum}² × ${sum + 1})`, spoken: `${alpha} times ${beta}, over ${sum} squared times ${sum + 1}` }, namedAmountLine(variance));
}

/** Mean and spread, while they show. A running total is a ramp, which balances nowhere, so there the line says that the curve does. */
function spreadLines(state: CurveState): SpokenLine[] {
	if (!state.spreadShown) return [];
	const mean = shapeOf(state).mean();
	const balances = state.stage === 'running' ? 'the curve balances there, not this running total.' : 'the curve balances there.';
	return [line('Mean: ', MU, EQUALS, amountLine(exactOf(mean)), `: ${balances}`), line('Variance: ', varianceLine(state), '. Standard deviation: ', sigmaLine(varianceOf(state)), '.')];
}

/** The shaded stretch: its area, which is the chance that X lies in it, or no width and so no chance, whatever the height there. */
function stretchLine(state: CurveState): SpokenLine {
	const axis = chanceAxis(state);
	const shape = shapeOf(state);
	const [from, to] = [stopAt(axis, state.from), stopAt(axis, state.to)];
	const [a, b] = [bareFraction(from), bareFraction(to)];
	const { variable } = axis;
	if (state.from === state.to) {
		const height = shape.heightAt(from);
		const tall = height.exact ? heightWithFraction(height.value) : sizeLine(floatChance(height.value));
		const none = { visible: `P(${variable.visible} = ${a.visible})`, spoken: `The chance that ${variable.spoken} is ${a.spoken}` };
		// Only a curve with some height there makes the chance of 0 a surprise.
		const joined = height.exact && height.value.numerator === 0 ? 'and' : 'although';
		return line('From ', a, ' to ', a, ': no width, so no area. ', none, EQUALS, `0, ${joined} the curve is `, tall, ' tall there.');
	}
	const share = chanceOfShare(shareBetween(shape, from, to));
	const chance = { visible: `P(${a.visible} ≤ ${variable.visible} ≤ ${b.visible})`, spoken: `the chance that ${variable.spoken} is from ${a.spoken} to ${b.spoken}` };
	return line('From ', a, ' to ', b, ': the shaded area is ', chanceLine(share, AFTER_NAME), ', so ', withValue(chance, chanceClause(share, AFTER_NAME)), '.');
}

function totalLine(state: CurveState): SpokenLine {
	const at = bareFraction(readingAt(state));
	return runningTotalLine(at, at, shapeOf(state).cdf(readingAt(state)), chanceAxis(state).noun);
}

const sureReadouts = (state: CurveState): SpokenLine[] => [...spreadLines(state), ghostLine(state), state.stage === 'running' ? totalLine(state) : stretchLine(state)].filter((found) => found !== null);

/** The area below 1/2 on a preset: "3/16 = 0.1875", "≈ 0.0007". */
const belowHalf = (preset: CurvePreset): SpokenLine => chanceLine(chanceOfShare(shapeOfPreset(preset).cdf(HALF)), AFTER_NAME);

function sureVerdict(state: CurveState): SpokenLine {
	const { gate } = curveSetupOf(state);
	const answer = gate?.options.find(({ id }) => id === gate.answer);
	if (!gate || !answer || state.guess === null) throw new Error(`betaCopy: setup "${state.setupId}" has no guess to answer`);
	const area = line(' 0 to ', bareFraction(HALF), ' the area is ', belowHalf(checkedPreset(state)));
	const aboutAnswer = line(area, `, ${answer.label.visible.replace(/^A/, 'a')}.`);
	const why: Readonly<Record<string, SpokenLine>> = {
		'one-in-5': line('From', area, ': four flips lean the curve right, but leave a real chance that the coin favors tails.'),
		'one-in-50': line('1 in 50 needs many more flips. From', aboutAnswer),
		'one-in-2': line('1 in 2 is the chance before any flips. Three heads and one tail tip it toward heads: from', aboutAnswer),
	};
	const reason = why[state.guess];
	if (!reason) throw new Error(`betaCopy: setup "${state.setupId}" doesn't say why "${state.guess}" is what it is`);
	return line(gateVerdictLead(gate, state.guess), ' ', reason);
}

function sureScope(state: CurveState): SpokenLine | null {
	const [checked, now] = [checkedPreset(state), activePreset(state)];
	if (now.id === checked.id) return null;
	const lead = line(`That verdict is for ${flipsText(seenBy(checked))}, as on `, checked.label, '. ');
	const flips = seenBy(now);
	if (noFlips(flips)) return line(lead, 'With no flips, half the belief lies below ', bareFraction(HALF), '.');
	return line(lead, `After ${flipsText(flips)}, the same 3 to 1 ratio, the area below `, bareFraction(HALF), ' is ', belowHalf(now), '.');
}

/** The share of each sixteenth beside the curve, and the running total at each beside the ramp, so the table lists what is drawn (0017). */
function sureTable(state: CurveState): CurveTable {
	const shape = shapeOf(state);
	const stops = stopsOf(chanceAxis(state));
	const belief = betaName(seenBy(activePreset(state)));
	if (state.stage === 'running') {
		return {
			caption: line(belief, `: the running total ${EVERY_SIXTEENTH}`),
			headers: ['Chance', STAGE_LABELS.running],
			rows: stops.map((x) => [bareFraction(x), chanceTableCell(chanceOfShare(shape.cdf(x)), { nearOne: true })]),
		};
	}
	const rowName = (x: Fraction, index: number): SpokenLine => (index >= state.from && index < state.to ? line(bareFraction(x), aside(line('shaded'))) : bareFraction(x));
	return {
		caption: line(belief, ': the share of the belief in each sixteenth'),
		headers: ['From', 'To', 'Share'],
		rows: stops.slice(1).map((to, index) => [rowName(stops[index], index), bareFraction(to), chanceTableCell(chanceOfShare(shareBetween(shape, stops[index], to)), { nearOne: true })]),
	};
}

function sureTableBody(state: CurveState): SpokenLine {
	const body =
		state.stage === 'running'
			? line('It lists the running total ', totalName(line('x')), `, the share of the belief at or below x, ${EVERY_SIXTEENTH} from 0 to 1.`)
			: line('It lists the share of the belief in each sixteenth from 0 to 1; together they add up to 1.');
	return withRounding(body, sureTable(state).rows);
}

function sureStop(state: CurveState, control: CurveSliderId, index: number): SpokenLine {
	const stop = control === 'from' || control === 'to' || control === 'readAt' ? stopsOf(chanceAxis(state))[index] : undefined;
	if (!stop) throw new Error(`betaCopy: setup "${state.setupId}" has no ${control} stop ${index}`);
	return bareFraction(stop);
}

export const betaSureCopy: CurveCopy = {
	boardLabel: sureLabel,
	status: sureStatus,
	titles: sureTitles,
	cover: () => 'The curve appears once you lock in your guess.',
	readouts: sureReadouts,
	spread: spreadLines,
	stretch: stretchLine,
	reading: totalLine,
	counts: null,
	verdict: sureVerdict,
	scope: sureScope,
	table: sureTable,
	tableBody: sureTableBody,
	stopText: sureStop,
};
