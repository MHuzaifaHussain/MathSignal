// Fails the build when a page holds an inline formula whose punctuation can wrap away from it: the step in
// formula-marks.mjs didn't run, or a component writes formulas of its own. Reads the built HTML, not the source.
import { CONTEXT_LENGTH, INLINE_TAGS, builtPagesCheck, decodeEntities, readHtml } from './built-html.mjs';
import { CLOSING_MARKS, OPENING_MARKS, WITH_MARK_CLASS } from './formula-marks.mjs';

/** Entities a page can write a straight quote as. */
const ENTITIES = { '&quot;': '"', '&#34;': '"', '&#x22;': '"', '&#39;': "'", '&#x27;': "'", '&apos;': "'" };

const decode = (/** @type {string} */ text) => decodeEntities(text, ENTITIES);

/** @typedef {{ tag: string, isJoin: boolean }} OpenElement */

/**
 * @param {import('./built-html.mjs').Page} page
 * @returns {{ loose: string[], formulas: number }}
 */
function looseMarksIn({ html, pieces }) {
	/** @type {OpenElement[]} */
	const open = [];
	/** The joins around the text or formula just read, while nothing has ended its line since. */
	/** @type {{ marks: string, joins: OpenElement[] } | null} */
	let textBefore = null;
	/** @type {OpenElement[] | null} */
	let joinsOfFormula = null;
	/** @type {string[]} */
	const loose = [];
	let formulas = 0;
	const joins = () => open.filter(({ isJoin }) => isJoin);
	const isStillJoined = (/** @type {OpenElement[]} */ around) => around.some((join) => open.includes(join));
	const report = (/** @type {number} */ at) => loose.push(decode(html.slice(at, at + CONTEXT_LENGTH)));

	for (const piece of pieces) {
		if (piece.kind === 'text') {
			const value = decode(piece.text);
			if (joinsOfFormula && CLOSING_MARKS.includes(value[0]) && !isStillJoined(joinsOfFormula)) report(piece.index);
			joinsOfFormula = null;
			textBefore = { marks: value.slice(-1), joins: joins() };
			continue;
		}
		if (piece.kind === 'formula') {
			if (piece.isDisplay) continue;
			formulas += 1;
			if (textBefore && OPENING_MARKS.includes(textBefore.marks) && !isStillJoined(textBefore.joins)) report(piece.index - CONTEXT_LENGTH / 2);
			textBefore = null;
			joinsOfFormula = joins();
			continue;
		}
		if (piece.kind === 'close') {
			const at = open.findLastIndex(({ tag }) => tag === piece.tag);
			if (at < 0) continue;
			open.splice(at);
		} else if (!piece.isEmpty) open.push({ tag: piece.tag, isJoin: piece.classes.includes(WITH_MARK_CLASS) });
		if (!INLINE_TAGS.has(piece.tag)) {
			textBefore = null;
			joinsOfFormula = null;
		}
	}
	return { loose, formulas };
}

/**
 * The marks in `html` that a line break can part from the inline formula they touch, each with the text around it, and
 * the number of inline formulas.
 * @param {string} html
 */
export const findLooseMarks = (html) => looseMarksIn(readHtml(html));

/** Astro integration: looks for loose marks on every built page. */
export const formulaMarksCheck = () =>
	builtPagesCheck({
		name: 'formula-marks-check',
		title: 'Formula marks',
		find: (page) => {
			const { loose, formulas } = looseMarksIn(page);
			return { faults: loose, formulas };
		},
		describeFaults: (count) => `${count} mark(s) can wrap away from their formula. Does rehypeFormulaMarks run?`,
		describeSuccess: (formulas, pages) => `${formulas} inline formulas on ${pages} pages keep their punctuation.`,
	});
