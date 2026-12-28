// Shows that decisions since batch 3 only added to components.css (decision 0035, item 10): compared with the commit
// before it, no rule is changed, moved or removed, and every added rule sits in a marked block of its own decision, so no
// rule a published board uses can move. It also reads DistributionCurve's two blocks: each there once, and no rule that
// reaches past .ms-dist-curve. It compares rules, not lines: a comment or an indent may change.
// Not a check-boards assert, because a clone without history has no base commit to compare with; check-boards tries the
// comparison on made-up stylesheets.
//
// Usage: node scripts/fixtures/diff-components-css.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isCondition, markedBlocks, parseCss, rulesOf } from '../lib/css-rules.mjs';

/** The last commit before batch 3. */
const BASE_COMMIT = '2270e84';
const STYLESHEET = 'src/styles/components.css';
const CURVE_BLOCKS = ['DistributionCurve', 'DistributionCurve forced colors'];
const CURVE_DECISION = '0035';
const CURVE_ROOT = /^\.ms-dist-curve(?![\w-])/;
/** The conditions a curve rule may stand under. */
const CURVE_CONDITION = /^@(?:media|container)\b/;

const markerOf = ({ name, decision }) => `${name} (decision ${decision})`;

/** A rule, declaration or statement as one line of text, the same for the same CSS. */
function textOf(item) {
	if (item.kind === 'declaration') return `${item.property}: ${item.value};`;
	if (item.kind === 'statement') return `${item.prelude};`;
	return `${item.prelude} { ${item.items.filter(({ kind }) => kind !== 'comment').map(textOf).join(' ')} }`;
}

/**
 * The stylesheet as a flat list of { text, line }, one entry per rule, with an entry where an at-rule such as @media
 * opens and one where it closes, so that a rule can't move into or out of one unseen. `skipped` are blocks to leave out.
 */
function entriesOf(items, skipped = []) {
	const isSkipped = (index) => skipped.some(({ siblings, from, to }) => siblings === items && from <= index && index < to);
	return items.flatMap((item, index) => {
		if (item.kind === 'comment' || isSkipped(index)) return [];
		if (item.kind !== 'rule' || !isCondition(item.prelude)) return [{ text: textOf(item), line: item.line }];
		return [{ text: `${item.prelude} {`, line: item.line }, ...entriesOf(item.items, skipped), { text: `} of ${item.prelude}`, line: item.line }];
	});
}

/** What must go from `before`, and what must come, to make it `after`: the shortest such edit, by longest common subsequence. */
function editOf(before, after) {
	const rest = Array.from({ length: before.length + 1 }, () => new Uint32Array(after.length + 1));
	for (let i = before.length - 1; i >= 0; i -= 1) {
		for (let j = after.length - 1; j >= 0; j -= 1) rest[i][j] = before[i].text === after[j].text ? rest[i + 1][j + 1] + 1 : Math.max(rest[i + 1][j], rest[i][j + 1]);
	}
	const [removed, added] = [[], []];
	let [i, j] = [0, 0];
	while (i < before.length || j < after.length) {
		if (i < before.length && j < after.length && before[i].text === after[j].text) [i, j] = [i + 1, j + 1];
		else if (j === after.length || (i < before.length && rest[i + 1][j] >= rest[i][j + 1])) removed.push(before[i++]);
		else added.push(after[j++]);
	}
	return { removed, added };
}

/** The first combinator after the root of a selector, outside brackets: ' ', '>', '~', '+', or null when there is none. */
function combinatorAfterRoot(selector) {
	let depth = 0;
	for (let at = selector.match(CURVE_ROOT)[0].length; at < selector.length; at += 1) {
		if ('(['.includes(selector[at])) depth += 1;
		else if (')]'.includes(selector[at])) depth -= 1;
		else if (depth === 0 && /[\s>~+]/.test(selector[at])) return selector.slice(at).match(/^\s*([>~+]?)/)[1] || ' ';
	}
	return null;
}

/** Whether a selector can style anything but the curve boards: another root, or a neighbor of the board. */
const leavesBoard = (selector) => !CURVE_ROOT.test(selector) || ['~', '+'].includes(combinatorAfterRoot(selector));

/** What is wrong with DistributionCurve's own blocks. */
function curveProblems(blocks) {
	return CURVE_BLOCKS.flatMap((name) => {
		const own = blocks.filter((block) => block.name === name);
		if (own.length !== 1 || own[0].decision !== CURVE_DECISION) return [`the block "${name}" of decision ${CURVE_DECISION} is there ${own.length} times, not once`];
		const [{ siblings, from, to }] = own;
		const rules = rulesOf(siblings.slice(from, to));
		if (rules.length === 0) return [`the block "${name}" holds no rule`];
		return [
			...rules.flatMap(({ conditions }) => conditions).filter((condition) => !CURVE_CONDITION.test(condition)).map((condition) => `in "${name}", "${condition}" is neither @media nor @container`),
			...rules.filter(({ nested }) => nested).map(({ selectors }) => `in "${name}", "${selectors.join(', ')}" holds a nested rule`),
			...rules.flatMap(({ selectors }) => selectors).filter(leavesBoard).map((selector) => `in "${name}", the selector "${selector}" reaches outside .ms-dist-curve`),
		];
	});
}

/** Everything `css` does to `baseCss` besides adding marked blocks, one sentence each; empty when it only adds them. */
export function cssDiffProblems(baseCss, css) {
	const [baseItems, items] = [parseCss(baseCss), parseCss(css)];
	const blocks = markedBlocks(items);
	// A block that was there before belongs to a published board, so a rule added inside it counts as outside. If its
	// marker could go, or change its name, the block would pass for a new one.
	const baseMarkers = markedBlocks(baseItems).map(markerOf);
	const markers = blocks.map(markerOf);
	const { removed, added } = editOf(entriesOf(baseItems), entriesOf(items, blocks.filter((block) => !baseMarkers.includes(markerOf(block)))));
	return [
		...baseMarkers.filter((marker) => markers.filter((other) => other === marker).length !== 1).map((marker) => `the marked block "${marker}" of ${BASE_COMMIT} isn't there once`),
		...removed.map(({ text }) => `a rule of ${BASE_COMMIT} is changed, moved or removed: "${text}"`),
		...added.map(({ text, line }) => `line ${line} is added outside a new marked block: "${text}"`),
		...curveProblems(blocks),
	];
}

function main() {
	const base = execFileSync('git', ['show', `${BASE_COMMIT}:${STYLESHEET}`], { encoding: 'utf8', maxBuffer: Infinity });
	const problems = cssDiffProblems(base, readFileSync(STYLESHEET, 'utf8'));
	if (problems.length === 0) {
		console.log('components.css: only additions inside decision blocks');
		return;
	}
	for (const problem of problems) console.error(`components.css: ${problem}`);
	process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
