// The ways VectorBoard2D's published text may change under decision 0029, and no others. The board's fixtures were
// written before the change; from each old text this file works out the one new text the parts in force allow, so a
// string that changed too much, too little or not at all fails alike. The classes, counted by every compare:
//   a  a rounded number at 2 places became the same value at 4 ("≈ 3.61" → "≈ 3.6056")
//   b  an exact half-step length lost its false "≈" ("≈ 2.50" → "2.5")
//   c  a spoken "≈" is said "about"
//   d  every other symbol of a spoken text is said in words
//   e  city-walk's L∞ option has a spoken name
//   f  a Length cell with "≈" has a spoken half
//   g  an edge note with a symbol has a spoken half
// Part (a) of the change brings a, b, c and f; part (b) brings d, e and g on city-walk; part (c) brings d and g everywhere.
// The words below are this file's own, written from the decision, so a compare checks the board instead of repeating it.
import { existsSync } from 'node:fs';
import { markupBefore0037 } from './vector-board-0037.mjs';

export const CLASS_NAMES = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
export const NORMS_SETUP = 'city-walk';
/** The setups where an exact length with a half step is reachable: c = 1.5 on trips-scale, any half c or d on span-reach. */
const HALF_STEP_SETUPS = ['trips-scale', 'span-reach'];

const PART_NAMES = ['a', 'b', 'c'];
const partFile = (part) => new URL(`./vector-0029-amendments-${part}.json`, import.meta.url);

/** The parts of decision 0029 whose amendment list is on disk; each builds on the one before it. */
export function partsInForce() {
	const parts = PART_NAMES.filter((part) => existsSync(partFile(part)));
	checkParts(parts);
	return parts;
}

function checkParts(parts) {
	if (parts.join() !== PART_NAMES.slice(0, parts.length).join()) throw new Error(`vector-board-classes: parts (${parts}) can't be in force together; each needs the ones before it`);
}

/** True when `setupId` says its symbols in words with these parts in force. */
const saysWords = (setupId, parts) => parts.includes('c') || (setupId === NORMS_SETUP && parts.includes('b'));

/** Which classes a compare of a whole setup must find (`some`) and must not find (`none`). */
export function expectedClasses(setupId, parts = partsInForce()) {
	checkParts(parts);
	const found = {
		a: parts.includes('a'),
		b: parts.includes('a') && HALF_STEP_SETUPS.includes(setupId),
		c: parts.includes('a'),
		d: saysWords(setupId, parts),
		e: setupId === NORMS_SETUP && parts.includes('b'),
		f: parts.includes('a'),
		g: saysWords(setupId, parts),
	};
	return { some: CLASS_NAMES.filter((name) => found[name]), none: CLASS_NAMES.filter((name) => !found[name]) };
}

export const noClasses = () => Object.fromEntries(CLASS_NAMES.map((name) => [name, 0]));
export function addClasses(total, counts) {
	for (const name of CLASS_NAMES) total[name] += counts[name];
	return total;
}

// ---- Rounded numbers ----

const PUBLISHED_PLACES = 2;
const NEW_PLACES = 4;
/** A rounded number as the fixtures hold it, with what precedes it. Angles ("about 94.4°") have 1 place and stay. */
const ROUNDED = /(≈|about) (−?\d+\.\d\d)(?![\d°])/g;
/** The arithmetic right before "≈": "√13", "√13 + 5", "1.5 × √5", "−1 ÷ √17" or "−1 divided by √17". */
const OPERAND = String.raw`−?√?\d+(?:\.\d+)?`;
const ARITHMETIC = new RegExp(String.raw`(${OPERAND})(?: (\+|×|÷|divided by) (${OPERAND}))? $`);

const toNumber = (text) => Number(text.replace('−', '-'));
/** "−0.2425": fixed places with a real minus sign, and never "−0.0000". */
function fixedText(value, places) {
	const digits = Math.abs(value).toFixed(places);
	return value < 0 && Number(digits) !== 0 ? `−${digits}` : digits;
}
const operandValue = (text) => (text.includes('√') ? (text.startsWith('−') ? -1 : 1) * Math.sqrt(Number(text.replace(/^−?√/, ''))) : toNumber(text));

/** The exact value the text before a "≈" writes out, or null when it writes none. */
function writtenValue(before) {
	const match = before.match(ARITHMETIC);
	if (!match || !match[0].includes('√')) return null;
	const [, first, operator, second] = match;
	const left = operandValue(first);
	if (operator === undefined) return left;
	const right = operandValue(second);
	if (operator === '+') return left + right;
	return operator === '×' ? left * right : left / right;
}

/** 4 × length² for a vector of half steps: a whole number, and a perfect square exactly when the length is exact. */
const fourSquares = ([x, y]) => 4 * (x * x + y * y);
const isPerfectSquare = (n) => Number.isInteger(n) && Number.isInteger(Math.sqrt(n));

/**
 * `text` with every rounded number at 4 places. Each number's value comes from the arithmetic written right before it,
 * or from `vector`, the vector a Length cell or city-walk's "about" measures, never from the rounded digits.
 */
function withFourPlaces(text, vector, counts) {
	return text.replace(ROUNDED, (whole, mark, digits, at) => {
		const written = mark === '≈' ? writtenValue(text.slice(0, at)) : null;
		if (written === null && !vector) throw new Error(`no value to check "${whole}" against in "${text}"`);
		const value = written ?? Math.sqrt(vector[0] ** 2 + vector[1] ** 2);
		if (fixedText(value, PUBLISHED_PLACES) !== digits) throw new Error(`"${whole}" in "${text}" isn't ${value} at ${PUBLISHED_PLACES} places`);
		counts.a += 1;
		return `${mark} ${fixedText(value, NEW_PLACES)}`;
	});
}

/** A Length cell's new text: exact when a half-step vector's length is exact, else at 4 places. */
function lengthText(text, vector, counts) {
	if (/^≈/.test(text) && isPerfectSquare(fourSquares(vector))) {
		const exact = Math.sqrt(fourSquares(vector)) / 2;
		if (text !== `≈ ${exact.toFixed(PUBLISHED_PLACES)}`) throw new Error(`"${text}" isn't the length ${exact} at ${PUBLISHED_PLACES} places`);
		counts.b += 1;
		return String(exact);
	}
	return withFourPlaces(text, vector, counts);
}

// ---- Spoken words ----

const sayAbout = (text) => text.replaceAll(' ≈ ', ', about ').replace(/^≈ /, 'about ');

const NORM = '(L1|L2|L-infinity) norm';
const SIZE = 'the size of −?\\d';
const SQUARE = String.raw`(\(−\d\)|\d)²`;
const sayMinus = (text) => text.replace('−', 'minus ');
const saySquare = (base) => (base.startsWith('(') ? `the square of ${sayMinus(base.slice(1, -1))}` : `${base} squared`);

/**
 * The city-walk sentences that a symbol-by-symbol reading would garble, by name, each from its spoken text at the
 * fixtures' commit to its new one. Whatever symbols they leave go through SYMBOL_WORDS below.
 */
const NORMS_SENTENCES = [
	['what a shape is', new RegExp(`every point with the ${NORM} of v = (\\d)`, 'g'), 'every point whose $1 norm is $2'],
	["the pin's norm", new RegExp(`Your pin has the ${NORM} of v = `, 'g'), "Your pin's $1 norm is "],
	['the three shapes', new RegExp(`the (diamond|circle|square) the ${NORM} of v = (\\d) \\(`, 'g'), 'the $1 where the $2 norm is $3 ('],
	['the nested norms', /the L-infinity norm of v = (\d) ≤ the L2 norm of v = ([^≤]+) ≤ the L1 norm of v = (\d+)/g, 'the L-infinity norm, $1, is at most the L2 norm, $2, which is at most the L1 norm, $3'],
	['the L1 formula', new RegExp(`(${SIZE}) \\+ (${SIZE}) = `, 'g'), '$1 plus $2, which equals '],
	['the L-infinity formula', new RegExp(`the larger of (${SIZE}), (${SIZE})`, 'g'), 'the larger of $1 and $2'],
	['the L-infinity value', new RegExp(`(the larger of ${SIZE} and ${SIZE}) = `, 'g'), '$1, which equals '],
	['the L2 value, exact', new RegExp(`(√\\(${SQUARE} \\+ ${SQUARE}\\)) = (√\\d+) = (\\d)`, 'g'), '$1, which equals $4, or $5'],
	['the L2 value, rounded', new RegExp(`(√\\(${SQUARE} \\+ ${SQUARE}\\)) = `, 'g'), '$1, which equals '],
	['the L2 formula', new RegExp(`√\\(${SQUARE} \\+ ${SQUARE}\\)`, 'g'), (_whole, x, y) => `the square root of the sum of ${saySquare(x)} and ${saySquare(y)}`],
	['the block walk', /is a (\d) \+ (\d) = (\d) block walk/g, 'is a walk of $1 plus $2, or $3, blocks'],
];

/**
 * span-shape's one sentence that uses two formulas as nouns, whole, with one verb per clause. Any other text of any
 * setup takes the words below symbol by symbol.
 */
const SPAN_SHAPE_SENTENCE = [
	/^Not quite\. b = (−?\d+) × a (points exactly opposite a|points the same way as a), so every c a \+ d b = \(c ([−+]) (\d+)d\) × a stays on the line through a\. The span is that line\.$/,
	'Not quite. b, which equals $1 times a, $2, so every c a + d b, which equals c $3 $4d, all times a, stays on the line through a. The span is that line.',
];

/** Each symbol's word, longest form first. */
const SYMBOL_WORDS = [
	[/√(\d+)/g, 'the square root of $1'],
	[/ = /g, ' equals '],
	[/ \+ /g, ' plus '],
	[/ × /g, ' times '],
	[/ − /g, ' minus '],
	[/−/g, 'minus '],
	[/L∞/g, 'L infinity'],
];
/** None of these may be left once a text is in words. */
const SYMBOL_LEFT = /[=√²≤+×−∞≈]/;

const applyRules = (rules, text) => rules.reduce((line, [pattern, words]) => line.replace(pattern, words), text);

function sentenceRules(setupId) {
	if (setupId === NORMS_SETUP) return NORMS_SENTENCES.map(([, ...rule]) => rule);
	return setupId === 'span-shape' ? [SPAN_SHAPE_SENTENCE] : [];
}

/** A spoken text (after "about") with its symbols in words. */
function inWords(text, setupId) {
	const said = applyRules(SYMBOL_WORDS, applyRules(sentenceRules(setupId), text));
	if (SYMBOL_LEFT.test(said)) throw new Error(`no words for a symbol in "${said}"`);
	return said;
}

// ---- One text, old and new ----

const quoted = (text) => (text === undefined ? 'nothing' : JSON.stringify(text));
function mismatch(where, half, found, expected, old) {
	const wanted = expected === old ? 'unchanged' : quoted(expected);
	return new Error(`${where}${half}: found ${quoted(found)}, expected ${wanted}; the fixture has ${quoted(old)}`);
}

/** What a spoken text becomes with `parts` in force. */
function spokenAfter(old, setupId, parts, vector, counts) {
	if (!parts.includes('a')) return old;
	const numbers = withFourPlaces(old, vector, counts);
	const about = sayAbout(numbers);
	if (about !== numbers) counts.c += 1;
	if (!saysWords(setupId, parts)) return about;
	const said = inWords(about, setupId);
	if (said !== about) counts.d += 1;
	return said;
}

/**
 * Compares one text the board shows and says. Both sides are { visible, spoken }; a text with no spoken half of its own
 * is said as it is shown, so its two halves are equal. `kind` is what the text is, because the classes depend on it:
 *   line    a sentence, caption or row name, said through the board's spoken form
 *   heard   a text only a screen reader gets, already in spoken form (an announcement, the board's name)
 *   length  a Length cell; `vector` is its row's vector
 *   option  a choice's option, which changes on city-walk only
 *   note    an edge note, which changes wherever the setup says its symbols in words
 *   fixed   everything else, which no part of 0029 touches
 * `vector` on city-walk is the pin. Counts what changed into `counts`; throws, naming `where`, on any other difference.
 */
export function compareText({ kind, old, found, setupId, parts, vector = null, counts, where }) {
	const expected = expectedText({ kind, old, found, setupId, parts, vector, counts });
	if (kind !== 'heard' && found.visible !== expected.visible) throw mismatch(where, ' (shown)', found.visible, expected.visible, old.visible);
	if (found.spoken !== expected.spoken) throw mismatch(where, ' (spoken)', found.spoken, expected.spoken, old.spoken);
}

const plain = (text) => ({ visible: text, spoken: text });

/** Compares a length as data (a table row's string, before any markup), so only classes a and b apply. */
export function compareLength({ old, found, parts, vector, counts, where }) {
	const expected = parts.includes('a') ? lengthText(old, vector, counts) : old;
	if (found !== expected) throw mismatch(where, '', found, expected, old);
}

function expectedText({ kind, old, found, setupId, parts, vector, counts }) {
	const city = setupId === NORMS_SETUP;
	switch (kind) {
		case 'line': {
			if (!parts.includes('a')) return old;
			return { visible: withFourPlaces(old.visible, vector, counts), spoken: spokenAfter(old.spoken, setupId, parts, vector, counts) };
		}
		case 'heard':
			return plain(spokenAfter(old.spoken, setupId, parts, vector, counts));
		case 'length': {
			if (!parts.includes('a')) return old;
			const visible = lengthText(old.visible, vector, counts);
			if (!visible.includes('≈')) return plain(visible);
			counts.f += 1;
			counts.c += 1;
			const about = sayAbout(visible);
			const said = inWords(about, setupId);
			// The decision writes a cell's spoken half with "the square root of", which part (a) alone may already say.
			if (!saysWords(setupId, parts)) return { visible, spoken: found.spoken === said ? said : about };
			if (said !== about) counts.d += 1;
			return { visible, spoken: said };
		}
		case 'option':
		case 'note': {
			const changes = kind === 'option' ? city && parts.includes('b') && old.visible.includes('∞') : saysWords(setupId, parts) && /[−+]/.test(old.visible);
			if (!changes) return old;
			counts[kind === 'option' ? 'e' : 'g'] += 1;
			return { visible: old.visible, spoken: inWords(old.visible, setupId) };
		}
		case 'fixed':
			return old;
		default:
			throw new Error(`vector-board-classes: unknown text kind "${kind}"`);
	}
}

// ---- Markup, old and new ----

/** SpokenText with a spoken half of its own: the visible half hidden from screen readers, then the spoken half. */
const PAIR = /<span aria-hidden="true">([^<]*)<\/span><span class="sr-only">([^<]*)<\/span>/y;
const TOKEN = /<[^>]*>|[^<]+/y;
const attribute = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const hasClass = (tag, name) => attribute(tag, 'class')?.split(' ').includes(name) ?? false;

/** Markup as tags and texts in order; a SpokenText pair is one text with two halves. */
function markupTokens(html) {
	const tokens = [];
	let at = 0;
	while (at < html.length) {
		PAIR.lastIndex = at;
		const pair = PAIR.exec(html);
		if (pair) {
			tokens.push({ text: { visible: pair[1], spoken: pair[2] } });
			at = PAIR.lastIndex;
			continue;
		}
		TOKEN.lastIndex = at;
		const token = TOKEN.exec(html);
		if (!token) throw new Error(`vector-board-classes: can't read the markup at ${html.slice(at, at + 80)}`);
		tokens.push(token[0].startsWith('<') ? { tag: token[0] } : { text: plain(token[0]) });
		at = TOKEN.lastIndex;
	}
	return tokens;
}

/** Classes of the paragraphs the board writes its sentences in. */
const LINE_CLASSES = ['ms-vec-status', 'ms-board-readout', 'ms-vec-feedback'];
const VOID_TAG = /^<(?:input|br|img|hr|!--)|\/>$/;

/** The table columns whose cells may change, by header. A coordinate cell ("−2") is read as written. */
const CELL_KINDS = { Length: 'length', How: 'line' };

/** What the text right inside `tag` is, given the tag before it and, for a table cell, its column's header. */
function textKind(tag, before, column) {
	if (tag.startsWith('<p') && attribute(tag, 'aria-live') !== undefined) return 'heard';
	if (LINE_CLASSES.some((name) => hasClass(tag, name))) return 'line';
	if (hasClass(tag, 'ms-board-refusal')) return 'note';
	if (/^<(?:caption|legend)\b/.test(tag) || (tag.startsWith('<th') && attribute(tag, 'scope') === 'row')) return 'line';
	if (tag.startsWith('<td')) return CELL_KINDS[column] ?? 'fixed';
	if (tag === '<span>' && before?.startsWith('<input') && attribute(before, 'type') === 'radio') return 'option';
	return 'fixed';
}

const ENTITIES = { '&#x27;': "'", '&#39;': "'", '&quot;': '"', '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const decode = (text) => text.replace(/&(?:#x27|#39|quot|lt|gt|amp);/g, (entity) => ENTITIES[entity]);
const decoded = ({ visible, spoken }) => ({ visible: decode(visible), spoken: decode(spoken) });

/** city-walk's pin: the two values of its step row, or null on markup with no step row. */
function pinOf(tokens) {
	const values = tokens.flatMap(({ tag }, index) => (tag && hasClass(tag, 'ms-vec-value') ? [toNumber(tokens[index + 1].text.visible)] : []));
	return values.length === 2 ? values : null;
}

const CONTEXT_CHARS = 60;
function firstDifference(old, found) {
	let at = 0;
	while (at < old.length && old[at] === found[at]) at += 1;
	const around = (text) => quoted(text.slice(Math.max(0, at - CONTEXT_CHARS), at + CONTEXT_CHARS));
	return `at character ${at + 1}: found ${around(found)}, the fixture has ${around(old)}`;
}

/**
 * A tag without what may change in it, and the board's name if it holds one: part (c) says the name in words, and an
 * island's uid is Astro's hash of its server markup, so any change to a text gives a new one.
 */
function splitTag(tag) {
	if (tag.startsWith('<astro-island')) return { rest: tag.replace(/\suid="[^"]*"/, ''), label: null };
	const label = tag.startsWith('<figure') ? attribute(tag, 'aria-label') : undefined;
	return label === undefined ? { rest: tag, label: null } : { rest: tag.replace(` aria-label="${label}"`, ' aria-label=""'), label: plain(decode(label)) };
}

/**
 * Compares one board's markup with the fixture's. Tags and attributes must be equal, but for what splitTag names; texts are
 * compared by what they are (textKind). `props` in an island's own opening tag is part of that tag. Returns the class
 * counts; throws, naming `where` and the text, on any other difference.
 */
export function compareMarkup({ old, found, setupId, parts, where }) {
	const counts = noClasses();
	const now = markupBefore0037(old, found);
	if (parts.length === 0) {
		if (old !== now) throw new Error(`${where}: the markup differs ${firstDifference(old, now)}`);
		return counts;
	}
	const before = markupTokens(old);
	const after = markupTokens(now);
	const pin = setupId === NORMS_SETUP ? pinOf(before) : null;
	const open = [];
	let headers = [];
	let cells = [];
	const context = { setupId, parts, counts };
	for (let index = 0; index < Math.max(before.length, after.length); index += 1) {
		const [one, two] = [before[index], after[index]];
		if (!one || !two || (one.tag === undefined) !== (two.tag === undefined)) {
			const show = (token) => (token ? (token.tag ?? quoted(token.text.visible)) : 'the end');
			throw new Error(`${where}: found ${show(two)}, the fixture has ${show(one)}, after ${open.at(-1)}`);
		}
		if (one.tag !== undefined) {
			const [wanted, given] = [splitTag(one.tag), splitTag(two.tag)];
			if (wanted.rest !== given.rest) throw new Error(`${where}: found ${given.rest}, the fixture has ${wanted.rest}`);
			if (wanted.label) compareText({ ...context, kind: 'heard', old: wanted.label, found: given.label, where: `${where}, the board's name` });
			if (one.tag.startsWith('<table')) headers = [];
			if (one.tag.startsWith('<tr')) cells = [];
			if (one.tag.startsWith('</')) open.pop();
			else if (!VOID_TAG.test(one.tag)) open.push(one.tag);
			continue;
		}
		const parent = open.at(-1) ?? '';
		if (parent.startsWith('<th') && attribute(parent, 'scope') === 'col') headers.push(one.text.visible);
		if (/^<t[hd]\b/.test(parent)) cells.push(decode(one.text.visible));
		const column = headers[cells.length - 1];
		const kind = textKind(parent, tokenBefore(before, index, parent), column);
		// A Length cell comes right after its row's x and y; NormTable's rows have none, and all measure the pin.
		const vector = kind === 'length' && !pin ? cells.slice(-3, -1).map(toNumber) : pin;
		compareText({ ...context, kind, old: decoded(one.text), found: decoded(two.text), vector, where: `${where}, ${parent || 'its text'}` });
	}
	return counts;
}

/** The tag before a text's own opening tag. */
function tokenBefore(tokens, index, parent) {
	return tokens[index - 1]?.tag === parent ? tokens[index - 2]?.tag : undefined;
}
