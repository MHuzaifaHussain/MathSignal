// Reads finished pages for the checks that run at the end of a build (loose-marks.mjs, formula-quotes-check.mjs).
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/** Comments, elements whose content is no text of the page, tags, and the text between them. */
const TOKEN = /<!--[\s\S]*?-->|<(script|style|template)\b[\s\S]*?<\/\1>|<!doctype[^>]*>|<\/?([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+/gi;
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** Tags that don't end the line of text they stand in. Any other tag does. */
export const INLINE_TAGS = new Set(['a', 'abbr', 'b', 'cite', 'code', 'del', 'em', 'i', 'mark', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'u']);
/** The element KaTeX draws a formula in, and its classes. */
const FORMULA_TAG = 'span';
const FORMULA_CLASS = 'katex';
const DISPLAY_CLASS = 'katex-display';
/** How much of a line a check quotes around a fault. */
export const CONTEXT_LENGTH = 40;

/**
 * A piece of a page and where it starts in the HTML. A formula is one piece, whatever is inside it; text keeps its entities.
 * @typedef {{ kind: 'text', text: string, index: number }
 *   | { kind: 'formula', isDisplay: boolean, index: number }
 *   | { kind: 'open', tag: string, classes: string[], isEmpty: boolean, index: number }
 *   | { kind: 'close', tag: string, index: number }} Piece
 * @typedef {{ html: string, pieces: Piece[] }} Page
 */

const classesOf = (/** @type {string} */ attributes) => attributes.match(/\sclass=(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/)?.slice(1).find(Boolean)?.split(/\s+/) ?? [];

/**
 * `text` with the entities in `entities` (lower case, with "&" and ";") written out, and every other one left alone.
 * @param {string} text
 * @param {Record<string, string>} entities
 */
export const decodeEntities = (text, entities) => text.replace(/&[#\w]+;/g, (entity) => entities[entity.toLowerCase()] ?? entity);

/**
 * @param {string} html
 * @returns {Page}
 */
export function readHtml(html) {
	/** @type {Piece[]} */
	const pieces = [];
	/** The tags open at this place, outermost first. */
	/** @type {string[]} */
	const open = [];
	/** How many tags stood open around the formula being skipped, or null outside one. */
	/** @type {number | null} */
	let aroundFormula = null;
	for (const token of html.matchAll(TOKEN)) {
		const [whole, , name, attributes = ''] = token;
		const { index } = token;
		const tag = name?.toLowerCase();
		if (!tag) {
			if (aroundFormula === null && !whole.startsWith('<')) pieces.push({ kind: 'text', text: whole, index });
			continue;
		}
		if (whole.startsWith('</')) {
			const at = open.lastIndexOf(tag);
			if (at >= 0) open.length = at;
			// The end of an element around the formula ends it too: a tag KaTeX left open would hide the rest of the page.
			const isOfFormula = aroundFormula !== null && open.length >= aroundFormula;
			if (aroundFormula !== null && open.length <= aroundFormula) aroundFormula = null;
			if (!isOfFormula) pieces.push({ kind: 'close', tag, index });
			continue;
		}
		const isEmpty = VOID_TAGS.has(tag) || attributes.endsWith('/');
		const around = open.length;
		if (!isEmpty) open.push(tag);
		if (aroundFormula !== null) continue;
		const classes = classesOf(attributes);
		const isDisplay = classes.includes(DISPLAY_CLASS);
		if (tag === FORMULA_TAG && (isDisplay || classes.includes(FORMULA_CLASS))) {
			pieces.push({ kind: 'formula', isDisplay, index });
			aroundFormula = around;
		} else pieces.push({ kind: 'open', tag, classes, isEmpty, index });
	}
	return { html, pieces };
}

/** @typedef {{ dir: URL, assets: Map<string, URL[]>, logger: { info: (message: string) => void } }} Built */

/**
 * The pages of each build, by its folder: Astro hands every integration the same URL object, and a new build a new one.
 * @type {WeakMap<URL, Promise<{ path: string, page: Page }[]>>}
 */
const pagesOfBuild = new WeakMap();

/** @param {Built} built */
function readPages({ dir, assets }) {
	let pages = pagesOfBuild.get(dir);
	if (!pages) {
		const files = [...assets.values()].flat().filter((file) => file.pathname.endsWith('.html'));
		pages = Promise.all(files.map(async (file) => ({ path: fileURLToPath(file).slice(fileURLToPath(dir).length), page: readHtml(await readFile(file, 'utf8')) })));
		pagesOfBuild.set(dir, pages);
	}
	return pages;
}

/**
 * Astro integration: runs `find` on every built page, and fails the build when it finds a fault or no formula at all.
 * @param {{
 *   name: string,
 *   title: string,
 *   find: (page: Page) => { faults: string[], formulas: number },
 *   describeFaults: (count: number) => string,
 *   describeSuccess: (formulas: number, pages: number) => string,
 * }} check `title` starts each error; `faults` holds the text around each fault
 */
export function builtPagesCheck({ name, title, find, describeFaults, describeSuccess }) {
	return {
		name,
		hooks: {
			/** @param {Built} built */
			'astro:build:done': async (built) => {
				const pages = await readPages(built);
				let formulas = 0;
				/** @type {string[]} */
				const problems = [];
				for (const { path, page } of pages) {
					const found = find(page);
					formulas += found.formulas;
					problems.push(...found.faults.map((context) => `  ${path}: ${JSON.stringify(context)}`));
				}
				if (formulas === 0) throw new Error(`${title}: no inline formula in the built pages; check the KaTeX class names.`);
				if (problems.length > 0) throw new Error(`${title}: ${describeFaults(problems.length)}\n${problems.join('\n')}`);
				built.logger.info(describeSuccess(formulas, pages.length));
			},
		},
	};
}
