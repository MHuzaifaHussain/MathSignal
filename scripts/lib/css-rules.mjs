// Reads a stylesheet as rules, for the checks that must not depend on how its lines are laid out.
// A small reader of its own, because the site declares no CSS parser. It refuses what it can't read instead of skipping
// it: an unclosed block, string, bracket or comment, a stray "}", and a declaration without a colon.
import { withLineFeeds } from './line-feeds.mjs';

const CLOSER_OF = { '(': ')', '[': ']', '{': '}' };
/** What a comment between two characters leaves behind: it separates words, but isn't the space that means "inside". */
const SEPARATOR = '/**/';
/** `url(` without quotes: anything up to the next `)` is part of it, "//" and ";" included. */
const BARE_URL = /url\(\s*(?!["'\s])/iy;
const CUSTOM_PROPERTY = /^--[^\s:]*\s*:/;

/** One space for each run of white space, comments gone; strings keep every character. */
function tidy(text) {
	return text
		.split(/("(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*')/)
		.map((part, index) => (index % 2 ? part : part.replace(/\s*\/\*\*\/(?=\s)|(?<=\s)\/\*\*\//g, ' ').replace(/\s+/g, ' ')))
		.join('')
		.replace(/^(?:\s|\/\*\*\/)+|(?:\s|\/\*\*\/)+$/g, '');
}

/**
 * The top level of a stylesheet, as a list of items in the order of the file:
 *   { kind: 'rule', prelude, items, line }            a style rule or an at-rule with a block
 *   { kind: 'declaration', property, value, line }
 *   { kind: 'statement', prelude, line }              an at-rule without a block, such as @import
 *   { kind: 'comment', text, line }                   only where an item may start; elsewhere a comment is dropped
 */
export function parseCss(source) {
	const text = withLineFeeds(source);
	let at = 0;
	const lineStarts = [0, ...Array.from(text.matchAll(/\n/g), ({ index }) => index + 1)];
	const lineAt = (index) => lineStarts.findLastIndex((start) => start <= index) + 1;
	const refuse = (index, message) => { throw new Error(`stylesheet line ${lineAt(index)}: ${message}`); };

	function commentEnd() {
		const end = text.indexOf('*/', at + 2);
		if (end < 0) refuse(at, 'a comment is never closed');
		return end + 2;
	}

	function stringEnd() {
		const start = at;
		for (let index = at + 1; index < text.length; index += 1) {
			if (text[index] === '\\') index += 1;
			else if (text[index] === text[start]) return index + 1;
			else if (text[index] === '\n') break;
		}
		return refuse(start, 'a string is never closed');
	}

	/** The text up to the `;`, `{` or `}` that ends it, outside strings and brackets, and that character (null at the end). */
	function readPiece() {
		const start = at;
		const open = [];
		let piece = '';
		while (at < text.length) {
			const character = text[at];
			BARE_URL.lastIndex = at;
			let end = at + 1;
			if (text.startsWith('/*', at)) {
				at = commentEnd();
				piece += SEPARATOR;
				continue;
			}
			if (character === '"' || character === "'") end = stringEnd();
			else if (character === '\\') end = at + 2;
			else if (BARE_URL.test(text)) {
				end = text.indexOf(')', at) + 1;
				if (end === 0) refuse(at, 'a url( is never closed');
			} else if (open.length === 0 && (';}'.includes(character) || (character === '{' && !CUSTOM_PROPERTY.test(tidy(piece))))) return { piece: tidy(piece), start, ender: character };
			else if (CLOSER_OF[character]) open.push(CLOSER_OF[character]);
			else if (')]}'.includes(character) && open.pop() !== character) refuse(at, `"${character}" closes nothing`);
			piece += text.slice(at, end);
			at = end;
		}
		if (open.length > 0) refuse(start, `"${tidy(piece).slice(0, 60)}" never gets its "${open.at(-1)}"`);
		return { piece: tidy(piece), start, ender: null };
	}

	function declarationOrStatement(piece, start) {
		if (piece.startsWith('@')) return { kind: 'statement', prelude: piece, line: lineAt(start) };
		const colon = piece.indexOf(':');
		if (colon <= 0) refuse(start, `"${piece}" is no declaration`);
		return { kind: 'declaration', property: tidy(piece.slice(0, colon)), value: tidy(piece.slice(colon + 1)), line: lineAt(start) };
	}

	function readItems(openedAt) {
		const items = [];
		for (;;) {
			while (/\s/.test(text[at] ?? '')) at += 1;
			if (text.startsWith('/*', at)) {
				const end = commentEnd();
				items.push({ kind: 'comment', text: text.slice(at, end), line: lineAt(at) });
				at = end;
				continue;
			}
			const { piece, start, ender } = readPiece();
			at += ender === null ? 0 : 1;
			if (ender === '{') items.push({ kind: 'rule', prelude: piece, line: lineAt(start), items: readItems(start) });
			else if (piece !== '') items.push(declarationOrStatement(piece, start));
			if (ender === '}' && openedAt === null) refuse(at - 1, '"}" closes nothing');
			if (ender === null && openedAt !== null) refuse(openedAt, 'a block is never closed');
			if (ender === '}' || ender === null) return items;
		}
	}

	return readItems(null);
}

/** The parts of a list, split at its commas outside brackets and strings: `:is(a, b)` stays one part. */
export function splitAtCommas(list) {
	const parts = [''];
	let depth = 0;
	for (const [token] of list.matchAll(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\\[\s\S]|[\s\S]/g)) {
		if ('(['.includes(token)) depth += 1;
		if (')]'.includes(token)) depth -= 1;
		if (token === ',' && depth === 0) parts.push('');
		else parts[parts.length - 1] += token;
	}
	return parts.map((part) => part.trim());
}

/** At-rules that hold rules, and only say when they count. */
export const isCondition = (prelude) => /^@(?:media|container|supports|layer)\b/i.test(prelude);

/**
 * Every rule that isn't such a condition, as { selectors, declarations, nested, conditions, line }: the at-rules around it from
 * the outside in, and whether it holds rules of its own. A rule inside another one isn't listed by itself.
 */
export function rulesOf(items, conditions = []) {
	return items.filter(({ kind }) => kind === 'rule').flatMap((rule) => {
		if (isCondition(rule.prelude)) return rulesOf(rule.items, [...conditions, rule.prelude]);
		return [{
			selectors: splitAtCommas(rule.prelude),
			declarations: rule.items.filter(({ kind }) => kind === 'declaration'),
			nested: rule.items.some(({ kind }) => kind === 'rule' || kind === 'statement'),
			conditions,
			line: rule.line,
		}];
	});
}

const OPEN_MARKER = /^\/\* ---- (.+) \(decision (\d{4})\) ---- \*\/$/;
const CLOSE_MARKER = /^\/\* ---- end (.+) ---- \*\/$/;

// A decision marks its own rules: they stand between "---- <name> (decision <number>) ----" and "---- end <name> ----",
// each a comment of its own.
/**
 * Every marked block as { name, decision, siblings, from, to, line }: the items siblings[from] up to siblings[to - 1]. Both
 * markers must stand in the same list of rules, so a block always holds whole rules. A marker without its partner is
 * refused, and so is one inside a rule.
 */
export function markedBlocks(items, holdsRules = true) {
	const blocks = [];
	let open = null;
	items.forEach((item, index) => {
		if (item.kind === 'rule') blocks.push(...markedBlocks(item.items, holdsRules && isCondition(item.prelude)));
		if (item.kind !== 'comment') return;
		const [, opens, decision] = item.text.match(OPEN_MARKER) ?? [];
		const closes = item.text.match(CLOSE_MARKER)?.[1];
		if (!opens && !closes) return;
		const refuse = (message) => { throw new Error(`stylesheet line ${item.line}: ${message}`); };
		if (!holdsRules) refuse(`the marker "${opens ?? `end ${closes}`}" stands inside a rule`);
		if (opens) {
			if (open) refuse(`"${opens}" opens inside "${open.name}"`);
			open = { name: opens, decision, line: item.line, from: index + 1 };
		} else {
			if (open?.name !== closes) refuse(`"end ${closes}" closes no open block of that name`);
			blocks.push({ ...open, siblings: items, to: index });
			open = null;
		}
	});
	if (open) throw new Error(`stylesheet line ${open.line}: "${open.name}" is never closed`);
	return blocks;
}
