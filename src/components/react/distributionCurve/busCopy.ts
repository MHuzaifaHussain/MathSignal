// Every sentence of the exponential bus boards (decision 0035, E), bus-wait's and then bus-memory's: status, readouts,
// verdicts, scope lines and tables, as { visible, spoken } pairs built from parts, so the two halves can't drift. Every
// number goes through chanceNumbers.ts; curveDescribe.ts picks each copy and adds what every setup shares.
import { addFractions, compareFractions, divideFractions, fraction, multiplyFractions, squareRoot, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { amountLine, chanceClause, chanceLine, chanceTableCell, expLine, floatChance, positionText, ratioLine, ROUNDED_TABLE_SENTENCE, sigmaLine, sizeLine, exactChance, type ChanceValue } from '../distributionBoard/chanceNumbers.ts';
import type { Exactness } from '../distributionBoard/density.ts';
import { gateVerdictLead } from '../distributionBoard/guessGate.ts';
import { aside, byFormula, chanceOf, EQUALS, LAMBDA, line, MU, NO_BREAK_SPACE, PAUSE, SIGMA, withValue } from '../distributionBoard/spokenParts.ts';
import { stopAt as axisStop, stopsOf, type ContinuousAxis } from './curveAxis.ts';
import type { CurveCopy, CurveSliderId, CurveTable } from './curveDescribe.ts';
import { exponentialMedian, shareBetween, type CurveShape } from './curveShapes.ts';
import type { CurvePreset } from './curveSetups.ts';
import { activePreset, asksGuess, curveSetupOf, minutesWaited, presetById, shapeOf, toIsBeyond, visibleGhost, type CurveState } from './curveState.ts';
import { shareGiven, survivalGiven } from './waitedView.ts';

const ONE_OVER_LAMBDA: SpokenLine = { visible: '1/λ', spoken: '1 over lambda' };
const ONE_OVER_LAMBDA_SQUARED: SpokenLine = { visible: '1/λ²', spoken: '1 over lambda squared' };
// "log of 2, divided by lambda", so it isn't heard as the log of 2/λ.
const LOG_TWO_OVER_LAMBDA: SpokenLine = { visible: 'log 2/λ', spoken: 'log of 2, divided by lambda,' };
const MINUTES_SQUARED: SpokenLine = { visible: 'minutes²', spoken: 'minutes squared' };
/** The three stretches the guess names, as stop positions: 0 to 2.5, 5 to 7.5 and 10 to 12.5 minutes. */
const GUESSED_STRETCHES: readonly (readonly [number, number])[] = [
	[0, 1],
	[2, 3],
	[4, 5],
];

function waitAxis(state: CurveState): ContinuousAxis {
	const { axis } = curveSetupOf(state);
	if (axis.kind !== 'continuous' || !axis.lump) throw new Error(`busCopy: setup "${state.setupId}" needs a continuous axis with a lump`);
	return axis;
}

const exactOf = (value: Exactness, what: string): Fraction => {
	if (!value.exact) throw new Error(`busCopy: the ${what} has a closed form and must be exact`);
	return value.value;
};
const chanceOfShare = (share: Exactness): ChanceValue => (share.exact ? exactChance(share.value) : floatChance(share.value));

/** The mean wait, 1/λ, in minutes: "every 10 minutes". */
const meanOf = (shape: CurveShape): Fraction => exactOf(shape.mean(), 'mean wait');
const rateOf = (shape: CurveShape): Fraction => divideFractions(fraction(1, 1), meanOf(shape));

/** The preset the verdict answers: Check runs before any preset is drawn, so it is the opening one. */
const checkedPreset = (state: CurveState): CurvePreset => presetById(curveSetupOf(state).presets, curveSetupOf(state).opening.preset, `DistributionCurve: setup "${state.setupId}"`);

/** "2.5 minutes", "1 minute". */
function minutes(state: CurveState, value: Fraction): string {
	const { unit } = waitAxis(state);
	return `${positionText(value)} ${value.numerator === value.denominator ? unit.one : unit.many}`;
}

const stopAt = (state: CurveState, index: number): Fraction => axisStop(waitAxis(state), index);
/** The lump column's name: "more-than-40" shown, "more than 40" spoken (a hyphen before a digit reads as a minus). */
const lumpName = (state: CurveState): SpokenLine => {
	const { words } = waitAxis(state).lump as NonNullable<ContinuousAxis['lump']>;
	return { visible: words.replaceAll(' ', '-'), spoken: words };
};

/** "0 to 2.5 minutes". */
const spanName = (state: CurveState, from: Fraction, to: Fraction): string => `${positionText(from)} to ${minutes(state, to)}`;
/** The same, for a stretch from one stop to another. */
const stretchName = (state: CurveState, [from, to]: readonly [number, number]): string => spanName(state, stopAt(state, from), stopAt(state, to));
const stretchShare = (state: CurveState, shape: CurveShape, [from, to]: readonly [number, number]): ChanceValue => chanceOfShare(shareBetween(shape, stopAt(state, from), stopAt(state, to)));

// ---- Status and labels ----

function status(state: CurveState): SpokenLine {
	const shape = shapeOf(state);
	const rate = rateOf(shape);
	const { variable } = waitAxis(state);
	const ask = asksGuess(state) ? ' Pick the most likely stretch, then press Check.' : '';
	return line('Buses come at random, every ', amountLine(meanOf(shape)), ' minutes on average: a rate of ', LAMBDA, EQUALS, ratioLine(rate.numerator, rate.denominator), ' per minute. ', variable, EQUALS, 'minutes from the last bus to the next.', ask);
}

function boardLabel(state: CurveState): string {
	if (asksGuess(state)) return `Waits for a bus that comes at random, every ${amountLine(meanOf(shapeOf(state))).spoken} minutes on average. Set Your guess for the most likely stretch, then press Check; the curve appears after.`;
	return `Waits for a bus that comes at random, drawn as a falling curve from 0 to ${minutes(state, waitAxis(state).to)}, with the ${lumpName(state).spoken} column hatched. Shade a stretch with From and To: its area is the chance. Show the mean and spread, and switch presets to change how often the bus comes.`;
}

/** The axis title says which share the hatched column holds: `share` finishes "the hatched column is the …". */
const titlesNaming = (state: CurveState, share: string) => ({
	unit: `Minutes from the last bus; the hatched column is the ${share}`,
	heightUnit: `Height (${waitAxis(state).per.visible})`,
});

const titles = (state: CurveState) => titlesNaming(state, `share of waits past ${minutes(state, waitAxis(state).to)}`);

// ---- Readouts ----

/** Mean, spread and median, while the spread shows (0027 item 19's order). */
function spreadLines(state: CurveState): SpokenLine[] {
	if (!state.spreadShown) return [];
	const shape = shapeOf(state);
	const variance = exactOf(shape.variance(), 'variance');
	const sigma = squareRoot(variance);
	if (!sigma.exact) throw new Error('busCopy: σ = 1/λ is exact');
	return [
		line('Mean: ', MU, EQUALS, ONE_OVER_LAMBDA, EQUALS, amountLine(meanOf(shape)), ' minutes: the curve balances there.'),
		line('Variance: ', ONE_OVER_LAMBDA_SQUARED, EQUALS, amountLine(variance), ' ', MINUTES_SQUARED, '. Standard deviation: ', SIGMA, EQUALS, ONE_OVER_LAMBDA, EQUALS, amountLine(sigma.value), ' minutes.'),
		line('Median: ', LOG_TWO_OVER_LAMBDA, ' ', sizeLine(floatChance(exponentialMedian(rateOf(shape)))), ' minutes: half the waits are shorter.'),
	];
}

function ghostLine(state: CurveState): SpokenLine | null {
	const ghost = visibleGhost(state);
	if (!ghost) return null;
	const before = presetById(curveSetupOf(state).presets, ghost.preset, `DistributionCurve: setup "${state.setupId}"`);
	return line('Before: ', sigmaLine(ghost.variance), aside(before.label), '. Now: ', sigmaLine(exactOf(shapeOf(state).variance(), 'variance')), aside(activePreset(state).label), '.');
}

function tallestLine(state: CurveState): SpokenLine {
	const peak = shapeOf(state).peak();
	if (!peak) throw new Error('busCopy: the waiting curve is tallest at 0');
	return line('Tallest at ', minutes(state, peak.at), ': ', amountLine(exactOf(peak.height, 'peak height')), ' per minute.');
}

/** The shaded stretch: its area, or from From on with the lump, or no width at all. */
function stretchLine(state: CurveState): SpokenLine {
	const shape = shapeOf(state);
	const { variable } = waitAxis(state);
	const a = stopAt(state, state.from);
	const at = positionText(a);
	if (toIsBeyond(state)) {
		const share = shape.survival(a);
		const column = line('the ', lumpName(state), ' column');
		const held = share.exact ? line('the whole curve and ', column, ' hold ') : line('the shaded area and ', column, ' hold ');
		// From the axis end on, the shaded area has no width: the column alone holds the chance.
		const holders = compareFractions(a, waitAxis(state).to) === 0 ? line(column, ' holds ') : held;
		const chance = { visible: `P(${variable.visible} > ${at})`, spoken: `the chance that ${variable.spoken} is more than ${at}` };
		return line(`From ${minutes(state, a)} on: `, holders, chanceLine(chanceOfShare(share)), ', so ', withValue(chance, chanceClause(chanceOfShare(share))), '.');
	}
	if (state.from === state.to) {
		const height = shape.heightAt(a);
		const tall = height.exact ? amountLine(height.value) : sizeLine(floatChance(height.value));
		const none = { visible: `P(${variable.visible} = ${at}) = 0`, spoken: `The chance that ${variable.spoken} is ${at} equals 0` };
		return line(`From ${at} to ${minutes(state, a)}: no width, so no area. `, none, ', although the curve is ', tall, ' per minute tall there.');
	}
	const b = stopAt(state, state.to);
	const share = chanceOfShare(shareBetween(shape, a, b));
	const chance = { visible: `P(${at} ≤ ${variable.visible} ≤ ${positionText(b)})`, spoken: `the chance that ${variable.spoken} is from ${at} to ${positionText(b)}` };
	return line(`From ${at} to ${minutes(state, b)}: the shaded area is `, chanceLine(share), ', so ', withValue(chance, chanceClause(share)), '.');
}

function totalLine(state: CurveState): SpokenLine {
	const shape = shapeOf(state);
	const axis = waitAxis(state);
	const tail = shape.tail();
	if (!tail) throw new Error('busCopy: the waiting curve has a tail past its axis');
	const drawn = chanceOfShare(shareBetween(shape, axis.from, axis.to));
	return line(`The area under the curve is 1: ${positionText(axis.from)} to ${minutes(state, axis.to)} holds `, chanceLine(drawn), `, and ${axis.lump?.words} minutes `, chanceLine(chanceOfShare(tail)), '.');
}

const readouts = (state: CurveState): SpokenLine[] => [...spreadLines(state), ghostLine(state), tallestLine(state), stretchLine(state), totalLine(state)].filter((found) => found !== null);

// ---- Verdict and scope ----

function verdict(state: CurveState): SpokenLine {
	const { gate } = curveSetupOf(state);
	if (!gate || state.guess === null) throw new Error(`busCopy: setup "${state.setupId}" has no guess to answer`);
	const shape = checkedPreset(state).shape;
	const [first, second, third] = GUESSED_STRETCHES.map((stretch) => ({ name: stretchName(state, stretch), share: chanceLine(stretchShare(state, shape, stretch)) }));
	const facts = line(`${first.name} holds `, first.share, `, ${second.name} `, second.share, `, and ${third.name} `, third.share, '.');
	const why: Readonly<Record<string, string>> = {
		zero: 'The curve is tallest at 0, so short waits are the most likely:',
		five: 'the curve falls from the start, so each later stretch holds less.',
		ten: `${minutes(state, meanOf(shape))} is the average wait, but the curve is tallest at 0, not at the average.`,
	};
	const reason = why[state.guess];
	if (!reason) throw new Error(`busCopy: setup "${state.setupId}" doesn't say why "${state.guess}" is what it is`);
	return line(gateVerdictLead(gate, state.guess), ' ', reason, ' ', facts);
}

function scope(state: CurveState): SpokenLine | null {
	const checked = checkedPreset(state);
	if (state.preset === checked.id) return null;
	const now = activePreset(state);
	const [first] = GUESSED_STRETCHES;
	return line(
		'That verdict is for buses every ',
		amountLine(meanOf(checked.shape)),
		' minutes, as on ',
		checked.label,
		'. ',
		now.label,
		`, the curve is tallest at 0 too: ${stretchName(state, first)} holds `,
		chanceLine(stretchShare(state, now.shape, first)),
		'.',
	);
}

// ---- Table ----

/** A row's name, held on one line by no-break spaces; its mark, "(shaded)", may wrap under it (", shaded" when spoken). */
function rowName(words: string, mark: 'shaded' | 'gone' | null): SpokenLine {
	const held = words.replaceAll(' ', NO_BREAK_SPACE);
	return mark ? { visible: `${held} (${mark})`, spoken: `${words}, ${mark}` } : { visible: held, spoken: words };
}

/** "10 to 12.5", the row of the stretch that starts at stop `index`. */
const rowSpan = (state: CurveState, index: number): string => `${positionText(stopAt(state, index))} to ${positionText(stopAt(state, index + 1))}`;

function table(state: CurveState): CurveTable {
	const shape = shapeOf(state);
	const axis = waitAxis(state);
	const beyond = toIsBeyond(state);
	const stretches = stopsOf(axis).length - 1;
	const shadedStretch = (index: number) => index >= state.from && (beyond || index + 1 <= state.to);
	const rows = Array.from({ length: stretches }, (_, index) => [
		rowName(rowSpan(state, index), shadedStretch(index) ? 'shaded' : null),
		chanceTableCell(stretchShare(state, shape, [index, index + 1])),
	]);
	const tail = shape.tail();
	if (!tail) throw new Error('busCopy: the waiting curve has a tail past its axis');
	return {
		caption: line('Waits for a bus every ', amountLine(meanOf(shape)), ` minutes, in ${positionText(axis.step)}-minute stretches`),
		headers: ['Minutes', 'Share'],
		rows: [...rows, [rowName(lumpName(state).spoken, beyond ? 'shaded' : null), chanceTableCell(chanceOfShare(tail))]],
	};
}

const tableBody = (state: CurveState): SpokenLine =>
	line(`It lists the share of the waits in each ${positionText(waitAxis(state).step)}-minute stretch and past ${minutes(state, waitAxis(state).to)}; together they add up to 1. `, ROUNDED_TABLE_SENTENCE);

/** From's and To's value text: "10 minutes", and To's last stop "beyond 40 minutes". */
function stopText(state: CurveState, control: CurveSliderId, index: number): string {
	const stops = stopsOf(waitAxis(state));
	if (control === 'to' && index === stops.length) return `beyond ${minutes(state, waitAxis(state).to)}`;
	if (!Number.isInteger(index) || index < 0 || index >= stops.length) throw new Error(`busCopy: ${control} has no stop ${index}`);
	return minutes(state, stops[index]);
}

export const busWaitCopy: CurveCopy = {
	boardLabel,
	status,
	titles,
	cover: () => 'The curve appears once you lock in your guess.',
	readouts,
	spread: spreadLines,
	stretch: stretchLine,
	verdict,
	scope,
	table,
	tableBody,
	stopText,
};

// ---- bus-memory: minutes already waited, and the chances given the wait ----

/** The question's further wait: the chance of more than 10 more minutes. */
const FURTHER_WAIT = fraction(10, 1);
/** After Check at 0 minutes: nothing is gone and no outline is drawn. */
const UNWAITED = 'No time waited yet: this is the starting curve.';
const LOCK_IN = 'Lock in your guess to see the chances given the wait.';

function waitedOf(state: CurveState): Fraction {
	const waited = minutesWaited(state);
	if (!waited) throw new Error(`busCopy: setup "${state.setupId}" counts no minutes already waited`);
	return waited;
}
const isStart = (waited: Fraction): boolean => waited.numerator === 0;
/** The chances given the wait show once Check has passed and there are minutes to be given. */
const givenShown = (state: CurveState): boolean => state.checked && !isStart(waitedOf(state));

/** "P(T > 10)", the chance the question starts from. */
const furtherFromStart = (state: CurveState): SpokenLine => chanceOf(waitAxis(state).variable, '>', toNumber(FURTHER_WAIT));

/** "e^(−3) ≈ 0.0498": the chance of more than `further` more minutes, whatever the wait so far. */
const memoryless = (state: CurveState, further: Fraction): SpokenLine => expLine(multiplyFractions(rateOf(shapeOf(state)), further));

/** "P(T > 20 | T > 10) = e^(−1) ≈ 0.3679, the same as P(T > 10) from the start", after `waited` minutes. */
function furtherGiven(state: CurveState, waited: Fraction): SpokenLine {
	const past = addFractions(waited, FURTHER_WAIT);
	const name = line(chanceOf(waitAxis(state).variable, '>', toNumber(past), toNumber(waited)), PAUSE);
	const chance = floatChance(survivalGiven(shapeOf(state), waited, past));
	return line(byFormula(name, memoryless(state, FURTHER_WAIT), chanceClause(chance)), ', the same as ', furtherFromStart(state), ' from the start');
}

function memoryStatus(state: CurveState): SpokenLine {
	const shape = shapeOf(state);
	const waited = waitedOf(state);
	const since = isStart(waited) ? 'A bus just left.' : `A bus left ${minutes(state, waited)} ago, and none has come since.`;
	const atStart = withValue(furtherFromStart(state), chanceClause(chanceOfShare(shape.survival(FURTHER_WAIT))));
	const facts = line('Buses come at random, every ', amountLine(meanOf(shape)), ` minutes on average. ${since} At the start, `, atStart, '.');
	if (state.checked) return facts;
	return line(facts, isStart(waited) ? '' : ' The curve still shows the chances from the start.', ` ${LOCK_IN}`);
}

/** Once the chances given the wait show, the hatched column holds its share given the wait too. */
const memoryTitles = (state: CurveState) => (givenShown(state) ? titlesNaming(state, `share past ${minutes(state, waitAxis(state).to)}, given the wait`) : titles(state));

function memoryBoardLabel(state: CurveState): string {
	const buses = `Waits for a bus every ${amountLine(meanOf(shapeOf(state))).spoken} minutes on average`;
	if (state.checked && !givenShown(state)) return `${buses}. ${UNWAITED} Set Minutes already waited to see the chances given the wait.`;
	return state.checked
		? `${buses}, given the minutes already waited. The minutes gone are a dotted line; the curve after them shows the chances given the wait, with the starting curve, moved along, as a dashed outline.`
		: `${buses}. Set Minutes already waited to turn the minutes gone into a dotted line; the rest of the curve keeps its chances from the start. Set Your guess, then press Check to see the chances given the wait.`;
}

/** The shaded stretch, the first step after the wait: its share from the start until Check, then its share given the wait. */
function memoryStretch(state: CurveState): SpokenLine {
	const shape = shapeOf(state);
	const { from, step } = waitAxis(state);
	const waited = waitedOf(state);
	const end = addFractions(waited, step);
	const lead = `From ${spanName(state, waited, end)}`;
	if (givenShown(state)) return line(`${lead}, given ${minutes(state, waited)} waited: `, chanceLine(floatChance(shareGiven(shape, waited, waited, end))), `, the same as ${spanName(state, from, addFractions(from, step))} from the start.`);
	return line(lead, state.checked ? ': ' : ', counted from the start: ', chanceLine(chanceOfShare(shareBetween(shape, waited, end))), '.');
}

function memoryReadouts(state: CurveState): SpokenLine[] {
	const shape = shapeOf(state);
	const waited = waitedOf(state);
	const stretch = memoryStretch(state);
	const gone = line(`Before ${minutes(state, waited)}: can't happen now, because no bus came.`);
	if (!state.checked) return isStart(waited) ? [stretch] : [gone, stretch];
	const further = minutes(state, FURTHER_WAIT);
	if (isStart(waited)) {
		const chance = chanceClause(chanceOfShare(shape.survival(FURTHER_WAIT)));
		return [
			line(UNWAITED),
			stretch,
			line('Expected wait: ', amountLine(meanOf(shape)), ' minutes.'),
			line(`More than ${further}: `, byFormula(furtherFromStart(state), memoryless(state, FURTHER_WAIT), chance), '.'),
		];
	}
	const { to } = waitAxis(state);
	const givenWaited = `given ${positionText(waited)} waited: `;
	const pastEnd = chanceClause(floatChance(survivalGiven(shape, waited, to)));
	return [
		gone,
		stretch,
		line(`More than ${minutes(state, to)}, ${givenWaited}`, withValue(memoryless(state, subtractFractions(to, waited)), pastEnd), '.'),
		line('Expected wait from now: ', amountLine(meanOf(shape)), ' more minutes, the same as at the start.'),
		line(`More than ${positionText(FURTHER_WAIT)} more minutes, ${givenWaited}`, furtherGiven(state, waited), '.'),
	];
}

/** Built from the wait Check sets, so it stands while the reader moves on. */
function memoryVerdict(state: CurveState): SpokenLine {
	const { gate, waits } = curveSetupOf(state);
	if (!gate || !waits || !('waited' in gate.onCheck) || state.guess === null) throw new Error(`busCopy: setup "${state.setupId}" has no guess to answer`);
	const asked = waits[gate.onCheck.waited];
	const why: Readonly<Record<string, string>> = {
		same: '',
		higher: ' no bus is ever due.',
		lower: ` the curve is low at ${minutes(state, asked)} only because most waits end before then.`,
	};
	const reason = why[state.guess];
	if (reason === undefined) throw new Error(`busCopy: setup "${state.setupId}" doesn't say why "${state.guess}" is what it is`);
	return line(gateVerdictLead(gate, state.guess), reason, ` Given no bus in the first ${minutes(state, asked)}: `, furtherGiven(state, asked), ": the wait doesn't remember the minutes gone.");
}

/** The starting shares until Check, then the shares given the wait beside the start moved along: two matching columns. */
function memoryTable(state: CurveState): CurveTable {
	const shape = shapeOf(state);
	const axis = waitAxis(state);
	const waited = waitedOf(state);
	const stops = stopsOf(axis);
	const waitedStops = stops.findIndex((stop) => compareFractions(stop, waited) === 0);
	const spans = stops.slice(1).map((_, index) => index);
	const mean = amountLine(meanOf(shape));
	const nameOf = (index: number, gone: 'gone' | null) => rowName(rowSpan(state, index), index < waitedStops ? gone : index === waitedStops ? 'shaded' : null);
	const lump = rowName(lumpName(state).spoken, null);
	if (!givenShown(state)) {
		return {
			caption: line('Waits for a bus every ', mean, ' minutes, from the start'),
			headers: ['Minutes', 'From the start'],
			rows: [...spans.map((index) => [nameOf(index, 'gone'), chanceTableCell(stretchShare(state, shape, [index, index + 1]))]), [lump, chanceTableCell(chanceOfShare(shape.survival(axis.to)))]],
		};
	}
	const given = (index: number) =>
		index < waitedStops
			? [line("can't happen"), chanceTableCell(exactChance(fraction(0, 1)))]
			: [chanceTableCell(floatChance(shareGiven(shape, waited, stops[index], stops[index + 1]))), chanceTableCell(stretchShare(state, shape, [index - waitedStops, index + 1 - waitedStops]))];
	const waitedText = minutes(state, waited);
	return {
		caption: line(`Waits after ${waitedText} with no bus, beside the start moved ${waitedText}`),
		headers: ['Minutes', 'Given the wait', 'Start, shifted'],
		rows: [...spans.map((index) => [nameOf(index, null), ...given(index)]), [lump, chanceTableCell(floatChance(survivalGiven(shape, waited, axis.to))), chanceTableCell(chanceOfShare(shape.survival(subtractFractions(axis.to, waited))))]],
	};
}

function memoryTableBody(state: CurveState): SpokenLine {
	const { step, to } = waitAxis(state);
	const stretches = `each ${positionText(step)}-minute stretch and past ${minutes(state, to)}`;
	if (!givenShown(state)) return line(`It lists the share of the waits in ${stretches}, counted from the start; together they add up to 1. `, ROUNDED_TABLE_SENTENCE);
	const waited = minutes(state, waitedOf(state));
	return line(`It lists ${stretches}, given ${waited} waited, beside the shares from the start moved ${waited} later; the two columns match row for row. `, ROUNDED_TABLE_SENTENCE);
}

/** "Minutes already waited"'s value text: "10 minutes". */
function waitText(state: CurveState, control: CurveSliderId, index: number): string {
	const wait = control === 'waited' ? curveSetupOf(state).waits?.[index] : undefined;
	if (!wait) throw new Error(`busCopy: setup "${state.setupId}" has no ${control} stop ${index}`);
	return minutes(state, wait);
}

export const busMemoryCopy: CurveCopy = {
	boardLabel: memoryBoardLabel,
	status: memoryStatus,
	titles: memoryTitles,
	cover: null,
	readouts: memoryReadouts,
	spread: null,
	stretch: memoryStretch,
	verdict: memoryVerdict,
	// The verdict names its own wait, and no preset can change what its numbers describe.
	scope: () => null,
	table: memoryTable,
	tableBody: memoryTableBody,
	stopText: waitText,
};
