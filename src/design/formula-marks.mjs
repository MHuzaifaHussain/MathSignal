// Keeps an inline formula and the punctuation that touches it on one line (docs/decisions/0037).
// A browser may break a line on either side of KaTeX's pieces, whatever character stands there, so a full stop after a
// formula could start the next line alone, and an opening parenthesis before one could end its line.
// The styles are in src/styles/global.css; src/design/loose-marks.mjs checks the built pages.

/** Quotes count on both sides of a formula, whichever way they are curled. */
const QUOTES = '"\'“”‘’«»';
/** Marks that may not start a line. A hyphen is one of them: "k-th" would leave "-th" alone. */
export const CLOSING_MARKS = `.,:;?!)]}%…-–${QUOTES}`;
/** Marks that may not end a line. */
export const OPENING_MARKS = `([{${QUOTES}`;

/** On the span around a formula and its marks: no line break inside it, but for the text of an element it holds. */
export const WITH_MARK_CLASS = 'ms-with-mark';
/** On the part of a formula that stays with a mark. */
export const HELD_PART_CLASS = 'ms-held-part';

const FORMULA_CLASS = 'katex';
const FORMULA_PARTS_CLASS = 'katex-html';
/** What KaTeX lets a line break between: after a top-level relation or operator. */
const FORMULA_PIECE_CLASS = 'katex-base';
const INLINE_TAGS = new Set(['a', 'abbr', 'b', 'cite', 'del', 'em', 'i', 'mark', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'u']);

/** @param {string} characters */
const characterClass = (characters) => `[${characters.replace(/[\]\\^-]/g, '\\$&')}]`;
const LEADING_CLOSING_MARKS = new RegExp(`^${characterClass(CLOSING_MARKS)}+`);
const TRAILING_OPENING_MARKS = new RegExp(`${characterClass(OPENING_MARKS)}+$`);

/** @param {any} node @param {string} name */
const hasClass = (node, name) => node.type === 'element' && Array.isArray(node.properties?.className) && node.properties.className.includes(name);
/** An element that sits in a line of text: a plain one, or a component written inside a sentence. */
const isInline = (/** @type {any} */ node) => node.type === 'mdxJsxTextElement' || (node.type === 'element' && INLINE_TAGS.has(node.tagName) && !hasClass(node, 'katex-display'));

/**
 * The inline formula at one end of `node`, itself or inside a link or emphasis, or null.
 * @param {any} node @param {0 | -1} end 0 for the start, -1 for the end
 * @returns {any}
 */
function formulaAt(node, end) {
	if (!node) return null;
	if (hasClass(node, FORMULA_CLASS)) return node;
	return isInline(node) ? formulaAt(node.children.at(end), end) : null;
}

/** The marks at the start of `value` that may not start a line. */
export const closingMarksOf = (/** @type {string} */ value) => value.match(LEADING_CLOSING_MARKS)?.[0] ?? '';
/** The marks at the end of `value` that may not end a line. */
export const openingMarksOf = (/** @type {string} */ value) => value.match(TRAILING_OPENING_MARKS)?.[0] ?? '';

/**
 * Which pieces of a formula get a `katex-html` of their own: Safari and Firefox let a line break beside a piece when
 * the piece's parent wraps, so a piece that touches a mark needs a parent that doesn't, and the others one that does.
 * So a long formula still breaks between its pieces.
 * @template Piece
 * @param {Piece[]} pieces @param {{ start: boolean, end: boolean }} ends the ends of the formula that touch a mark
 * @returns {{ pieces: Piece[], isHeld: boolean }[]}
 */
function partsOf(pieces, { start, end }) {
	if (pieces.length === 1) return [{ pieces, isHeld: true }];
	const lastPieces = end ? 1 : 0;
	// Two held pieces side by side could not break apart. The mark at the end matters more: it would stand alone.
	const firstPieces = start && pieces.length > 1 + lastPieces ? 1 : 0;
	return [
		{ pieces: pieces.slice(0, firstPieces), isHeld: true },
		{ pieces: pieces.slice(firstPieces, pieces.length - lastPieces), isHeld: false },
		{ pieces: pieces.slice(pieces.length - lastPieces), isHeld: true },
	].filter((part) => part.pieces.length > 0);
}

/** @param {any} node @param {(value: string) => string} marksOf */
const marksIn = (node, marksOf) => (node?.type === 'text' ? marksOf(node.value) : '');
const text = (/** @type {string} */ value) => ({ type: 'text', value });
/** @param {any[]} nodes */
const withoutEmptyText = (nodes) => nodes.filter((node) => node.type !== 'text' || node.value !== '');

/**
 * `children` with a span around each formula that touches a mark. Which ends of a formula hold a mark goes into `held`.
 * @param {any[]} children @param {Map<any, { start: boolean, end: boolean }>} held
 */
function joinMarks(children, held) {
	/** @type {any[]} */
	const joined = [];
	const waiting = [...children];
	while (waiting.length > 0) {
		const node = waiting.shift();
		const before = joined.at(-1);
		const [after] = waiting;
		const first = formulaAt(node, 0);
		const last = formulaAt(node, -1);
		const opening = first ? marksIn(before, openingMarksOf) : '';
		const closing = last ? marksIn(after, closingMarksOf) : '';
		if (opening === '' && closing === '') {
			joined.push(node);
			continue;
		}
		if (opening) {
			held.set(first, { start: true, end: held.get(first)?.end ?? false });
			joined.splice(-1, 1, text(before.value.slice(0, -opening.length)));
		}
		if (closing) {
			held.set(last, { start: held.get(last)?.start ?? false, end: true });
			waiting.splice(0, 1, text(after.value.slice(closing.length)));
		}
		joined.push({ type: 'element', tagName: 'span', properties: { className: [WITH_MARK_CLASS] }, children: withoutEmptyText([text(opening), node, text(closing)]) });
	}
	return withoutEmptyText(joined);
}

const PIECES_ERROR = 'formula-marks: an inline formula is not a row of KaTeX pieces; check the KaTeX class names.';

/** Splits a formula's `katex-html` as `partsOf` says. @param {any} formula @param {{ start: boolean, end: boolean }} ends */
function splitFormula(formula, ends) {
	const index = formula.children.findIndex((/** @type {any} */ child) => hasClass(child, FORMULA_PARTS_CLASS));
	const whole = formula.children[index];
	if (!whole?.children.length || !whole.children.every((/** @type {any} */ piece) => hasClass(piece, FORMULA_PIECE_CLASS))) throw new Error(PIECES_ERROR);
	const parts = partsOf(whole.children, ends).map(({ pieces, isHeld }) => ({
		...whole,
		properties: { ...whole.properties, className: isHeld ? [FORMULA_PARTS_CLASS, HELD_PART_CLASS] : [FORMULA_PARTS_CLASS] },
		children: pieces,
	}));
	formula.children.splice(index, 1, ...parts);
}

/** @param {any} node @param {Map<any, { start: boolean, end: boolean }>} held */
function walk(node, held) {
	if (!node.children || hasClass(node, FORMULA_CLASS)) return;
	for (const child of node.children) walk(child, held);
	node.children = joinMarks(node.children, held);
}

const PARTS_START = `<span class="${FORMULA_PARTS_CLASS}" aria-hidden="true">`;
const PARTS_END = '</span></span>';
const PIECE_START = `<span class="${FORMULA_PIECE_CLASS}">`;

/**
 * The same for HTML that KaTeX wrote as a string: `html`, one inline formula, with the marks that touch it.
 * @param {string} opening @param {string} html @param {string} closing
 */
export function formulaHtmlWithMarks(opening, html, closing) {
	if (opening === '' && closing === '') return html;
	const start = html.indexOf(PARTS_START + PIECE_START);
	if (start < 0 || !html.endsWith(PARTS_END)) throw new Error(PIECES_ERROR);
	const pieces = html.slice(start + PARTS_START.length + PIECE_START.length, -PARTS_END.length).split(PIECE_START);
	const parts = partsOf(pieces, { start: opening !== '', end: closing !== '' }).map(
		({ pieces: own, isHeld }) => `${isHeld ? `<span class="${FORMULA_PARTS_CLASS} ${HELD_PART_CLASS}" aria-hidden="true">` : PARTS_START}${own.map((piece) => PIECE_START + piece).join('')}</span>`,
	);
	return `<span class="${WITH_MARK_CLASS}">${opening}${html.slice(0, start)}${parts.join('')}</span>${closing}</span>`;
}

/** rehype plugin, listed after rehype-katex. Display formulas stay as they are, and the page's text doesn't change. */
export function rehypeFormulaMarks() {
	return (/** @type {any} */ tree) => {
		/** @type {Map<any, { start: boolean, end: boolean }>} */
		const held = new Map();
		walk(tree, held);
		for (const [formula, ends] of held) splitFormula(formula, ends);
	};
}
