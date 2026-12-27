// Fails the build when a quote beside a formula or inline code points the wrong way on a finished page: the step in
// formula-quotes.mjs didn't run, or a component writes such a line of its own. Reads the built HTML, not the source.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { OBJECT, turnQuotes } from './formula-quotes.mjs';

/** Comments, elements whose content is no text of the page, tags, and the text between them. */
const TOKEN = /<!--[\s\S]*?-->|<(script|style|template|pre)\b[\s\S]*?<\/\1>|<!doctype[^>]*>|<\/?([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+/gi;
/** Tags that don't end the line of text they stand in. Any other tag does. */
const INLINE_TAGS = new Set(['a', 'abbr', 'b', 'cite', 'del', 'em', 'i', 'mark', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'u']);
const FORMULA_TAG = 'span';
const CODE_TAG = 'code';
/** Entities a page can write a space or a curly quote as. */
const ENTITIES = { '&nbsp;': ' ', '&#160;': ' ', '&#xa0;': ' ', '&ldquo;': '“', '&rdquo;': '”', '&lsquo;': '‘', '&rsquo;': '’' };
const CONTEXT_LENGTH = 40;

const decode = (/** @type {string} */ value) => value.replace(/&[#\w]+;/g, (entity) => ENTITIES[/** @type {keyof typeof ENTITIES} */ (entity.toLowerCase())] ?? entity);
const classesOf = (/** @type {string} */ attributes) => attributes.match(/\sclass=(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/)?.slice(1).find(Boolean)?.split(/\s+/) ?? [];

/**
 * The lines of text in `html`, with OBJECT in the place of each inline formula and each piece of inline code, and the
 * number of inline formulas. A display formula ends its line.
 * @param {string} html
 */
function readLines(html) {
	const lines = [''];
	let formulas = 0;
	/** The formula or code being skipped: its tag, and how many of that tag are open. */
	/** @type {{ tag: string, depth: number } | null} */
	let skipped = null;
	for (const [whole, , name, attributes = ''] of html.matchAll(TOKEN)) {
		const isText = !whole.startsWith('<');
		const tag = name?.toLowerCase();
		if (skipped) {
			if (tag === skipped.tag) skipped.depth += whole.startsWith('</') ? -1 : 1;
			if (skipped.depth === 0) skipped = null;
			continue;
		}
		if (isText) {
			lines[lines.length - 1] += decode(whole);
			continue;
		}
		const classes = classesOf(attributes);
		const isDisplay = classes.includes('katex-display');
		const isFormula = classes.includes('katex');
		if (tag === FORMULA_TAG && (isDisplay || isFormula)) {
			if (isDisplay) lines.push('');
			else {
				lines[lines.length - 1] += OBJECT;
				formulas += 1;
			}
			skipped = { tag: FORMULA_TAG, depth: 1 };
		} else if (tag === CODE_TAG && !whole.startsWith('</')) {
			lines[lines.length - 1] += OBJECT;
			skipped = { tag: CODE_TAG, depth: 1 };
		} else if (tag && !INLINE_TAGS.has(tag)) lines.push('');
	}
	return { lines, formulas };
}

/**
 * The quotes in `html` that point the wrong way beside a formula or inline code, each with the text around it, and the
 * number of inline formulas.
 * @param {string} html
 */
export function findWrongQuotes(html) {
	const { lines, formulas } = readLines(html);
	const wrong = lines.flatMap((line) => {
		const turned = turnQuotes(line);
		return [...line.matchAll(/[“”‘’]/g)].filter(({ index }) => turned[index] !== line[index]).map(({ index }) => line.slice(Math.max(0, index - CONTEXT_LENGTH), index + CONTEXT_LENGTH).replaceAll(OBJECT, '[formula or code]').trim());
	});
	return { wrong, formulas };
}

/** Astro integration: runs findWrongQuotes on every built page. */
export function formulaQuotesCheck() {
	return {
		name: 'formula-quotes-check',
		hooks: {
			/** @param {{ dir: URL, assets: Map<string, URL[]>, logger: { info: (message: string) => void } }} built */
			'astro:build:done': async ({ dir, assets, logger }) => {
				const pages = [...assets.values()].flat().filter((file) => file.pathname.endsWith('.html'));
				let formulas = 0;
				/** @type {string[]} */
				const problems = [];
				for (const page of pages) {
					const found = findWrongQuotes(await readFile(page, 'utf8'));
					formulas += found.formulas;
					problems.push(...found.wrong.map((context) => `  ${fileURLToPath(page).slice(fileURLToPath(dir).length)}: ${JSON.stringify(context)}`));
				}
				if (formulas === 0) throw new Error('Formula quotes: no inline formula in the built pages; check the KaTeX class names.');
				if (problems.length > 0) throw new Error(`Formula quotes: ${problems.length} quote(s) point the wrong way. Does remarkFormulaQuotes run?\n${problems.join('\n')}`);
				logger.info(`the quotes beside ${formulas} inline formulas on ${pages.length} pages point the right way.`);
			},
		},
	};
}
