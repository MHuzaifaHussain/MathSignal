// Shows that batch 3 only added to components.css (decision 0035, item 10): compared with the commit before it, no line
// is changed or removed, and every added line sits in a marked block of its own decision, so no rule a published board
// uses can move. It also reads DistributionCurve's two blocks: each there once, and every selector under .ms-dist-curve.
// Not a check-boards assert, because a clone without history has no base commit to compare with.
//
// Usage: node scripts/fixtures/diff-components-css.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The last commit before batch 3. */
const BASE_COMMIT = '2270e84';
const STYLESHEET = 'src/styles/components.css';
const OPEN_MARKER = /^\s*\/\* ---- (.+) \(decision \d{4}\) ---- \*\/$/;
const CLOSE_MARKER = /^\s*\/\* ---- end (.+) ---- \*\/$/;
const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;
const CURVE_BLOCKS = ['DistributionCurve', 'DistributionCurve forced colors'];
const CURVE_DECISION = '0035';
const CURVE_ROOT = /^\.ms-dist-curve(?![\w-])/;

const linesOf = (text) => text.replace(/\r\n/g, '\n').split('\n');

/** The lines a zero-context diff adds, as { number, text } in the new file, and the old lines it removes. */
function readDiff(diff) {
	const [added, removed] = [[], []];
	let number = null;
	for (const line of linesOf(diff)) {
		const hunk = line.match(HUNK);
		if (hunk) number = Number(hunk[1]);
		else if (number === null) continue; // The file header, whose "---" and "+++" are no lines of the file.
		else if (line.startsWith('-')) removed.push(line.slice(1));
		else if (line.startsWith('+')) added.push({ number: number++, text: line.slice(1) });
	}
	return { added, removed };
}

/** Every marked block, as { name, open, close } in line numbers from 1. Throws on a marker without its partner. */
function markedBlocks(css) {
	const blocks = [];
	let current = null;
	linesOf(css).forEach((line, index) => {
		const [opens, closes] = [line.match(OPEN_MARKER)?.[1], line.match(CLOSE_MARKER)?.[1]];
		if (opens) {
			if (current) throw new Error(`line ${index + 1}: "${opens}" opens inside "${current.name}"`);
			current = { name: opens, open: index + 1 };
		} else if (closes) {
			if (current?.name !== closes) throw new Error(`line ${index + 1}: "end ${closes}" closes no open block of that name`);
			blocks.push({ ...current, close: index + 1 });
			current = null;
		}
	});
	if (current) throw new Error(`"${current.name}" is never closed`);
	return blocks;
}

/** Every selector of a stylesheet piece, stepping into @media and @container blocks. */
function selectorsOf(text) {
	const found = [];
	let rest = text;
	for (let open = rest.indexOf('{'); open >= 0; open = rest.indexOf('{')) {
		const prelude = rest.slice(0, open).trim();
		let depth = 1;
		let end = open + 1;
		for (; depth > 0 && end < rest.length; end += 1) depth += rest[end] === '{' ? 1 : rest[end] === '}' ? -1 : 0;
		if (/^@(media|container)\b/.test(prelude)) found.push(...selectorsOf(rest.slice(open + 1, end - 1)));
		else found.push(...prelude.split(',').map((selector) => selector.trim()));
		rest = rest.slice(end);
	}
	return found;
}

/** What is wrong with DistributionCurve's own blocks. */
function curveProblems(css, blocks) {
	return CURVE_BLOCKS.flatMap((name) => {
		const marker = `/* ---- ${name} (decision ${CURVE_DECISION}) ---- */`;
		const own = blocks.filter((block) => block.name === name);
		if (own.length !== 1 || css.split(marker).length !== 2) return [`the block "${name}" of decision ${CURVE_DECISION} is there ${own.length} times, not once`];
		const body = linesOf(css).slice(own[0].open, own[0].close - 1).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
		const selectors = selectorsOf(body);
		if (selectors.length === 0) return [`the block "${name}" holds no rule`];
		return selectors.filter((selector) => !CURVE_ROOT.test(selector)).map((selector) => `in "${name}", the selector "${selector}" is not under .ms-dist-curve`);
	});
}

/** Everything the diff does besides adding marked blocks, one sentence each; empty when it only adds them. */
export function cssDiffProblems(diff, css) {
	const { added, removed } = readDiff(diff);
	const blocks = markedBlocks(css);
	const addedNumbers = new Set(added.map(({ number }) => number));
	// A block that was there before belongs to a published board, so a line added inside it counts as outside.
	const newBlocks = blocks.filter(({ open, close }) => addedNumbers.has(open) && addedNumbers.has(close));
	const isMarked = (number) => newBlocks.some(({ open, close }) => open <= number && number <= close);
	return [
		...removed.map((text) => `a line of ${BASE_COMMIT} is changed or removed: "${text.trim()}"`),
		...added.filter(({ number, text }) => text.trim() !== '' && !isMarked(number)).map(({ number, text }) => `line ${number} is added outside a new marked block: "${text.trim()}"`),
		...curveProblems(css, blocks),
	];
}

function main() {
	const diff = execFileSync('git', ['diff', '--unified=0', '--no-color', '--no-ext-diff', BASE_COMMIT, '--', STYLESHEET], { encoding: 'utf8' });
	const problems = cssDiffProblems(diff, readFileSync(STYLESHEET, 'utf8'));
	if (problems.length === 0) {
		console.log('components.css: only additions inside decision blocks');
		return;
	}
	for (const problem of problems) console.error(`components.css: ${problem}`);
	process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
