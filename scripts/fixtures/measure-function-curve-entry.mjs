// The FunctionCurve entry-chunk metric (decision 0034), by the method of measure-distribution-entry.mjs: on each of the
// five pages with a FunctionCurve board, each island's own chunk and every chunk it reaches through static imports,
// each gzipped at level 9, counted once per page; then the chunks two or more pages share, and every chunk any of them
// loads. Run before and after the logit family lands, so the growth the published pages pay is measured, not guessed.
//
// Usage: npm run build, then node scripts/fixtures/measure-function-curve-entry.mjs [dist]
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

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
/** `import{a as b}from"./x.js"`, `import"./x.js"` and `export{a}from"./x.js"`; never `import(…)`, which is lazy. */
const STATIC_IMPORT = /(?:\bimport\s*(?:[^'"`()]*?\bfrom\s*)?|\bexport\s*(?:\*|\{[^}]*\})\s*from\s*)["']([^"']+)["']/g;
const GZIP_LEVEL = 9;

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

const resolveFrom = (chunk, specifier) => posix.normalize(posix.join(posix.dirname(chunk), specifier));
const readChunk = (dist, chunk) => readFileSync(join(dist, chunk), 'utf8');

/** The start chunks and every chunk they reach through static imports, each once, in the order first reached. */
function staticClosure(dist, starts) {
	const reached = [...new Set(starts)];
	for (let index = 0; index < reached.length; index += 1) {
		const chunk = reached[index];
		for (const [, specifier] of readChunk(dist, chunk).matchAll(STATIC_IMPORT)) {
			const target = resolveFrom(chunk, specifier);
			if (!reached.includes(target)) reached.push(target);
		}
	}
	return reached;
}

function report(title, chunks, sizes) {
	console.log(title);
	let total = 0;
	for (const chunk of chunks) {
		total += sizes.get(chunk);
		console.log(`  ${posix.basename(chunk)}  ${sizes.get(chunk)}`);
	}
	console.log(`  total  ${total} bytes (gzip level ${GZIP_LEVEL}, ${chunks.length} requests)`);
	return total;
}

function main() {
	const dist = process.argv[2] ?? 'dist';
	const sizes = new Map();
	const sizeOf = (chunk) => {
		if (!sizes.has(chunk)) sizes.set(chunk, gzipSync(readFileSync(join(dist, chunk)), { level: GZIP_LEVEL }).length);
		return sizes.get(chunk);
	};
	const pagesOf = new Map();
	for (const page of PAGES) {
		const islands = islandChunks(dist, page);
		const chunks = staticClosure(dist, islands.map((island) => island.chunk));
		chunks.forEach(sizeOf);
		for (const chunk of chunks) pagesOf.set(chunk, [...(pagesOf.get(chunk) ?? []), page]);
		report(`Entry on ${page} (islands: ${islands.map((island) => island.name).join(', ')})`, chunks, sizes);
	}
	const all = [...pagesOf.keys()];
	report('Shared by two or more of these pages', all.filter((chunk) => pagesOf.get(chunk).length > 1), sizes);
	report('Union over the five pages', all, sizes);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
