// FunctionCurve's one number formatter (decision 0026, spec "Number formatting"). Exact values print exactly: a
// decimal of up to 9 places, else the reduced fraction and its value to 4 places ("8/3 ≈ 2.6667"). Floats print "≈"
// and 4 places. "≈" marks every rounded number and only those. Exactness comes from the input's kind, never from a
// float's digits. Every rounding goes through boardText, so this module holds FunctionCurve's rules, not a second engine.
import { formatFraction, type Fraction } from '../boardMath.ts';
import { checkedFraction, decimalText, fractionText, groupThousands, joinWords, roundedDecimalText, terminatesWithin } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';

/** Most places an exact value is written with before it becomes "p/q ≈ d.dddd" (decision 0020 item 3). */
export const EXACT_DECIMAL_PLACES = 9;
/** Places of every rounded value: a float, or the part after "≈" of an exact value that doesn't terminate. */
export const FLOAT_DECIMAL_PLACES = 4;
/** A printed float this close to a 4-place rounding boundary could round differently in Python (rule 9). */
export const ROUNDING_GUARD = 1e-12;
/** Largest denominator a non-terminating exact value may print with; no reachable state comes near it. */
export const MAX_FRACTION_DENOMINATOR = 1_000_000;
/** Largest denominator of a grid position that doesn't terminate (rule 3: To = 4/3 is the one case). */
export const MAX_POSITION_DENOMINATOR = 12;

const ROUNDING_SCALE = 10 ** FLOAT_DECIMAL_PLACES;
/** A size below half the last place would print as 0.0000, so it reads "under 0.0001" instead. */
const SIZE_FLOOR = 0.5 / ROUNDING_SCALE;
const UNDER_LAST_PLACE = `under ${(1 / ROUNDING_SCALE).toFixed(FLOAT_DECIMAL_PLACES)}`;
const ZERO_AT_PLACES = (0).toFixed(FLOAT_DECIMAL_PLACES);

export type BoardNumber = { kind: 'exact'; value: Fraction } | { kind: 'float'; value: number };

/** The value checked and reduced, with the error naming this module's caller. */
const reduced = (value: Fraction, caller: string): Fraction => checkedFraction(value, `numbers.${caller}`);

function assertPrintableDenominator(value: Fraction, caller: string): void {
	if (value.denominator <= MAX_FRACTION_DENOMINATOR) return;
	throw new Error(`numbers.${caller}: ${formatFraction(value)} has a denominator over ${groupThousands(MAX_FRACTION_DENOMINATOR)}`);
}

export function exactNumber(value: Fraction): BoardNumber {
	return { kind: 'exact', value: reduced(value, 'exactNumber') };
}

export function floatNumber(value: number): BoardNumber {
	if (!Number.isFinite(value)) throw new Error(`numbers.floatNumber: ${value} is not a finite number`);
	return { kind: 'float', value };
}

export const isExact = (n: BoardNumber): boolean => n.kind === 'exact';

/** The screen text read aloud: "−" as "minus", "p/q" as "p over q", "≈" as "about" and a leading "=" as "equals". */
function spokenLine(visible: string): SpokenLine {
	const spoken = visible
		.replace(/^= /, 'equals ')
		.replace(/^≈ /, 'about ')
		.replaceAll(' ≈ ', ', about ')
		.replaceAll('−', 'minus ')
		.replace(/(\d)\/(\d)/g, '$1 over $2');
	return { visible, spoken };
}

/** "1,024.5" from "1024.5": groups the integer part of a decimal text, keeping its real minus sign and its digits. */
function groupedDecimal(text: string): string {
	const negative = text.startsWith('−');
	const [whole, fractionDigits] = (negative ? text.slice(1) : text).split('.');
	const grouped = `${negative ? '−' : ''}${groupThousands(Number(whole))}`;
	return fractionDigits === undefined ? grouped : `${grouped}.${fractionDigits}`;
}

/** The digits after "≈" of a reduced exact value printed "p/q ≈ d" (rule 2), or null: it terminates, or rounds to 0. */
function roundedExactDigits(exact: Fraction): string | null {
	if (terminatesWithin(exact, EXACT_DECIMAL_PLACES)) return null;
	const rounded = roundedDecimalText(exact, FLOAT_DECIMAL_PLACES);
	return rounded === ZERO_AT_PLACES ? null : rounded;
}

/**
 * Rule 1, else rule 2: "13.125", "1,024"; "8/3 ≈ 2.6667"; "1/131072, under 0.0001". Reduces again, because a hand-built
 * BoardNumber literal skips exactNumber. A negative value that rounds to 0 throws, as a signed float does (rule 4).
 */
function exactText(value: Fraction): string {
	const exact = reduced(value, 'exactText');
	if (terminatesWithin(exact, EXACT_DECIMAL_PLACES)) return groupedDecimal(decimalText(exact, EXACT_DECIMAL_PLACES));
	assertPrintableDenominator(exact, 'exactText');
	const rounded = roundedExactDigits(exact);
	if (rounded !== null) return `${fractionText(exact)} ≈ ${groupedDecimal(rounded)}`;
	if (exact.numerator < 0) throw new Error(`numbers.exactText: ${formatFraction(exact)} rounds to 0`);
	return `${fractionText(exact)}, ${UNDER_LAST_PLACE}`;
}

/** True for an exact value printed "p/q ≈ d" (rule 2), the one number form a table cell may wrap inside. */
export function isRoundedExact(n: BoardNumber): boolean {
	return n.kind === 'exact' && roundedExactDigits(reduced(n.value, 'isRoundedExact')) !== null;
}

/** A float's 4-place digits with no "≈": "9.9658", "−0.2212". Throws near a rounding boundary or when it rounds to 0. */
function floatDigits(value: number): string {
	const scaled = value * ROUNDING_SCALE;
	if (Math.abs(scaled - Math.floor(scaled) - 0.5) / ROUNDING_SCALE < ROUNDING_GUARD) {
		throw new Error(`numbers: ${value} sits within ${ROUNDING_GUARD} of a ${FLOAT_DECIMAL_PLACES}-place rounding boundary`);
	}
	const magnitude = Math.abs(value).toFixed(FLOAT_DECIMAL_PLACES);
	if (!/^\d+\.\d+$/.test(magnitude)) throw new Error(`numbers: ${value} is too large to print as a decimal`);
	if (magnitude === ZERO_AT_PLACES) throw new Error(`numbers: ${value} rounds to 0`);
	return groupedDecimal(`${value < 0 ? '−' : ''}${magnitude}`);
}

function numberVisible(n: BoardNumber): string {
	return n.kind === 'exact' ? exactText(n.value) : `≈ ${floatDigits(n.value)}`;
}

/** A signed value (rules 1, 2 and 4): "0.5", "273/1024 ≈ 0.2666", "≈ −0.2212". */
export function numberLine(n: BoardNumber): SpokenLine {
	return spokenLine(numberVisible(n));
}

/** A size, never negative (a miss or a gap): as numberLine, except a float under 0.00005 reads "under 0.0001". */
export function sizeLine(n: BoardNumber): SpokenLine {
	const negative = n.kind === 'exact' ? n.value.numerator < 0 : n.value < 0;
	if (negative) throw new Error(`numbers.sizeLine: a size is never negative, got ${n.kind === 'exact' ? formatFraction(n.value) : n.value}`);
	if (n.kind === 'float' && n.value < SIZE_FLOOR) return spokenLine(UNDER_LAST_PLACE);
	return numberLine(n);
}

/** The end of an equation (rule 6): "= 3", "= 1/9 ≈ 0.1111" or "≈ 9.9658", never "= ≈". */
export function equalsLine(n: BoardNumber): SpokenLine {
	return spokenLine(n.kind === 'exact' ? `= ${exactText(n.value)}` : numberVisible(n));
}

/** True when a grid position prints (rule 3): it has an exact decimal, or its denominator is at most 12. */
export const isPrintablePosition = (value: Fraction): boolean => terminatesWithin(value, EXACT_DECIMAL_PLACES) || value.denominator <= MAX_POSITION_DENOMINATOR;

/** A grid position, never rounded (rule 3): its exact decimal, or a bare fraction with a denominator up to 12. */
export function positionLine(value: Fraction): SpokenLine {
	const exact = reduced(value, 'positionLine');
	if (terminatesWithin(exact, EXACT_DECIMAL_PLACES)) return spokenLine(exactText(exact));
	if (!isPrintablePosition(exact)) {
		throw new Error(`numbers.positionLine: ${formatFraction(exact)} is a position with no exact decimal and a denominator over ${MAX_POSITION_DENOMINATOR}`);
	}
	return spokenLine(fractionText(exact));
}

/** A bare reduced fraction, for a template that names a tiny value exactly ("just 1/32768"). */
export function fractionLine(value: Fraction): SpokenLine {
	const exact = reduced(value, 'fractionLine');
	assertPrintableDenominator(exact, 'fractionLine');
	return spokenLine(fractionText(exact));
}

/** A list (rule 7): exact values as numberLine, or "about" once before floats written without "≈". */
export function listLine(values: readonly BoardNumber[]): SpokenLine {
	if (values.length === 0) throw new Error('numbers.listLine: the list is empty');
	if (values.every((n) => n.kind === 'exact')) return spokenLine(joinWords(values.map(numberVisible)));
	const floats = values.flatMap((n) => (n.kind === 'float' ? [n.value] : []));
	if (floats.length === values.length) return spokenLine(`about ${joinWords(floats.map(floatDigits))}`);
	throw new Error('numbers.listLine: a mixed list of exact and float numbers');
}
