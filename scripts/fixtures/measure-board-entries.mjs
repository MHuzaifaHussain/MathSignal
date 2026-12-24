// What every page with a board loads: the JS chunks its board islands reach through static imports (the entry), and
// those plus the lazy chunks its setups load (the page total), as requests and gzip level 9 bytes, by the method of
// measure-distribution-entry.mjs. A change to one board can split or grow chunks other pages share, so each join is
// compared with the commit before it, and decision 0035 keeps one account of every page.
//
// Usage: npm run build, then node scripts/fixtures/measure-board-entries.mjs [dist] [--json <file>]
//   [--against <file> --limits <entryRequests>,<entryBytes>,<totalRequests>,<totalBytes> [--pages <page>,<page>…]]
// --json saves the figures. --against compares them with a saved file and exits 1, naming page and figure, when a page
// grew by more than the limits; a page the file lacks is new, and only listed.
//   node scripts/fixtures/measure-board-entries.mjs --table <file>…
// prints a Markdown table, a row per page and two columns per saved file: entry and page total.
//
// A page counts when it has any React island that isn't in NOT_BOARDS, so a board added later is measured without a
// change here.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const GZIP_LEVEL = 9;
/** The React islands that are no board: the code runner's controls and the embedded notebook. */
const NOT_BOARDS = ['PyRunControls', 'MarimoEmbed'];
const ISLAND_TAG = /<astro-island\b[^>]*>/g;
const ISLAND_NAME = /\sopts="\{&quot;name&quot;:&quot;(\w+)&quot;/;
const COMPONENT_URL = /\scomponent-url="([^"]+)"/;
const SETUP_PROP = /&quot;setup&quot;:\[0,&quot;([^&]+)&quot;\]/;
/** `import{a as b}from"./x.js"`, `import"./x.js"` and `export{a}from"./x.js"`; never `import(…)`, which is lazy. */
const STATIC_IMPORT = /(?:\bimport\s*(?:[^'"`()]*?\bfrom\s*)?|\bexport\s*(?:\*|\{[^}]*\})\s*from\s*)["']([^"']+)["']/g;
const DYNAMIC_IMPORT = /\bimport\(\s*["'`]([^"'`]+)["'`]\s*\)/g;

/**
 * The lazy chunk each setup loads on the islands that have some; null for a setup the entry draws itself. A setup or an
 * island not listed here is counted with every lazy chunk its island could load, and the output says so.
 */
const LAZY_CHUNK_OF = {
	DistributionBoard: {
		'candy-build': null, 'coins-heads': null, 'candy-balance': null, 'candy-spread': null, 'hats-balance': null,
		'coins-binomial': 'FamilyBoard', 'binomial-spread': 'FamilyBoard',
		'sand-pour': 'DensityBoard', 'sand-interval': 'DensityBoard',
		'stars-slices': 'CountBoard', 'poisson-rate': 'CountBoard', 'first-six': 'CountBoard', 'geometric-memory': 'CountBoard',
		'two-dice-sum': 'SumBoard', 'dice-pairings': 'SumBoard',
	},
	// The bell takes no setup; an island without one is looked up as ''.
	NormalDistribution: { '': null, 'taller-for-age': 'ZBoard' },
};

const figure = (requests, bytes) => ({ requests, bytes });
const figureText = ({ requests, bytes }) => `${requests} requests, ${bytes} B`;

// ---- Chunks ----

const resolveFrom = (chunk, specifier) => posix.normalize(posix.join(posix.dirname(chunk), specifier));

/** The chunks of one build: each read, scanned and gzipped once. */
function chunksOf(dist) {
	const known = new Map();
	const read = (chunk) => {
		if (!known.has(chunk)) {
			const bytes = readFileSync(join(dist, chunk));
			const text = bytes.toString('utf8');
			const targets = (pattern) => [...text.matchAll(pattern)].map(([, specifier]) => resolveFrom(chunk, specifier));
			known.set(chunk, { bytes: gzipSync(bytes, { level: GZIP_LEVEL }).length, imports: targets(STATIC_IMPORT), lazy: targets(DYNAMIC_IMPORT) });
		}
		return known.get(chunk);
	};
	/** The start chunks and every chunk they reach through static imports, each once: a Set grows while it is walked. */
	const closure = (starts) => {
		const reached = new Set(starts);
		for (const chunk of reached) read(chunk).imports.forEach((target) => reached.add(target));
		return reached;
	};
	return { closure, lazyOf: (chunk) => read(chunk).lazy, figureOf: (chunks) => figure(chunks.size, [...chunks].reduce((total, chunk) => total + read(chunk).bytes, 0)) };
}

// ---- Pages ----

/** Every built page's folder, as a path from the site root with forward slashes; the home page is "/". */
function builtPages(dist) {
	return readdirSync(dist, { recursive: true })
		.filter((file) => basename(file) === 'index.html')
		.map((file) => dirname(file).split(sep).join('/'))
		.map((folder) => (folder === '.' ? '/' : folder))
		.sort();
}

/** The board islands of a page in page order: the component's name, its setup or null, and its chunk. */
function boardIslands(dist, page) {
	const html = readFileSync(join(dist, page, 'index.html'), 'utf8');
	return [...html.matchAll(ISLAND_TAG)].flatMap(([tag]) => {
		const name = tag.match(ISLAND_NAME)?.[1];
		if (!name) throw new Error(`measure-board-entries: an island on ${page} has no name`);
		if (NOT_BOARDS.includes(name)) return [];
		const chunk = tag.match(COMPONENT_URL)?.[1];
		if (!chunk) throw new Error(`measure-board-entries: the ${name} island on ${page} has no component-url`);
		return [{ name, setup: tag.match(SETUP_PROP)?.[1] ?? null, chunk }];
	});
}

/** The lazy chunks an island's setup loads, and whether they had to be assumed. */
function lazyStarts(chunks, { name, setup, chunk }) {
	const all = chunks.lazyOf(chunk);
	if (all.length === 0) return { starts: [], assumed: false };
	const known = LAZY_CHUNK_OF[name];
	if (!known || !Object.hasOwn(known, setup ?? '')) return { starts: all, assumed: true };
	const wanted = known[setup ?? ''];
	if (wanted === null) return { starts: [], assumed: false };
	const starts = all.filter((target) => posix.basename(target).startsWith(`${wanted}.`));
	if (starts.length !== 1) throw new Error(`measure-board-entries: ${name} "${setup}" loads ${wanted}, but ${chunk} imports ${starts.length} chunks of that name`);
	return { starts, assumed: false };
}

/** Every page with a board: its islands, its entry, its total, and the islands whose lazy chunks were assumed. */
function measure(dist) {
	if (!existsSync(join(dist, 'index.html'))) throw new Error(`measure-board-entries: ${dist} holds no built site; run npm run build first`);
	const chunks = chunksOf(dist);
	const pages = builtPages(dist).flatMap((page) => {
		const islands = boardIslands(dist, page);
		if (islands.length === 0) return [];
		const entry = chunks.closure(islands.map(({ chunk }) => chunk));
		const lazy = islands.map((island) => lazyStarts(chunks, island));
		const total = chunks.closure([...entry, ...lazy.flatMap(({ starts }) => starts)]);
		const names = islands.map(({ name, setup }) => (setup ? `${name} ${setup}` : name));
		return [{ page, islands: names, entry: chunks.figureOf(entry), total: chunks.figureOf(total), assumedLazy: names.filter((_, index) => lazy[index].assumed) }];
	});
	if (pages.length === 0) throw new Error(`measure-board-entries: no page of ${dist} has a board`);
	return { gzipLevel: GZIP_LEVEL, pages };
}

function print({ pages }) {
	for (const { page, islands, entry, total, assumedLazy } of pages) {
		console.log(`${page} (${islands.join(', ')}): entry ${figureText(entry)}; page total ${figureText(total)}`);
		if (assumedLazy.length > 0) console.log(`  counted with every lazy chunk its island has, because its setup isn't in LAZY_CHUNK_OF: ${assumedLazy.join(', ')}`);
	}
	console.log(`${pages.length} pages with a board (gzip level ${GZIP_LEVEL})`);
}

// ---- The compare and the table ----

function readSaved(file) {
	const saved = JSON.parse(readFileSync(file, 'utf8'));
	if (saved.gzipLevel !== GZIP_LEVEL || !Array.isArray(saved.pages)) throw new Error(`measure-board-entries: ${file} isn't a file this script saved`);
	return saved;
}

/** "1,459,3,1000" as the most each figure may grow. */
function parseLimits(text) {
	const values = (text ?? '').split(',').map(Number);
	if (!text || values.length !== 4 || !values.every((value) => Number.isInteger(value) && value >= 0)) throw new Error('measure-board-entries: --limits takes four whole numbers: entry requests, entry bytes, total requests, total bytes');
	return { entry: figure(values[0], values[1]), total: figure(values[2], values[3]) };
}

const growthText = (growth) => (growth >= 0 ? `+${growth}` : `−${-growth}`);

/** Every figure that grew past its limit, and every page that went missing, as lines; prints each page's growth. */
function pastLimits(now, before, limits, only) {
	const failures = [];
	const known = new Set([...now.pages, ...before.pages].map(({ page }) => page));
	for (const page of only ?? []) if (!known.has(page)) throw new Error(`measure-board-entries: --pages names "${page}", which has no board in either build`);
	const wanted = (page) => !only || only.includes(page);
	const older = new Map(before.pages.map((entry) => [entry.page, entry]));
	for (const current of now.pages.filter(({ page }) => wanted(page))) {
		const base = older.get(current.page);
		if (!base) {
			console.log(`${current.page}: new, so nothing to compare it with`);
			continue;
		}
		const growths = ['entry', 'total'].map((part) => figure(current[part].requests - base[part].requests, current[part].bytes - base[part].bytes));
		console.log(`${current.page}: entry ${growthText(growths[0].requests)} requests, ${growthText(growths[0].bytes)} B; page total ${growthText(growths[1].requests)} requests, ${growthText(growths[1].bytes)} B`);
		['entry', 'total'].forEach((part, index) => {
			for (const unit of ['requests', 'bytes']) {
				if (growths[index][unit] > limits[part][unit]) failures.push(`${current.page}: ${part} ${unit} grew from ${base[part][unit]} to ${current[part][unit]}, ${growthText(growths[index][unit])}, past the limit of +${limits[part][unit]}`);
			}
		});
	}
	const present = new Set(now.pages.map(({ page }) => page));
	for (const { page } of before.pages) if (wanted(page) && !present.has(page)) failures.push(`${page}: has no board any more`);
	return failures;
}

/** One Markdown row per page over the saved files, in the order given; a page a file lacks has "–". */
function printTable(files) {
	const saved = files.map((file) => ({ name: basename(file, '.json').replace(/^entries-/, ''), pages: new Map(readSaved(file).pages.map((entry) => [entry.page, entry])) }));
	const pages = [...new Set(saved.flatMap(({ pages: known }) => [...known.keys()]))].sort();
	console.log(`| Page |${saved.map(({ name }) => ` ${name}: entry | ${name}: total |`).join('')}`);
	console.log(`|---|${saved.map(() => '---|---|').join('')}`);
	for (const page of pages) {
		const cells = saved.map(({ pages: known }) => ['entry', 'total'].map((part) => (known.has(page) ? ` ${figureText(known.get(page)[part])} |` : ' – |')).join(''));
		console.log(`| ${page} |${cells.join('')}`);
	}
}

function main() {
	const args = process.argv.slice(2);
	if (args[0] === '--table') {
		if (args.length < 2) throw new Error('measure-board-entries: --table needs at least one saved file');
		printTable(args.slice(1));
		return;
	}
	const options = { '--json': null, '--against': null, '--limits': null, '--pages': null };
	const folders = [];
	for (let index = 0; index < args.length; index += 1) {
		if (!args[index].startsWith('--')) folders.push(args[index]);
		else if (Object.hasOwn(options, args[index]) && args[index + 1]) options[args[index]] = args[(index += 1)];
		else throw new Error(`measure-board-entries: ${args[index]} is unknown or needs a value`);
	}
	if (folders.length > 1) throw new Error(`measure-board-entries: one build at a time, not ${folders.join(' and ')}`);
	if (options['--against'] === null && (options['--limits'] || options['--pages'])) throw new Error('measure-board-entries: --limits and --pages go with --against');
	const limits = options['--against'] ? parseLimits(options['--limits']) : null;
	const now = measure(folders[0] ?? 'dist');
	print(now);
	if (options['--json']) writeFileSync(options['--json'], `${JSON.stringify(now, null, '\t')}\n`);
	if (!limits) return;
	const failures = pastLimits(now, readSaved(options['--against']), limits, options['--pages']?.split(','));
	failures.forEach((failure) => console.error(failure));
	if (failures.length > 0) process.exit(1);
	console.log(`every page is within its limits against ${options['--against']}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
