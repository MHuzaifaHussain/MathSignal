// Every sentence of the bent coin's flips, beta-flips (decision 0035): status, the counts and height readouts, verdicts
// and table, as { visible, spoken } pairs built from parts, so the two halves can't drift. A height is never called a
// chance here, and no sentence gives an area below a value or a running total: those are beta-sure's question. Every
// number goes through chanceNumbers.ts; curveDescribe.ts picks this copy and adds what every setup shares.
import { fraction, type Fraction } from '../boardMath.ts';
import { terminatesWithin } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { amountCell, amountLine, CHANCE_PLACES, namedAmountLine, ratioLine, ROUNDED_TABLE_SENTENCE } from '../distributionBoard/chanceNumbers.ts';
import type { Exactness } from '../distributionBoard/density.ts';
import { gateVerdictLead } from '../distributionBoard/guessGate.ts';
import { EQUALS, line, NO_BREAK_SPACE } from '../distributionBoard/spokenParts.ts';
import { bareFraction, stopsOf } from './curveAxis.ts';
import type { CurveCopy, CurveSliderId, CurveTable } from './curveDescribe.ts';
import { beliefAfter } from './curveSetups.ts';
import { asksGuess, curveSetupOf, shapeOf, type CurveState } from './curveState.ts';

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

/** A height with its fraction kept: "5/4 = 1.25", "3/16 = 0.1875", "693/256 ≈ 2.7070", "1". */
function heightWithFraction(height: Fraction): SpokenLine {
	const decimal = amountLine(height);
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

const titles = () => ({ unit: "The coin's chance of heads", heightUnit: 'Height' });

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

function tableBody(state: CurveState): SpokenLine {
	const body = line(`It lists the height of the curve ${EVERY_SIXTEENTH} from 0 to 1.`);
	const rounded = stopsOf(curveSetupOf(state).axis).some((x) => amountCell(heightAt(state, x)).visible.startsWith('≈'));
	return rounded ? line(body, ' ', ROUNDED_TABLE_SENTENCE) : body;
}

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
	counts,
	verdict,
	scope: () => null,
	table,
	tableBody,
	stopText,
};
