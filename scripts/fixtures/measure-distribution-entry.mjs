// The DistributionBoard entry-chunk metric (decision 0027): the island's own chunk and every chunk it reaches through
// static imports, each gzipped at level 9, on an outcome-only page; then the same for the binomial page's island
// plus the family chunk it loads lazily. It checks that the lazy modes stay off pages that don't use them.
//
// Usage: npm run build, then node scripts/fixtures/measure-distribution-entry.mjs [dist]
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

function main() {
	const dist = process.argv[2] ?? 'dist';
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
