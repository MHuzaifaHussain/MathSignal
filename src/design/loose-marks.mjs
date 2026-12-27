// Fails the build when a page holds an inline formula whose punctuation can wrap away from it: the step in
// formula-marks.mjs didn't run, or a component writes formulas of its own. Reads the built HTML, not the source.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { CLOSING_MARKS, OPENING_MARKS, WITH_MARK_CLASS } from './formula-marks.mjs';

/** Comments, elements whose content is no text of the page, tags, and the text between them. */
const TOKEN = /<!--[\s\S]*?-->|<(script|style|template)\b[\s\S]*?<\/\1>|<!doctype[^>]*>|<\/?([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+/gi;
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** Tags that don't end the line of text they stand in. Any other tag does. */
const INLINE_TAGS = new Set(['a', 'abbr', 'b', 'cite', 'code', 'del', 'em', 'i', 'mark', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'u']);
const ENTITIES = { '&quot;': '"', '&#34;': '"', '&#x22;': '"', '&#39;': "'", '&#x27;': "'", '&apos;': "'" };
const CONTEXT_LENGTH = 40;

const decode = (/** @type {string} */ value) => value.replace(/&[#\w]+;/g, (entity) => ENTITIES[/** @type {keyof typeof ENTITIES} */ (entity.toLowerCase())] ?? entity);
const classesOf = (/** @type {string} */ attributes) => attributes.match(/\sclass=(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/)?.slice(1).find(Boolean)?.split(/\s+/) ?? [];

/**
 * The marks in `html` that a line break can part from the inline formula they touch, each with the text around it, and
 * the number of inline formulas.
 * @param {string} html
 */
export function findLooseMarks(html) {
	/** @type {{ tag: string, isFormula: boolean, isDisplay: boolean, isJoin: boolean }[]} */
	const open = [];
	/** The joins around the text or formula just read, while nothing has ended its line since. */
	/** @type {{ marks: string, joins: unknown[] } | null} */
	let textBefore = null;
	/** @type {unknown[] | null} */
	let joinsOfFormula = null;
	/** @type {string[]} */
	const loose = [];
	let formulas = 0;
	const joins = () => open.filter(({ isJoin }) => isJoin);
	const inFormula = () => open.some(({ isFormula, isDisplay }) => isFormula || isDisplay);
	const report = (/** @type {number} */ at) => loose.push(decode(html.slice(at, at + CONTEXT_LENGTH)));

	for (const token of html.matchAll(TOKEN)) {
		const [whole, , name, attributes = ''] = token;
		if (whole.startsWith('<') && !name) continue;
		if (!name) {
			if (inFormula()) continue;
			const value = decode(whole);
			if (joinsOfFormula && CLOSING_MARKS.includes(value[0]) && !joinsOfFormula.some((join) => open.includes(/** @type {any} */ (join)))) report(token.index);
			joinsOfFormula = null;
			textBefore = { marks: value.slice(-1), joins: joins() };
			continue;
		}
		const tag = name.toLowerCase();
		if (whole.startsWith('</')) {
			const at = open.findLastIndex((element) => element.tag === tag);
			if (at < 0) continue;
			const [closed] = open.splice(at);
			if (closed.isFormula && !inFormula()) joinsOfFormula = joins();
		} else if (!VOID_TAGS.has(tag) && !attributes.endsWith('/')) {
			const classes = classesOf(attributes);
			const isFormula = classes.includes('katex');
			if (isFormula && !inFormula()) {
				formulas += 1;
				if (textBefore && OPENING_MARKS.includes(textBefore.marks) && !textBefore.joins.some((join) => open.includes(/** @type {any} */ (join)))) report(token.index - CONTEXT_LENGTH / 2);
				textBefore = null;
			}
			open.push({ tag, isFormula, isDisplay: classes.includes('katex-display'), isJoin: classes.includes(WITH_MARK_CLASS) });
		}
		if (!INLINE_TAGS.has(tag) && !inFormula()) {
			textBefore = null;
			joinsOfFormula = null;
		}
	}
	return { loose, formulas };
}

/** Astro integration: runs findLooseMarks on every built page. */
export function formulaMarksCheck() {
	return {
		name: 'formula-marks-check',
		hooks: {
			/** @param {{ dir: URL, assets: Map<string, URL[]>, logger: { info: (message: string) => void } }} built */
			'astro:build:done': async ({ dir, assets, logger }) => {
				const pages = [...assets.values()].flat().filter((file) => file.pathname.endsWith('.html'));
				let formulas = 0;
				/** @type {string[]} */
				const problems = [];
				for (const page of pages) {
					const found = findLooseMarks(await readFile(page, 'utf8'));
					formulas += found.formulas;
					problems.push(...found.loose.map((context) => `  ${fileURLToPath(page).slice(fileURLToPath(dir).length)}: ${JSON.stringify(context)}`));
				}
				if (formulas === 0) throw new Error('Formula marks: no inline formula in the built pages; check the KaTeX class names.');
				if (problems.length > 0) throw new Error(`Formula marks: ${problems.length} mark(s) can wrap away from their formula. Does rehypeFormulaMarks run?\n${problems.join('\n')}`);
				logger.info(`${formulas} inline formulas on ${pages.length} pages keep their punctuation.`);
			},
		},
	};
}
