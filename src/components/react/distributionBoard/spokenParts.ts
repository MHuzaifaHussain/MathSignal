// How the count and sums modes build a sentence shown one way and spoken another (decision 0027): from parts, so the
// spoken half is never worked out from the visible one. Numbers come from chanceNumbers.ts; this holds the words
// around them.
import type { SpokenLine } from '../guided/spokenLine.ts';

export type LinePart = string | SpokenLine;

/** Joins parts; a plain string is shown and spoken alike. */
export function line(...parts: readonly LinePart[]): SpokenLine {
	const half = (key: keyof SpokenLine) => parts.map((part) => (typeof part === 'string' ? part : part[key])).join('');
	return { visible: half('visible'), spoken: half('spoken') };
}

export const EQUALS: SpokenLine = { visible: ' = ', spoken: ' equals ' };
export const TIMES: SpokenLine = { visible: ' × ', spoken: ', times ' };
export const OVER: SpokenLine = { visible: '/', spoken: ', over ' };
export const MU: SpokenLine = { visible: 'μ', spoken: 'mu' };
export const SIGMA: SpokenLine = { visible: 'σ', spoken: 'sigma' };
export const LAMBDA: SpokenLine = { visible: 'λ', spoken: 'lambda' };

const RELATION_WORDS = { '=': '', '≥': 'at least ', '>': 'more than ' } as const;
export type Relation = keyof typeof RELATION_WORDS;

/** "P(X = 3)" / "the chance that X is 3", "P(X ≥ 16)" / "the chance that X is at least 16". */
export function chanceOf(variable: SpokenLine, relation: Relation, value: number): SpokenLine {
	return {
		visible: `P(${variable.visible} ${relation} ${value})`,
		spoken: `the chance that ${variable.spoken} is ${RELATION_WORDS[relation]}${value}`,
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

/** "(Two an hour)" after a value, spoken after a pause, because a screen reader drops the parentheses. */
export function aside(name: SpokenLine): SpokenLine {
	return { visible: ` (${name.visible})`, spoken: `, ${name.spoken}` };
}
