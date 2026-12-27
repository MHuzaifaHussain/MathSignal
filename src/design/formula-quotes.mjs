// Turns the quotes beside an inline formula the right way (docs/decisions/0037).
// Astro's typographer (remark-smartypants) curls quotes by the characters around them, and it can't see a formula or a
// component without text of its own, such as <Var> or <Cite>. A quote that touches one is judged by what stands on its
// far side, so an opening quote can come out as a closing one, and the "'s" after a formula as an opening one.
// src/design/formula-quotes-check.mjs checks the built pages.

/** Stands for a formula, or anything else the typographer can't see, in a line of text: Unicode's "object" character. */
export const OBJECT = '\uFFFC';
const LINE_BREAK = '\n';

/** @typedef {{ opening: string, closing: string }} QuotePair */
/** @type {QuotePair[]} */
const QUOTE_PAIRS = [
	{ opening: '“', closing: '”' },
	{ opening: '‘', closing: '’' },
];
/** What an opening quote can follow, besides a space or the start of its line. */
const BEFORE_OPENING = '([{-–—/“‘';

const isSpace = (/** @type {string | undefined} */ character) => character === undefined || /\s/.test(character);
/** Nothing but punctuation up to the next object, or since the last one. */
const TOUCHES_NEXT_OBJECT = new RegExp(`^[^\\s\\p{L}\\p{N}${OBJECT}]*${OBJECT}`, 'u');
const TOUCHES_LAST_OBJECT = new RegExp(`${OBJECT}[^\\s\\p{L}\\p{N}${OBJECT}]*$`, 'u');

/**
 * `line` with each curly quote that touches an object turned the right way; punctuation may stand between the two.
 * Every other character stays as it is, and so does the length.
 * @param {string} line text with OBJECT in the place of each formula
 */
export function turnQuotes(line) {
	let turned = '';
	for (let index = 0; index < line.length; index += 1) {
		const character = line[index];
		const pair = QUOTE_PAIRS.find(({ opening, closing }) => character === opening || character === closing);
		if (!pair || !(TOUCHES_NEXT_OBJECT.test(line.slice(index + 1)) || TOUCHES_LAST_OBJECT.test(line.slice(0, index)))) {
			turned += character;
			continue;
		}
		// The quotes before this one are already right, so a quote inside a quote reads its neighbor correctly.
		const before = turned.at(-1);
		const canOpen = (isSpace(before) || BEFORE_OPENING.includes(/** @type {string} */ (before))) && !isSpace(line[index + 1]);
		turned += canOpen ? pair.opening : pair.closing;
	}
	return turned;
}

/** Markdown elements that sit in a line of text and carry text of their own. Any other parent starts a new line. */
const INLINE_PARENTS = new Set(['emphasis', 'strong', 'delete', 'link', 'linkReference', 'mdxJsxTextElement']);

/**
 * What `node` itself adds to its line of text, or null when it is a parent to read or ends the line.
 * @param {any} node
 * @returns {string | null}
 */
function lineTextOf(node) {
	if (node.type === 'text') return node.value;
	if (node.type === 'inlineMath' || node.type === 'inlineCode') return OBJECT;
	if (node.type === 'break') return LINE_BREAK;
	return node.type === 'mdxJsxTextElement' && node.children.length === 0 ? OBJECT : null;
}

/** @param {{ node: any, value: string }[]} pieces the pieces of one line, in order */
function turnLine(pieces) {
	const turned = turnQuotes(pieces.map(({ value }) => value).join(''));
	let start = 0;
	for (const { node, value } of pieces) {
		if (node.type === 'text') node.value = turned.slice(start, start + value.length);
		start += value.length;
	}
}

/** Turns the quotes of every line of text under `parent`. @param {any} parent */
function turnQuotesUnder(parent) {
	/** @type {{ node: any, value: string }[]} */
	let line = [];
	const endLine = () => {
		turnLine(line);
		line = [];
	};
	const read = (/** @type {any} */ node) => {
		const value = lineTextOf(node);
		if (value !== null) line.push({ node, value });
		else if (INLINE_PARENTS.has(node.type)) node.children.forEach(read);
		else if (node.children) {
			endLine();
			turnQuotesUnder(node);
		}
	};
	parent.children.forEach(read);
	endLine();
}

/** remark plugin, listed after remark-math. It changes text nodes only, so code and formulas stay as they are. */
export function remarkFormulaQuotes() {
	return turnQuotesUnder;
}
