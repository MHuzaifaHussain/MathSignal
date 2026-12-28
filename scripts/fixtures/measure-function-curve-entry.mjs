// The FunctionCurve entry-chunk metric (decision 0034), by the method of measure-distribution-entry.mjs: on each of the
// five pages with a FunctionCurve board, each island's own chunk and every chunk it reaches through static imports,
// each gzipped at level 9, counted once per page; then the chunks two or more pages share, and every chunk any of them
// loads. Run before and after the logit family lands, so the growth the published pages pay is measured, not guessed.
//
// Usage: npm run build, then node scripts/fixtures/measure-function-curve-entry.mjs [dist]
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GZIP_LEVEL, builtChunks } from '../lib/built-chunks.mjs';

const PAGES = [
	'calculus/derivatives/index.html',
	'calculus/logarithms-and-exponentials/index.html',
	'calculus/chain-rule/index.html',
	'calculus/integrals-for-probability/index.html',
	'ml/activation-functions/index.html',
];
/** The five FunctionCurve islands, by the component name Astro writes in each island's opts. */
const ISLAND_NAMES = ['FunctionCurve', 'FunctionCurveJar', 'FunctionCurveChain', 'FunctionCurveArea', 'FunctionCurveLayers'];
const ISLAND_TAG = new RegExp(`<astro-island\\b[^>]*opts="\\{&quot;name&quot;:&quot;(${ISLAND_NAMES.join('|')})&quot;[^>]*>`, 'g');
const COMPONENT_URL = /\scomponent-url="([^"]+)"/;

/** Each FunctionCurve island on a built page as { name, chunk }, the chunk a path from the site root, in page order. */
function islandChunks(dist, page) {
	const path = join(dist, page);
	if (!existsSync(path)) throw new Error(`measure-function-curve-entry: ${path} is missing; run npm run build first`);
	const islands = [...readFileSync(path, 'utf8').matchAll(ISLAND_TAG)].map(([tag, name]) => {
		const chunk = tag.match(COMPONENT_URL)?.[1];
		if (!chunk) throw new Error(`measure-function-curve-entry: the ${name} island on ${page} has no component-url`);
		return { name, chunk };
	});
	if (islands.length === 0) throw new Error(`measure-function-curve-entry: ${page} has no FunctionCurve island`);
	return islands;
}

function report(title, chunks, names) {
	console.log(title);
	let total = 0;
	for (const chunk of names) {
		total += chunks.bytesOf(chunk);
		console.log(`  ${posix.basename(chunk)}  ${chunks.bytesOf(chunk)}`);
	}
	console.log(`  total  ${total} bytes (gzip level ${GZIP_LEVEL}, ${names.length} requests)`);
	return total;
}

function main() {
	const dist = process.argv[2] ?? 'dist';
	const chunks = builtChunks(dist);
	const pagesOf = new Map();
	for (const page of PAGES) {
		const islands = islandChunks(dist, page);
		const entry = [...chunks.closure(islands.map((island) => island.chunk))];
		for (const chunk of entry) pagesOf.set(chunk, [...(pagesOf.get(chunk) ?? []), page]);
		report(`Entry on ${page} (islands: ${islands.map((island) => island.name).join(', ')})`, chunks, entry);
	}
	const all = [...pagesOf.keys()];
	report('Shared by two or more of these pages', chunks, all.filter((chunk) => pagesOf.get(chunk).length > 1));
	report('Union over the five pages', chunks, all);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
