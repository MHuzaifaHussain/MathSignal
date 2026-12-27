// The pure half of PropertiesTable (decision 0023): which rows a page shows, in what order, with which example and
// link, and how a cell of prose with $…$ math becomes HTML. Every bad input throws, naming the family and the id, so a
// page can't ship a table with holes. Checked by scripts/check-boards.mjs.
import { propertiesFamily } from '../../data/distributions.mjs';
import { closingMarksOf, formulaHtmlWithMarks, openingMarksOf } from '../../design/formula-marks.mjs';
import { renderTex } from '../../design/renderTex.mjs';

/** @typedef {{ kind: 'text' | 'math', value: string }} Segment */

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** A row link is a site path, so check:links can follow it. */
const INTERNAL_PATH = /^\/[^\s]*$/;
/** The first column's heading, the same on every table. */
export const PROPERTY_HEADING = 'Property';

/** A TeX command such as `\vmu`; outside `$…$` it would reach the reader as a literal backslash. */
const TEX_COMMAND = /\\[a-zA-Z]/;

const escapeHtml = (text) => text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);

/**
 * Splits prose at unescaped `$` into text and math segments, in order. `\$` never opens or closes math. An odd
 * number of `$` or an empty `$$` throws, naming `where`.
 * @param {string} source @param {string} where @returns {Segment[]}
 */
export function splitMath(source, where) {
	if (typeof source !== 'string' || source.trim() === '') throw new Error(`${where}: the text is empty`);
	/** @type {Segment[]} */
	const segments = [];
	let current = '';
	let inMath = false;
	for (let index = 0; index < source.length; index += 1) {
		const character = source[index];
		if (character === '\\' && source[index + 1] === '$') {
			// Outside math it is a literal dollar sign; inside, TeX's own \$ stays for KaTeX.
			current += inMath ? '\\$' : '$';
			index += 1;
		} else if (character === '$') {
			if (inMath && current.trim() === '') throw new Error(`${where}: empty math "$$" in "${source}"`);
			if (current !== '') segments.push({ kind: inMath ? 'math' : 'text', value: current });
			current = '';
			inMath = !inMath;
		} else {
			current += character;
		}
	}
	if (inMath) throw new Error(`${where}: an odd number of "$" in "${source}"`);
	if (current !== '') segments.push({ kind: 'text', value: current });
	return segments;
}

/**
 * Splits prose like `splitMath` and also throws when a text segment holds a TeX command, the likely slip of a page
 * that forgets the dollars around `\vmu`.
 * @param {string} source @param {string} where @returns {Segment[]}
 */
export function checkedProse(source, where) {
	const segments = splitMath(source, where);
	const stray = segments.find((segment) => segment.kind === 'text' && TEX_COMMAND.test(segment.value));
	if (stray) throw new Error(`${where}: TeX outside $…$ in "${source}"`);
	return segments;
}

/** A text segment as the marks the formula before it holds, the marks the formula after it holds, and the rest. */
function splitMarks(value, { afterMath, beforeMath }) {
	const closing = afterMath ? closingMarksOf(value) : '';
	const rest = value.slice(closing.length);
	const opening = beforeMath ? openingMarksOf(rest) : '';
	return { closing, middle: rest.slice(0, rest.length - opening.length), opening };
}

/**
 * HTML for a cell: text escaped, each math segment rendered by KaTeX with the site's macros and kept on one line with
 * the punctuation that touches it, as in a page's own text.
 */
export function proseHtml(source, where) {
	const segments = splitMath(source, where);
	const isMath = (index) => segments[index]?.kind === 'math';
	const marks = segments.map(({ kind, value }, index) => (kind === 'text' ? splitMarks(value, { afterMath: isMath(index - 1), beforeMath: isMath(index + 1) }) : null));
	return segments
		.map(({ value }, index) => {
			const own = marks[index];
			if (own) return escapeHtml(own.middle);
			return formulaHtmlWithMarks(escapeHtml(marks[index - 1]?.opening ?? ''), renderTex(value), escapeHtml(marks[index + 1]?.closing ?? ''));
		})
		.join('');
}

/** Ids from a record or list, checked against the shown rows. */
function checkKnownRows(ids, shown, where, what) {
	for (const id of ids) if (!shown.has(id)) throw new Error(`${where}: ${what} for row "${id}", which the table doesn't show`);
}

/**
 * The rows a page shows. `rows` picks a subset and its order (default: all). `examples` gives every shown row its
 * third-column text, or none does. `rowLinks` gives a row label an internal link.
 * @param {string} familyId
 * @param {{ rows?: string[], examples?: Record<string, string>, examplesHeading?: string, rowLinks?: Record<string, string> }} [options]
 */
export function resolveRows(familyId, { rows, examples, examplesHeading, rowLinks } = {}) {
	const family = propertiesFamily(familyId);
	const where = `PropertiesTable (${family.id})`;
	const byId = new Map(family.rows.map((row) => [row.id, row]));
	const order = rows ?? family.rows.map((row) => row.id);
	if (order.length === 0) throw new Error(`${where}: rows is empty; leave it out to show every row`);
	const shown = new Set();
	for (const id of order) {
		if (!byId.has(id)) throw new Error(`${where}: unknown row "${id}"`);
		if (shown.has(id)) throw new Error(`${where}: row "${id}" is listed twice`);
		shown.add(id);
	}
	const exampleIds = Object.keys(examples ?? {});
	checkKnownRows(exampleIds, shown, where, 'an example');
	checkKnownRows(Object.keys(rowLinks ?? {}), shown, where, 'a link');
	const hasExampleColumn = exampleIds.length > 0;
	if (examples !== undefined && !hasExampleColumn) throw new Error(`${where}: examples is empty; leave it out for a two-column table`);
	if (hasExampleColumn) {
		const missing = order.filter((id) => !exampleIds.includes(id));
		if (missing.length > 0) throw new Error(`${where}: examples are all or none, but rows ${missing.map((id) => `"${id}"`).join(', ')} have none`);
		if (typeof examplesHeading !== 'string' || examplesHeading.trim() === '') throw new Error(`${where}: examples need an examplesHeading`);
	} else if (examplesHeading !== undefined) {
		throw new Error(`${where}: examplesHeading is set but there are no examples`);
	}
	for (const [id, path] of Object.entries(rowLinks ?? {})) {
		if (typeof path !== 'string' || !INTERNAL_PATH.test(path)) throw new Error(`${where}: the link for row "${id}" must be a site path starting with "/", got "${path}"`);
	}
	return {
		caption: `Properties of the ${family.name} distribution`,
		propertyHeading: PROPERTY_HEADING,
		statementHeading: family.statementHeading,
		examplesHeading: hasExampleColumn ? examplesHeading : undefined,
		rows: order.map((id) => {
			const { label, statement } = /** @type {import('../../data/distributions.mjs').PropertyRow} */ (byId.get(id));
			const example = examples?.[id];
			checkedProse(label, `${where}, row "${id}" label`);
			checkedProse(statement, `${where}, row "${id}"`);
			if (hasExampleColumn) checkedProse(/** @type {string} */ (example), `${where}, example for row "${id}"`);
			return { id, label, statement, example, link: rowLinks?.[id] };
		}),
	};
}
