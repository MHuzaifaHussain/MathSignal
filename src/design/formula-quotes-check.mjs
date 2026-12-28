// Fails the build when a quote beside a formula or inline code points the wrong way on a finished page: the step in
// formula-quotes.mjs didn't run, or a component writes such a line of its own. Reads the built HTML, not the source.
import { CONTEXT_LENGTH, INLINE_TAGS, builtPagesCheck, decodeEntities, readHtml } from './built-html.mjs';
import { OBJECT, turnQuotes } from './formula-quotes.mjs';

const CODE_TAG = 'code';
/** Inline code counts as one thing, and a code block as nothing: neither holds text whose quotes were curled. */
const SKIPPED_TAGS = new Set([CODE_TAG, 'pre']);
/** Entities a page can write a space or a curly quote as. */
const ENTITIES = { '&nbsp;': ' ', '&#160;': ' ', '&#xa0;': ' ', '&ldquo;': '“', '&rdquo;': '”', '&lsquo;': '‘', '&rsquo;': '’' };

/**
 * The page's lines of text, with OBJECT in the place of each inline formula and each piece of inline code, and the
 * number of inline formulas. A display formula ends its line.
 * @param {import('./built-html.mjs').Page} page
 */
function linesOf({ pieces }) {
	const lines = [''];
	const add = (/** @type {string} */ text) => (lines[lines.length - 1] += text);
	let formulas = 0;
	/** The code being skipped: its tag, and how many of that tag are open. */
	/** @type {{ tag: string, depth: number } | null} */
	let skipped = null;
	for (const piece of pieces) {
		if (skipped) {
			if ((piece.kind === 'open' || piece.kind === 'close') && piece.tag === skipped.tag) skipped.depth += piece.kind === 'close' ? -1 : 1;
			if (skipped.depth === 0) skipped = null;
		} else if (piece.kind === 'text') add(decodeEntities(piece.text, ENTITIES));
		else if (piece.kind === 'formula') {
			if (piece.isDisplay) lines.push('');
			else {
				add(OBJECT);
				formulas += 1;
			}
		} else if (piece.kind === 'open' && SKIPPED_TAGS.has(piece.tag)) {
			if (piece.tag === CODE_TAG) add(OBJECT);
			skipped = { tag: piece.tag, depth: 1 };
		} else if (!INLINE_TAGS.has(piece.tag)) lines.push('');
	}
	return { lines, formulas };
}

/**
 * @param {import('./built-html.mjs').Page} page
 * @returns {{ wrong: string[], formulas: number }}
 */
function wrongQuotesIn(page) {
	const { lines, formulas } = linesOf(page);
	const wrong = lines.flatMap((line) => {
		const turned = turnQuotes(line);
		return [...line.matchAll(/[“”‘’]/g)].filter(({ index }) => turned[index] !== line[index]).map(({ index }) => line.slice(Math.max(0, index - CONTEXT_LENGTH), index + CONTEXT_LENGTH).replaceAll(OBJECT, '[formula or code]').trim());
	});
	return { wrong, formulas };
}

/**
 * The quotes in `html` that point the wrong way beside a formula or inline code, each with the text around it, and the
 * number of inline formulas.
 * @param {string} html
 */
export const findWrongQuotes = (html) => wrongQuotesIn(readHtml(html));

/** Astro integration: looks for wrong quotes on every built page. */
export const formulaQuotesCheck = () =>
	builtPagesCheck({
		name: 'formula-quotes-check',
		title: 'Formula quotes',
		find: (page) => {
			const { wrong, formulas } = wrongQuotesIn(page);
			return { faults: wrong, formulas };
		},
		describeFaults: (count) => `${count} quote(s) point the wrong way. Does remarkFormulaQuotes run?`,
		describeSuccess: (formulas, pages) => `the quotes beside ${formulas} inline formulas on ${pages} pages point the right way.`,
	});
