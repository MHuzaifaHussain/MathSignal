// The DistributionBoard entry-chunk metric (decision 0027): the island's own chunk and every chunk it reaches through
// static imports, each gzipped at level 9, on an outcome-only page; then the same for the binomial page's island
// plus the family chunk it loads lazily. It checks that the lazy modes stay off pages that don't use them.
//
// Usage: npm run build, then node scripts/fixtures/measure-distribution-entry.mjs [dist]
// With --release-line it measures all eight published DistributionBoard pages against their limits (decision 0035)
// and exits 1 past any of them: node scripts/fixtures/measure-distribution-entry.mjs [dist] --release-line
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const OUTCOME_PAGE = 'probability/random-variables-and-distributions/index.html';
const FAMILY_PAGE = 'probability/binomial-distribution/index.html';
const ISLAND_TAG = /<astro-island\b[^>]*opts="\{&quot;name&quot;:&quot;DistributionBoard&quot;[^>]*>/;
const COMPONENT_URL = /\scomponent-url="([^"]+)"/;
/** `import{a as b}from"./x.js"`, `import"./x.js"` and `export{a}from"./x.js"`; never `import(…)`, which is lazy. */
const STATIC_IMPORT = /(?:\bimport\s*(?:[^'"`()]*?\bfrom\s*)?|\bexport\s*(?:\*|\{[^}]*\})\s*from\s*)["']([^"']+)["']/g;
const DYNAMIC_IMPORT = /\bimport\(\s*["'`]([^"'`]+)["'`]\s*\)/g;
const FAMILY_CHUNK = /\/FamilyBoard\.[^/]*\.js$/;
const GZIP_LEVEL = 9;

/** The DistributionBoard island's chunk on a built page, as a path from the site root. */
function islandChunk(dist, page) {
	const path = join(dist, page);
	if (!existsSync(path)) throw new Error(`measure-distribution-entry: ${path} is missing; run npm run build first`);
	const tag = readFileSync(path, 'utf8').match(ISLAND_TAG)?.[0];
	if (!tag) throw new Error(`measure-distribution-entry: ${page} has no DistributionBoard island`);
	const url = tag.match(COMPONENT_URL)?.[1];
	if (!url) throw new Error(`measure-distribution-entry: the DistributionBoard island on ${page} has no component-url`);
	return url;
}

const resolveFrom = (chunk, specifier) => posix.normalize(posix.join(posix.dirname(chunk), specifier));
const readChunk = (dist, chunk) => readFileSync(join(dist, chunk), 'utf8');

/** `start` and every chunk it reaches through static imports, in the order they are first reached. */
function staticClosure(dist, start) {
	const reached = [start];
	for (let index = 0; index < reached.length; index += 1) {
		const chunk = reached[index];
		for (const [, specifier] of readChunk(dist, chunk).matchAll(STATIC_IMPORT)) {
			const target = resolveFrom(chunk, specifier);
			if (!reached.includes(target)) reached.push(target);
		}
	}
	return reached;
}

const gzippedBytes = (dist, chunk) => gzipSync(readFileSync(join(dist, chunk)), { level: GZIP_LEVEL }).length;

function report(title, dist, chunks) {
	console.log(title);
	let total = 0;
	for (const chunk of chunks) {
		const bytes = gzippedBytes(dist, chunk);
		total += bytes;
		console.log(`  ${posix.basename(chunk)}  ${bytes}`);
	}
	console.log(`  total  ${total} bytes (gzip level ${GZIP_LEVEL}, ${chunks.length} chunks)`);
	return total;
}

// ---- The release line (decision 0035) ----
// Every published DistributionBoard page: the island's entry (its chunk and its static closure) and the page total
// (the entry plus the lazy board chunks the page's setups load, with their static closures), as JS requests and gzip
// bytes. Each figure has a limit; past any limit the release stops until it is explained, fixed or ruled.

/** The lazy board chunk each setup loads; null for the outcome setups, which the entry draws itself. */
const LAZY_BOARD_OF = {
	'candy-build': null, 'coins-heads': null, 'candy-balance': null, 'candy-spread': null, 'hats-balance': null,
	'coins-binomial': 'FamilyBoard', 'binomial-spread': 'FamilyBoard',
	'sand-pour': 'DensityBoard', 'sand-interval': 'DensityBoard',
	'stars-slices': 'CountBoard', 'poisson-rate': 'CountBoard', 'first-six': 'CountBoard', 'geometric-memory': 'CountBoard',
	'two-dice-sum': 'SumBoard', 'dice-pairings': 'SumBoard',
};
const ALL_ISLAND_TAGS = /<astro-island\b[^>]*>/g;
const BOARD_NAME = '&quot;name&quot;:&quot;DistributionBoard&quot;';
const SETUP_PROP = /&quot;setup&quot;:\[0,&quot;([^&]+)&quot;\]/;

/** A figure: JS requests and gzip bytes. */
const figure = (requests, bytes) => ({ requests, bytes });
/** At 2270e84, before decision 0035: the entry is the same on every page. */
const BASELINE_ENTRY = figure(19, 42_467);
/** The baseline plus the one request the measured island stub added, and 500 bytes (the stub added 330). */
const ENTRY_LIMIT = figure(20, 42_967);
/**
 * Per page: its baseline total, the measured stub's total, and the total's limit (the stub's figure plus 1 request and
 * 500 bytes). An outcome-only page loads no lazy board, so its total is its entry and the entry limit bounds it.
 */
const OUTCOME_ONLY = { baselineTotal: BASELINE_ENTRY, stubTotal: null, totalLimit: ENTRY_LIMIT };
const RELEASE_PAGES = [
	{ page: 'probability/random-variables-and-distributions', ...OUTCOME_ONLY },
	{ page: 'probability/expectation-and-variance', ...OUTCOME_ONLY },
	{ page: 'probability/linearity-of-expectation', ...OUTCOME_ONLY },
	{ page: 'probability/binomial-distribution', baselineTotal: figure(22, 51_799), stubTotal: figure(24, 52_407), totalLimit: figure(25, 52_907) },
	{ page: 'probability/probability-density-functions', baselineTotal: figure(21, 50_835), stubTotal: figure(23, 51_626), totalLimit: figure(24, 52_126) },
	{ page: 'probability/poisson-distribution', baselineTotal: figure(24, 62_891), stubTotal: figure(27, 63_756), totalLimit: figure(28, 64_256) },
	{ page: 'probability/waiting-times-geometric-distribution', baselineTotal: figure(24, 62_891), stubTotal: figure(27, 63_756), totalLimit: figure(28, 64_256) },
	{ page: 'probability/sums-of-random-variables', baselineTotal: figure(25, 57_031), stubTotal: figure(27, 57_558), totalLimit: figure(28, 58_058) },
];

/** The page's DistributionBoard island chunk and the setups its islands show, in page order. */
function pageIslands(dist, page) {
	const path = join(dist, page, 'index.html');
	if (!existsSync(path)) throw new Error(`measure-distribution-entry: ${path} is missing; run npm run build first`);
	const tags = [...readFileSync(path, 'utf8').matchAll(ALL_ISLAND_TAGS)].map(([tag]) => tag).filter((tag) => tag.includes(BOARD_NAME));
	if (tags.length === 0) throw new Error(`measure-distribution-entry: ${page} has no DistributionBoard island`);
	const chunk = tags[0].match(COMPONENT_URL)?.[1];
	if (!chunk) throw new Error(`measure-distribution-entry: the DistributionBoard island on ${page} has no component-url`);
	const setups = tags.map((tag) => {
		const setup = tag.match(SETUP_PROP)?.[1];
		if (!setup) throw new Error(`measure-distribution-entry: a DistributionBoard island on ${page} has no setup prop`);
		if (!Object.hasOwn(LAZY_BOARD_OF, setup)) throw new Error(`measure-distribution-entry: ${page} shows setup "${setup}", which the release line doesn't know`);
		return setup;
	});
	return { chunk, setups };
}

const gzippedTotal = (dist, chunks) => chunks.reduce((total, chunk) => total + gzippedBytes(dist, chunk), 0);

/** The entry and the page total of one page, as figures. */
function pageFigures(dist, page) {
	const { chunk, setups } = pageIslands(dist, page);
	const entry = staticClosure(dist, chunk);
	const boards = [...new Set(setups.map((setup) => LAZY_BOARD_OF[setup]).filter((board) => board !== null))];
	const lazyStarts = [...readChunk(dist, chunk).matchAll(DYNAMIC_IMPORT)].map(([, specifier]) => resolveFrom(chunk, specifier)).filter((target) => boards.some((board) => posix.basename(target).startsWith(`${board}.`)));
	const lazy = [...new Set(lazyStarts.flatMap((start) => staticClosure(dist, start)))].filter((target) => !entry.includes(target));
	return { setups, entry: figure(entry.length, gzippedTotal(dist, entry)), total: figure(entry.length + lazy.length, gzippedTotal(dist, [...entry, ...lazy])) };
}

const figureText = ({ requests, bytes }) => `${requests} requests, ${bytes} B`;
const isPast = (found, limit) => found.requests > limit.requests || found.bytes > limit.bytes;

/** Prints every page's figures beside its baseline and limits; exits 1 past any limit, naming the page and the figure. */
function releaseLine(dist) {
	const failures = [];
	console.log(`Release line (gzip level ${GZIP_LEVEL}): entry baseline ${figureText(BASELINE_ENTRY)}, limit ${figureText(ENTRY_LIMIT)}`);
	for (const { page, baselineTotal, stubTotal, totalLimit } of RELEASE_PAGES) {
		const { setups, entry, total } = pageFigures(dist, page);
		console.log(`${page} (${setups.join(', ')}): entry ${figureText(entry)}; page total ${figureText(total)} (baseline ${figureText(baselineTotal)}${stubTotal ? `, stub ${figureText(stubTotal)}` : ''}, limit ${figureText(totalLimit)})`);
		if (isPast(entry, ENTRY_LIMIT)) failures.push(`${page}: entry ${figureText(entry)} is past the limit ${figureText(ENTRY_LIMIT)}`);
		if (isPast(total, totalLimit)) failures.push(`${page}: page total ${figureText(total)} is past the limit ${figureText(totalLimit)}`);
	}
	if (failures.length === 0) {
		console.log('every DistributionBoard page is within its release limits');
		return;
	}
	for (const failure of failures) console.error(failure);
	process.exit(1);
}

function main() {
	const dist = process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? 'dist';
	if (process.argv.includes('--release-line')) {
		releaseLine(dist);
		return;
	}
	const outcomeEntry = staticClosure(dist, islandChunk(dist, OUTCOME_PAGE));
	report(`Entry on ${OUTCOME_PAGE}`, dist, outcomeEntry);

	const familyIsland = islandChunk(dist, FAMILY_PAGE);
	const familyEntry = staticClosure(dist, familyIsland);
	const lazy = [...readChunk(dist, familyIsland).matchAll(DYNAMIC_IMPORT)].map(([, specifier]) => resolveFrom(familyIsland, specifier));
	const familyChunk = lazy.find((chunk) => FAMILY_CHUNK.test(chunk));
	if (!familyChunk) throw new Error(`measure-distribution-entry: the island chunk ${familyIsland} has no lazy FamilyBoard import`);
	const added = staticClosure(dist, familyChunk).filter((chunk) => !familyEntry.includes(chunk));
	const entryTotal = report(`Entry on ${FAMILY_PAGE}`, dist, familyEntry);
	const addedTotal = report('  plus the family chunk it loads', dist, added);
	console.log(`  binomial page total  ${entryTotal + addedTotal} bytes`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
