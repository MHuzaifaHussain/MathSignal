// The count and sums modes' one number formatter (decision 0027 item 2). Exact values print exactly, floats print "≈"
// and 4 places, and "≈" marks every rounded number and only those. Exactness comes from the input's kind, never from a
// float's digits. Every rounding goes through boardText, so this module holds the rules, not a second engine. The
// published modes keep numberFormat.ts and its two-place sentences unchanged.
import { formatFraction, fraction, squareRoot, type Fraction } from '../boardMath.ts';
import { checkedFraction, decimalText, fractionText, groupThousands, joinWords, roundedDecimalText, terminatesWithin } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { underThreshold } from './numberFormat.ts';
import { EQUALS, line, NO_BREAK_SPACE, SIGMA } from './spokenParts.ts';

/** Places of every rounded chance, amount and table cell. */
export const CHANCE_PLACES = 4;
/** Places of the in-chart μ and σ labels, the published marks' depth (rule 14). */
export const MARK_PLACES = 2;
/** Largest reduced denominator an exact chance prints as a fraction; above it the caller names the value (rule 2). */
export const MAX_SHOWN_DENOMINATOR = 10_000;
/** A printed float this close to a rounding boundary could round differently in Python (rule 10). */
export const ROUNDING_GUARD = 1e-12;

/** A chance, gap or size: an exact Fraction, or a float from a model with no exact form (Poisson). */
export type ChanceValue = { kind: 'exact'; value: Fraction } | { kind: 'float'; value: number };

/** Options of the chance writers. `places` is the 0028 hook; no batch-2 call site passes it. */
export interface ChanceOptions {
	/** The caller has written the value's expression or its name, so a large denominator may print as "≈ d.dddd". */
	named?: boolean;
	places?: number;
	/** The value may be a float so near 1 that it rounds to 1, as most of a curve's area can: it reads "above 0.9999" (decision 0035). */
	nearOne?: boolean;
}

const SUPERSCRIPT_DIGITS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];

function assertPlaces(places: number, caller: string): void {
	if (!Number.isInteger(places) || places < 1) throw new Error(`chanceNumbers.${caller}: places must be a whole number from 1 up, got ${places}`);
}

/** "under 0.0001" at 4 places, "under 0.01" at 2: the smallest printable value, from the places. */
function underText(places: number): string {
	return `under ${roundedDecimalText(fraction(1, 10 ** places), places)}`;
}

/** "above 0.9999" at 4 places, the twin of "under 0.0001": for a float that would round to 1. */
function aboveText(places: number): string {
	const scale = 10 ** places;
	return `above ${roundedDecimalText(fraction(scale - 1, scale), places)}`;
}

/** "under 0.0001": what a nonzero value below half the last place reads (rule 4). */
export const UNDER_TEXT = underText(CHANCE_PLACES);

/** The shared closing sentence of every table with a rounded cell. */
export const ROUNDED_TABLE_SENTENCE: SpokenLine = {
	visible: `Values with ≈ are rounded to ${CHANCE_PLACES} decimal places.`,
	spoken: `Values said with about are rounded to ${CHANCE_PLACES} decimal places.`,
};

/** Le Cam's bound on the slices' gap, as the pages write it. */
export const LE_CAM_BOUND_LINE: SpokenLine = { visible: '2np²', spoken: '2 n p squared' };

/** The value checked and reduced, with the error naming this module's caller. */
const reduced = (value: Fraction, caller: string): Fraction => checkedFraction(value, `chanceNumbers.${caller}`);

export function exactChance(value: Fraction): ChanceValue {
	const exact = reduced(value, 'exactChance');
	if (exact.numerator < 0) throw new Error(`chanceNumbers.exactChance: ${formatFraction(exact)} is negative`);
	return { kind: 'exact', value: exact };
}

export function floatChance(value: number): ChanceValue {
	if (!Number.isFinite(value)) throw new Error(`chanceNumbers.floatChance: ${value} is not a finite number`);
	if (value < 0) throw new Error(`chanceNumbers.floatChance: ${value} is negative`);
	return { kind: 'float', value };
}

/** A visible number text read aloud: "≈" as "about", "=" as "equals", "−" as "minus", "p/q" as "p over q". */
function spokenNumber(visible: string): string {
	return visible
		.replaceAll(NO_BREAK_SPACE, ' ')
		.replace(/^= /, 'equals ')
		.replace(/^≈ /, 'about ')
		.replaceAll(' ≈ ', ', about ')
		.replaceAll(' = ', ' equals ')
		.replaceAll('−', 'minus ')
		.replace(/(\d)\/(\d)/g, '$1 over $2');
}

const numberLine = (visible: string): SpokenLine => ({ visible, spoken: spokenNumber(visible) });

/** "1,206.5" from "1206.5": groups the whole part of a decimal text, keeping its real minus sign. */
function groupedDecimal(text: string): string {
	const negative = text.startsWith('−');
	const [whole, fractionDigits] = (negative ? text.slice(1) : text).split('.');
	const grouped = `${negative ? '−' : ''}${groupThousands(Number(whole))}`;
	return fractionDigits === undefined ? grouped : `${grouped}.${fractionDigits}`;
}

/**
 * A float's digits at `places`, with no "≈": "0.2240". Throws near a rounding boundary, where Python could round the
 * other way (rule 10), and when the value is too large for a plain decimal.
 */
function floatDigits(value: number, places: number): string {
	const scale = 10 ** places;
	const scaled = value * scale;
	if (Math.abs(scaled - Math.floor(scaled) - 0.5) / scale < ROUNDING_GUARD) {
		throw new Error(`chanceNumbers: ${value} sits within ${ROUNDING_GUARD} of a ${places}-place rounding boundary`);
	}
	const rounded = Math.round(scaled);
	if (!Number.isSafeInteger(rounded)) throw new Error(`chanceNumbers: ${value} is too large to print as a decimal`);
	return groupedDecimal(roundedDecimalText(fraction(rounded, scale), places));
}

/** True when a nonzero value would round to 0 at `places`, so it reads "under …" instead (rule 4). */
function isUnder(value: ChanceValue, places: number): boolean {
	if (value.kind === 'exact') return underThreshold(value.value.numerator, value.value.denominator, places);
	return value.value > 0 && value.value < 0.5 / 10 ** places;
}

/** A float's "≈ d.dddd" digits. "0.0000" and "1.0000" never print: a float is never exactly 0 or 1 (rule 4). */
function floatChanceDigits(value: number, places: number): string {
	const digits = floatDigits(value, places);
	if (Number(digits) === 0) throw new Error(`chanceNumbers: ${value} rounds to 0`);
	return digits;
}

const roundsToOne = (value: number, places: number): boolean => Number(floatDigits(value, places)) === 1;

function assertAtMostOne(value: ChanceValue, places: number, caller: string): void {
	const above = value.kind === 'exact' ? value.value.numerator > value.value.denominator : value.value > 1;
	if (above) throw new Error(`chanceNumbers.${caller}: a chance is at most 1, got ${describeValue(value)}`);
	if (value.kind === 'float' && roundsToOne(value.value, places)) {
		throw new Error(`chanceNumbers: ${value.value} rounds to 1`);
	}
}

const describeValue = (value: ChanceValue): string => (value.kind === 'exact' ? formatFraction(value.value) : String(value.value));

/** The parts of a chance: the exact fraction (or null) and the relation and digits that follow it. */
interface ChanceParts {
	fraction: string | null;
	relation: '=' | '≈' | 'under' | 'above' | null;
	digits: string;
}

/**
 * Rules 1 to 4 for one chance, before any relation leads it: an exact whole value ("1", "0"); a fraction up to the shown
 * denominator, with "= d" or "≈ d"; a named large-denominator value as "≈ d"; a float as "≈ d"; a tiny value "under".
 */
function chanceParts(value: ChanceValue, options: ChanceOptions, caller: string): ChanceParts {
	const places = options.places ?? CHANCE_PLACES;
	assertPlaces(places, caller);
	if (options.nearOne && value.kind === 'float' && value.value <= 1 && roundsToOne(value.value, places)) {
		return { fraction: null, relation: 'above', digits: aboveText(places) };
	}
	assertAtMostOne(value, places, caller);
	if (value.kind === 'float') {
		if (isUnder(value, places)) return { fraction: null, relation: 'under', digits: underText(places) };
		return { fraction: null, relation: '≈', digits: floatChanceDigits(value.value, places) };
	}
	const exact = reduced(value.value, caller);
	if (exact.denominator === 1) return { fraction: null, relation: null, digits: String(exact.numerator) };
	if (exact.denominator <= MAX_SHOWN_DENOMINATOR) {
		const shown = fractionText(exact);
		if (terminatesWithin(exact, places)) return { fraction: shown, relation: '=', digits: decimalText(exact, places) };
		if (isUnder(value, places)) return { fraction: shown, relation: 'under', digits: underText(places) };
		return { fraction: shown, relation: '≈', digits: roundedDecimalText(exact, places) };
	}
	if (!options.named) {
		throw new Error(`chanceNumbers.${caller}: ${formatFraction(exact)} has a denominator over ${groupThousands(MAX_SHOWN_DENOMINATOR)}; write its expression or name and pass named: true`);
	}
	if (isUnder(value, places)) return { fraction: null, relation: 'under', digits: underText(places) };
	return { fraction: null, relation: '≈', digits: roundedDecimalText(exact, places) };
}

/** Words that lead their digits themselves: "under 0.0001", "above 0.9999". */
const isBound = (relation: ChanceParts['relation']): boolean => relation === 'under' || relation === 'above';

/** The visible text after a shown fraction: " = 0.3125", " ≈ 0.1667" or ", under 0.01". */
function afterFraction(parts: ChanceParts): string {
	if (parts.relation === 'under') return `, ${parts.digits}`;
	return ` ${parts.relation} ${parts.digits}`;
}

/**
 * A chance on its own, as a table of chances would say it: "1/6 ≈ 0.1667", "5/16 = 0.3125", "1", "0"; a named
 * large-denominator value "≈ 0.0649"; a float "≈ 0.2240"; a tiny value "under 0.0001".
 */
export function chanceLine(value: ChanceValue, options: ChanceOptions = {}): SpokenLine {
	const parts = chanceParts(value, options, 'chanceLine');
	if (parts.fraction !== null) return numberLine(`${parts.fraction}${afterFraction(parts)}`);
	if (parts.relation === null || isBound(parts.relation)) return numberLine(parts.digits);
	return numberLine(`${parts.relation} ${parts.digits}`);
}

/**
 * The same chance led by its relation, for use after an expression: "= 1/6 ≈ 0.1667", "= 5/16 = 0.3125", "≈ 0.2240",
 * "is under 0.0001", "= 0". The expression before it names the value, so a large denominator prints "≈ 0.0649" without
 * `named`. Never "= ≈" (rule 8).
 */
export function chanceClause(value: ChanceValue, options: ChanceOptions = {}): SpokenLine {
	const parts = chanceParts(value, { ...options, named: true }, 'chanceClause');
	if (parts.fraction !== null) return numberLine(`= ${parts.fraction}${afterFraction(parts)}`);
	if (parts.relation === null) return numberLine(`= ${parts.digits}`);
	if (isBound(parts.relation)) return numberLine(`is ${parts.digits}`);
	return numberLine(`${parts.relation} ${parts.digits}`);
}

/**
 * A table cell (decision 0027 items 2 and 7): a terminating exact chance prints its decimal ("0.3125"); any other
 * value prints "≈ d.dddd", held to its number by a no-break space; a tiny value "under 0.0001", whose space is a named
 * break point. The row and column name the value, so a large denominator needs no `named`.
 */
export function chanceTableCell(value: ChanceValue, options: Omit<ChanceOptions, 'named'> = {}): SpokenLine {
	const parts = chanceParts(value, { ...options, named: true }, 'chanceTableCell');
	if (parts.relation === null || isBound(parts.relation)) return numberLine(parts.digits);
	if (parts.relation === '=') return numberLine(parts.digits);
	return { visible: `≈${NO_BREAK_SPACE}${parts.digits}`, spoken: `about ${parts.digits}` };
}

export function floatTableCell(value: number, options: { places?: number } = {}): SpokenLine {
	return chanceTableCell(floatChance(value), options);
}

/**
 * Where a count chain stands: in a sentence, the reduced fraction is heard after a pause ("6 over 36, equals 1 over 6");
 * in a table cell, the chain may break before its "=" only ("6/36 =", then a no-break space before "1/6").
 */
export interface CountChanceOptions {
	place?: 'sentence' | 'cell';
}

/** Sums rule 7: "6/36 = 1/6", "1/36", "6/6 = 1", "0". A count of equally likely squares, with no decimal. */
export function countChanceLine(count: number, total: number, { place }: CountChanceOptions = {}): SpokenLine {
	if (!Number.isSafeInteger(count) || !Number.isSafeInteger(total) || total < 1 || count < 0 || count > total) {
		throw new Error(`chanceNumbers.countChanceLine: need whole numbers with 0 ≤ count ≤ total and total ≥ 1, got ${count}/${total}`);
	}
	if (count === 0) return numberLine('0');
	const counted = numberLine(`${count}/${total}`);
	const shown = numberLine(formatFraction(fraction(count, total)));
	if (shown.visible === counted.visible) return counted;
	const equals = { visible: place === 'cell' ? ` =${NO_BREAK_SPACE}` : ' = ', spoken: place === 'sentence' ? ', equals ' : ' equals ' };
	return { visible: `${counted.visible}${equals.visible}${shown.visible}`, spoken: `${counted.spoken}${equals.spoken}${shown.spoken}` };
}

/**
 * The exact text of an amount (rule 5): its decimal when it terminates within 4 places ("5.5", "3,600"), else the
 * reduced fraction and its rounded value ("35/6 ≈ 5.8333").
 */
function amountText(value: Fraction, caller: string): string {
	const exact = reduced(value, caller);
	if (terminatesWithin(exact, CHANCE_PLACES)) return groupedDecimal(decimalText(exact, CHANCE_PLACES));
	if (exact.denominator > MAX_SHOWN_DENOMINATOR) {
		throw new Error(`chanceNumbers.${caller}: ${formatFraction(exact)} has a denominator over ${groupThousands(MAX_SHOWN_DENOMINATOR)}`);
	}
	return `${fractionText(exact)} ≈ ${groupedDecimal(roundedDecimalText(exact, CHANCE_PLACES))}`;
}

/** An amount or parameter (μ, σ², λ, n, r, totals): "5.5", "0.005", "35/6 ≈ 5.8333" (rule 5). */
export function amountLine(value: Fraction): SpokenLine {
	return numberLine(amountText(value, 'amountLine'));
}

/** The value checked and reduced, refusing a negative one: a height, variance or table amount is never below 0. */
function nonNegativeAmount(value: Fraction, caller: string): Fraction {
	const exact = reduced(value, caller);
	if (exact.numerator < 0) throw new Error(`chanceNumbers.${caller}: ${formatFraction(exact)} is negative`);
	return exact;
}

/** An exact amount's 4-place digits, rounded from the fraction itself, so no float guard is needed: "2.5500". */
const roundedAmountDigits = (exact: Fraction): string => groupedDecimal(roundedDecimalText(exact, CHANCE_PLACES));

/** True when a nonzero amount would round to 0, so it reads "under 0.0001" instead of "≈ 0.0000" (rule 4). */
const isUnderAmount = (exact: Fraction): boolean => isUnder({ kind: 'exact', value: exact }, CHANCE_PLACES);

/**
 * An amount after its name or expression (decision 0035): past a reduced denominator of 10,000, "≈ 2.5500" / "about
 * 2.5500" ("Tallest at 2/7: ≈ 2.5500"), or "under 0.0001" when tiny; otherwise amountLine's own form ("1.25",
 * "135/64 ≈ 2.1094"). amountLine still refuses a large denominator, because with no name before it the reader would
 * get digits with nothing saying what they are. Throws on a negative value, as amountCell does: a height or variance is
 * never below 0.
 */
export function namedAmountLine(value: Fraction): SpokenLine {
	const exact = nonNegativeAmount(value, 'namedAmountLine');
	if (exact.denominator <= MAX_SHOWN_DENOMINATOR) return numberLine(amountText(exact, 'namedAmountLine'));
	return numberLine(isUnderAmount(exact) ? UNDER_TEXT : `≈ ${roundedAmountDigits(exact)}`);
}

/**
 * A table cell for an amount that may be above 1, such as a beta height (decision 0035): a terminating value prints its
 * decimal ("1.25", "6"), any other "≈ 2.1094" with the "≈" held to its digits by a no-break space, as chanceTableCell
 * does, and a tiny value "under 0.0001". The row and column name the value, so a large denominator needs no name.
 */
export function amountCell(value: Fraction): SpokenLine {
	const exact = nonNegativeAmount(value, 'amountCell');
	if (terminatesWithin(exact, CHANCE_PLACES)) return numberLine(amountText(exact, 'amountCell'));
	if (isUnderAmount(exact)) return numberLine(UNDER_TEXT);
	const digits = roundedAmountDigits(exact);
	return { visible: `≈${NO_BREAK_SPACE}${digits}`, spoken: `about ${digits}` };
}

/** A ratio as the calculation writes it, never reduced: "5/6", "3/3600" / "3 over 3600". */
export function ratioLine(numerator: number, denominator: number): SpokenLine {
	if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || numerator < 0 || denominator < 1) {
		throw new Error(`chanceNumbers.ratioLine: needs whole numbers with a denominator from 1 up, got ${numerator}/${denominator}`);
	}
	return numberLine(`${numerator}/${denominator}`);
}

/** A grid position, never rounded: its exact decimal ("0.5"), else the bare reduced fraction ("1/3"). */
export function positionText(value: Fraction): string {
	const exact = reduced(value, 'positionText');
	return terminatesWithin(exact, CHANCE_PLACES) ? groupedDecimal(decimalText(exact, CHANCE_PLACES)) : fractionText(exact);
}

/** The same position, shown and spoken: "−35/12" / "minus 35 over 12", for a value inside a longer calculation (rule 5). */
export const positionLine = (value: Fraction): SpokenLine => numberLine(positionText(value));

/** A gap or size of at least 0: "0", "≈ 0.0256" for a float, "under 0.0001" when tiny; an exact value as amountLine. */
export function sizeLine(value: ChanceValue): SpokenLine {
	if (isUnder(value, CHANCE_PLACES)) return numberLine(UNDER_TEXT);
	if (value.kind === 'float') return numberLine(`≈ ${floatChanceDigits(value.value, CHANCE_PLACES)}`);
	return numberLine(amountText(value.value, 'sizeLine'));
}

/**
 * A list of chances (FC rule 7): exact values each as chanceLine ("1/6 ≈ 0.1667 and 1/4 = 0.25"), or floats with one
 * "about" before them ("about 0.1494, 0.2240 and 0.2240"). A mixed list, or a float too small to print, throws: write
 * those one at a time.
 */
export function listLine(values: readonly ChanceValue[]): SpokenLine {
	if (values.length === 0) throw new Error('chanceNumbers.listLine: the list is empty');
	if (values.every((value) => value.kind === 'exact')) return numberLine(joinWords(values.map((value) => chanceLine(value).visible)));
	if (!values.every((value) => value.kind === 'float')) throw new Error('chanceNumbers.listLine: a mixed list of exact and float values');
	const digits = values.map((value) => {
		assertAtMostOne(value, CHANCE_PLACES, 'listLine');
		if (isUnder(value, CHANCE_PLACES)) throw new Error(`chanceNumbers.listLine: ${value.value} is ${UNDER_TEXT}; write it on its own`);
		return floatChanceDigits(value.value, CHANCE_PLACES);
	});
	return numberLine(`about ${joinWords(digits)}`);
}

/** The radicand under "√": its decimal when it terminates ("30", "2.5"), else its fraction in parentheses. */
function radicandParts(value: Fraction): { visible: string; spoken: string } {
	if (terminatesWithin(value, CHANCE_PLACES)) {
		const text = groupedDecimal(decimalText(value, CHANCE_PLACES));
		return { visible: text, spoken: text };
	}
	const text = fractionText(value);
	return { visible: `(${text})`, spoken: spokenNumber(text) };
}

/** σ from its variance (rule 6): "√4 = 2", "√30 ≈ 5.4772", "√(35/6) ≈ 2.4152". */
export function rootLine(radicand: Fraction): SpokenLine {
	const exact = reduced(radicand, 'rootLine');
	if (exact.numerator < 0) throw new Error(`chanceNumbers.rootLine: ${formatFraction(exact)} is negative`);
	const under = radicandParts(exact);
	const root = squareRoot(exact);
	const value = root.exact ? `= ${amountText(root.value, 'rootLine')}` : `≈ ${floatDigits(root.value, CHANCE_PLACES)}`;
	const spokenValue = root.exact ? ` ${spokenNumber(value)}` : `, ${spokenNumber(value)}`;
	return { visible: `√${under.visible} ${value}`, spoken: `the square root of ${under.spoken}${spokenValue}` };
}

/** σ from its variance, for a comparison: "σ ≈ 1.4142" / "sigma about 1.4142", "σ = 2" / "sigma equals 2". */
export function sigmaLine(variance: Fraction): SpokenLine {
	const root = squareRoot(variance);
	return root.exact ? line(SIGMA, EQUALS, amountLine(root.value)) : line(SIGMA, ' ', sizeLine(floatChance(root.value)));
}

function superscript(exponent: number): string {
	return [...String(exponent)].map((digit) => SUPERSCRIPT_DIGITS[Number(digit)]).join('');
}

const isSpokenLine = (base: Fraction | SpokenLine): base is SpokenLine => 'visible' in base;

/**
 * A power, built from its parts: a whole or terminating base prints bare ("3³" / "3 to the power 3", "5.5³"); a fraction
 * or negative base, or an expression, is grouped ("(5/6)¹⁵" / "the quantity 5 over 6, all to the power 15"). Exponent 1
 * is written out ("3¹"), and there is no cap on the exponent.
 */
export function powerLine(base: Fraction | SpokenLine, exponent: number): SpokenLine {
	if (!Number.isSafeInteger(exponent) || exponent < 0) throw new Error(`chanceNumbers.powerLine: the exponent must be a whole number from 0 up, got ${exponent}`);
	const power = superscript(exponent);
	if (isSpokenLine(base)) return groupedPower(base, exponent, power);
	const exact = reduced(base, 'powerLine');
	if (exact.numerator < 0 || !terminatesWithin(exact, CHANCE_PLACES)) return groupedPower(numberLine(fractionText(exact)), exponent, power);
	const text = groupedDecimal(decimalText(exact, CHANCE_PLACES));
	return { visible: `${text}${power}`, spoken: `${text} to the power ${exponent}` };
}

function groupedPower(base: SpokenLine, exponent: number, power: string): SpokenLine {
	return { visible: `(${base.visible})${power}`, spoken: `the quantity ${base.spoken}, all to the power ${exponent}` };
}

/** e to the minus a rate: "e^(−3)" / "e to the minus 3", with a caret because 5.5 has no superscript form. */
export function expLine(rate: Fraction): SpokenLine {
	const exact = reduced(rate, 'expLine');
	if (exact.numerator <= 0) throw new Error(`chanceNumbers.expLine: the rate must be positive, got ${formatFraction(exact)}`);
	const text = positionText(exact);
	return { visible: `e^(−${text})`, spoken: `e to the minus ${spokenNumber(text)}` };
}

/** "3!" / "3 factorial". */
export function factorialLine(k: number): SpokenLine {
	if (!Number.isSafeInteger(k) || k < 0) throw new Error(`chanceNumbers.factorialLine: k must be a whole number from 0 up, got ${k}`);
	return { visible: `${k}!`, spoken: `${k} factorial` };
}

/** A value at the marks' 2 places: "=" and its decimal when exact within them, else "≈" and the rounded digits. */
function markValue(value: { exact: true; value: Fraction } | { exact: false; value: number }): string {
	if (value.exact && terminatesWithin(value.value, MARK_PLACES)) return `= ${decimalText(value.value, MARK_PLACES)}`;
	if (value.exact) return `≈ ${roundedDecimalText(value.value, MARK_PLACES)}`;
	return `≈ ${floatDigits(value.value, MARK_PLACES)}`;
}

/**
 * An in-chart mark label (rule 14), plain text because the marks are aria-hidden: "μ = 5.5", "σ ≈ 1.73", "σ = 2",
 * "Before: σ ≈ 1.41". The value is μ for 'mu' and the variance σ² for 'sigma' and 'ghost'.
 */
export function markLabel(kind: 'mu' | 'sigma' | 'ghost', value: Fraction): string {
	const exact = reduced(value, 'markLabel');
	if (kind === 'mu') return `μ ${markValue({ exact: true, value: exact })}`;
	if (exact.numerator < 0) throw new Error(`chanceNumbers.markLabel: the variance ${formatFraction(exact)} is negative`);
	const sigma = `σ ${markValue(squareRoot(exact))}`;
	return kind === 'ghost' ? `Before: ${sigma}` : sigma;
}
