// How the count and sums modes build a sentence shown one way and spoken another (decision 0027): from parts, so the
// spoken half is never worked out from the visible one. Numbers come from chanceNumbers.ts; this holds the words
// around them.
import type { SpokenLine } from '../guided/spokenLine.ts';

export type LinePart = string | SpokenLine;

/** Holds two words on one line: "≈ 0.2240" and "(2, 5)" never break inside. Escaped, so it can't pass for a space. */
export const NO_BREAK_SPACE = '\u00a0';

/** Joins parts; a plain string is shown and spoken alike. */
export function line(...parts: readonly LinePart[]): SpokenLine {
	const half = (key: keyof SpokenLine) => parts.map((part) => (typeof part === 'string' ? part : part[key])).join('');
	return { visible: half('visible'), spoken: half('spoken') };
}

export const EQUALS: SpokenLine = { visible: ' = ', spoken: ' equals ' };
export const PLUS: SpokenLine = { visible: ' + ', spoken: ' plus ' };
export const MINUS: SpokenLine = { visible: ' − ', spoken: ' minus ' };
export const TIMES: SpokenLine = { visible: ' × ', spoken: ', times ' };
/** A breath between two relations: "the chance that T is more than 15, equals the quantity 5 over 6, …". */
export const PAUSE: SpokenLine = { visible: '', spoken: ',' };
export const OVER: SpokenLine = { visible: '/', spoken: ', over ' };
export const MU: SpokenLine = { visible: 'μ', spoken: 'mu' };
export const SIGMA: SpokenLine = { visible: 'σ', spoken: 'sigma' };
export const LAMBDA: SpokenLine = { visible: 'λ', spoken: 'lambda' };

const RELATION_WORDS = { '=': '', '≥': 'at least ', '>': 'more than ' } as const;
export type Relation = keyof typeof RELATION_WORDS;

/**
 * "P(X = 3)" / "the chance that X is 3", "P(X ≥ 16)" / "the chance that X is at least 16"; with `givenMore`,
 * "P(T = 6 | T > 5)" / "the chance that T is 6, given T is more than 5".
 */
export function chanceOf(variable: SpokenLine, relation: Relation, value: number, givenMore?: number): SpokenLine {
	const event = `${variable.spoken} is ${RELATION_WORDS[relation]}${value}`;
	if (givenMore === undefined) return { visible: `P(${variable.visible} ${relation} ${value})`, spoken: `the chance that ${event}` };
	return {
		visible: `P(${variable.visible} ${relation} ${value} | ${variable.visible} > ${givenMore})`,
		spoken: `the chance that ${event}, given ${variable.spoken} is more than ${givenMore}`,
	};
}

/**
 * An expression and the value after it, as chanceClause writes it: "P(X = 3) ≈ 0.2240" / "the chance that X is 3, about
 * 0.2240". A rounded value follows a pause; "equals" and "is under" don't need one.
 */
export function withValue(expression: SpokenLine, value: SpokenLine): SpokenLine {
	const pause = value.spoken.startsWith('about ') ? ', ' : ' ';
	return { visible: `${expression.visible} ${value.visible}`, spoken: `${expression.spoken}${pause}${value.spoken}` };
}

/**
 * A chance named, the formula it comes from, and the formula's value: "P(T = 4) = (5/6)³ × 1/6 = 125/1296 ≈ 0.0965". The
 * value is spoken after a pause whether it starts "about" or "equals", so the formula is heard as one piece.
 */
export function byFormula(name: SpokenLine, formula: SpokenLine, value: SpokenLine): SpokenLine {
	const expression = line(name, EQUALS, formula);
	return value.spoken.startsWith('equals ') ? line(expression, PAUSE, ' ', value) : withValue(expression, value);
}

/** The spoken halves of the lines there are, as one announcement; a missing line is skipped. */
export const spokenSentences = (...lines: readonly (SpokenLine | null)[]): string => lines.flatMap((found) => (found ? [found.spoken] : [])).join(' ');

/** "(Two an hour)" after a value, spoken after a pause, because a screen reader drops the parentheses. */
export function aside(name: SpokenLine): SpokenLine {
	return { visible: ` (${name.visible})`, spoken: `, ${name.spoken}` };
}
