// The derivatives page's two FunctionCurve islands as markup: the server-rendered HTML from dist/, and the hydrated
// DOM at the opening and after each board's Check. Written once, at the commit before FunctionCurve grows, and
// compared again after every later change to the board kit (decision 0026). Never regenerate them: a change here is
// a change to the published page.
//
// Usage: npm run build, npm run preview -- --port 4322, then
//   npx -y -p playwright@1.65.1 -c "node scripts/fixtures/capture-derivatives-islands.mjs [--write] [--url http://localhost:4322]"
// With --write it writes both fixtures; without, it compares and exits 1 at the first difference.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runCapture } from '../lib/capture-result.mjs';
import { steadyHandleTags } from './handle-tags.mjs';

const PLAYWRIGHT_VERSION = '1.65.1';
const DEFAULT_URL = 'http://localhost:4322';
const PAGE_PATH = '/calculus/derivatives/';
const BUILT_PAGE = fileURLToPath(new URL('../../dist/calculus/derivatives/index.html', import.meta.url));
const SSR_FIXTURE = fileURLToPath(new URL('./derivatives-islands-ssr.html', import.meta.url));
const HYDRATED_FIXTURE = fileURLToPath(new URL('./derivatives-islands-hydrated.html', import.meta.url));
/** The attributes that name built chunks, whose hashes change with any source change anywhere. */
export const STRIPPED_ATTRIBUTES = ['component-url', 'renderer-url', 'before-hydration-url'];
const BOARD_ISLAND = /opts="\{&quot;name&quot;:&quot;FunctionCurve&quot;/;
const ISLAND_COUNT = 2;
const VIEWPORT = { width: 1280, height: 1000 };
const GUESS_SLIDER = 'Your slope at x = 1';
/** Eight quarter steps from 0: the guess 2, which passes ruler-to-tangent. */
const GUESS_STEPS = 8;
const CORNER_CHOICE = 'Two different slopes';
const SETTLE_AFTER_CHECK_MS = 1500;
const HYDRATION_TIMEOUT_MS = 30000;

const OPENING_TAG = /<astro-island\b[^>]*>/g;
const strippedAttribute = new RegExp(`\\s(?:${STRIPPED_ATTRIBUTES.join('|')})="[^"]*"`, 'g');

/** Drops the chunk-naming attributes from every astro-island opening tag; uid, prefix and props stay. */
function stripChunkAttributes(html) {
	return html.replace(OPENING_TAG, (tag) => tag.replace(strippedAttribute, ''));
}

/** Every top-level astro-island element in the HTML, in page order, matched by depth so nesting cannot cut one short. */
function islandElements(html) {
	const token = /<astro-island\b|<\/astro-island>/g;
	const elements = [];
	let depth = 0;
	let start = -1;
	for (const match of html.matchAll(token)) {
		if (match[0] !== '</astro-island>') {
			if (depth === 0) start = match.index;
			depth += 1;
			continue;
		}
		depth -= 1;
		if (depth < 0) throw new Error(`capture-derivatives-islands: a stray </astro-island> at ${match.index}`);
		if (depth === 0) elements.push(html.slice(start, match.index + match[0].length));
	}
	if (depth !== 0) throw new Error('capture-derivatives-islands: an astro-island is never closed');
	return elements;
}

function boardIslands(html, where) {
	const islands = islandElements(html).filter((element) => BOARD_ISLAND.test(element.match(/<astro-island\b[^>]*>/)[0]));
	if (islands.length !== ISLAND_COUNT) throw new Error(`capture-derivatives-islands: ${where} has ${islands.length} FunctionCurve islands, expected ${ISLAND_COUNT}`);
	return islands;
}

/** One island per line, each after a comment line naming it. */
const fixtureText = (entries) => entries.map(({ name, html }) => `<!-- ${name} -->\n${html}\n`).join('');

function ssrFixture() {
	if (!existsSync(BUILT_PAGE)) throw new Error(`capture-derivatives-islands: ${BUILT_PAGE} is missing; run npm run build first`);
	const [first, second] = boardIslands(readFileSync(BUILT_PAGE, 'utf8'), 'dist');
	return fixtureText([
		{ name: 'ruler-to-tangent, server-rendered', html: stripChunkAttributes(first) },
		{ name: 'corner, server-rendered', html: stripChunkAttributes(second) },
	]);
}

/** Playwright from the npx bin directory on PATH (`npx -y -p playwright@…` puts it there); nothing is installed. */
function loadPlaywright() {
	for (const entry of (process.env.PATH ?? '').split(delimiter)) {
		const packageJson = join(entry, '..', 'playwright', 'package.json');
		if (!existsSync(packageJson)) continue;
		const { version } = JSON.parse(readFileSync(packageJson, 'utf8'));
		if (version !== PLAYWRIGHT_VERSION) throw new Error(`capture-derivatives-islands: ${packageJson} is playwright ${version}; run through npx -y -p playwright@${PLAYWRIGHT_VERSION}`);
		return createRequire(packageJson)(dirname(packageJson));
	}
	throw new Error(`capture-derivatives-islands: playwright is not on PATH; run through npx -y -p playwright@${PLAYWRIGHT_VERSION}`);
}

async function boardMarkup(page) {
	const html = await page.evaluate(() => [...document.querySelectorAll('astro-island')].map((island) => island.outerHTML).join(''));
	return boardIslands(html, 'the hydrated page').map(stripChunkAttributes);
}

/**
 * Mafs draws its SVG only once it has measured its container, a frame or more after hydration, so the capture waits
 * until every plane in the hydrated boards holds one, then for two more frames.
 */
async function waitForPlanes(page) {
	await page.waitForFunction(
		() => {
			const planes = [...document.querySelectorAll('astro-island:not([ssr]) .ms-board .MafsView')];
			return planes.every((plane) => plane.querySelector('svg'));
		},
		null,
		{ timeout: HYDRATION_TIMEOUT_MS },
	);
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function hydratedFixture(baseUrl) {
	const { chromium } = loadPlaywright();
	const browser = await chromium.launch({ channel: 'msedge' });
	try {
		const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'light', reducedMotion: 'reduce' });
		const page = await context.newPage();
		const response = await page.goto(new URL(PAGE_PATH, baseUrl).href, { waitUntil: 'load' });
		if (!response || !response.ok()) throw new Error(`capture-derivatives-islands: ${PAGE_PATH} answered ${response?.status()}`);
		await page.evaluate(() => document.fonts.ready);
		// Islands are display: contents, so client:visible watches their parent. They hydrate one at a time, in page
		// order, because Mafs numbers its grid patterns ("cartesian-0") in the order the planes mount.
		const islands = page.locator('astro-island');
		for (let index = 0; index < (await islands.count()); index += 1) {
			const island = islands.nth(index);
			await island.evaluate((element) => element.parentElement.scrollIntoView({ block: 'center' }));
			await page.waitForFunction((element) => !element.hasAttribute('ssr'), await island.elementHandle(), { timeout: HYDRATION_TIMEOUT_MS });
			await waitForPlanes(page);
		}
		await page.waitForFunction(() => document.querySelectorAll('astro-island[ssr]').length === 0, null, { timeout: HYDRATION_TIMEOUT_MS });
		await waitForPlanes(page);
		const [rulerOpening, cornerOpening] = await boardMarkup(page);

		const boards = page.locator('astro-island').filter({ has: page.locator('.ms-board') });
		const rulerBoard = boards.nth(0);
		const cornerBoard = boards.nth(1);
		await rulerBoard.getByRole('slider', { name: GUESS_SLIDER, exact: true }).focus();
		for (let step = 0; step < GUESS_STEPS; step += 1) await page.keyboard.press('ArrowRight');
		await rulerBoard.getByRole('button', { name: 'Check', exact: true }).click();
		await cornerBoard.getByRole('radio', { name: CORNER_CHOICE, exact: true }).click();
		await cornerBoard.getByRole('button', { name: 'Check', exact: true }).click();
		await page.waitForTimeout(SETTLE_AFTER_CHECK_MS);
		await waitForPlanes(page);
		const [rulerChecked, cornerChecked] = await boardMarkup(page);
		return fixtureText([
			{ name: 'ruler-to-tangent, hydrated, opening', html: rulerOpening },
			{ name: 'corner, hydrated, opening', html: cornerOpening },
			{ name: 'ruler-to-tangent, hydrated, after Check', html: rulerChecked },
			{ name: 'corner, hydrated, after Check', html: cornerChecked },
		]);
	} finally {
		await browser.close();
	}
}

const CONTEXT_CHARS = 120;

/** Exits 1 at the first line that differs, with the text around the first differing character. */
function compare(path, captured) {
	const expected = steadyHandleTags(readFileSync(path, 'utf8').replace(/\r\n/g, '\n'));
	const actual = steadyHandleTags(captured);
	if (expected === actual) return true;
	const want = expected.split('\n');
	const got = actual.split('\n');
	const line = want.findIndex((text, index) => text !== got[index]);
	const at = line < 0 ? want.length : line;
	const one = want[at] ?? '';
	const two = got[at] ?? '';
	let char = 0;
	while (char < one.length && one[char] === two[char]) char += 1;
	const from = Math.max(0, char - CONTEXT_CHARS / 2);
	console.error(`${path} differs at line ${at + 1}, character ${char + 1}:`);
	console.error(`  fixture: ${one.slice(from, from + CONTEXT_CHARS)}`);
	console.error(`  page:    ${two.slice(from, from + CONTEXT_CHARS)}`);
	return false;
}

async function main() {
	const args = process.argv.slice(2);
	const write = args.includes('--write');
	const urlFlag = args.indexOf('--url');
	const baseUrl = urlFlag >= 0 ? args[urlFlag + 1] : DEFAULT_URL;
	if (!baseUrl) throw new Error('capture-derivatives-islands: --url needs a value');
	const ssr = ssrFixture();
	const hydrated = await hydratedFixture(baseUrl);
	if (write) {
		writeFileSync(SSR_FIXTURE, ssr);
		writeFileSync(HYDRATED_FIXTURE, hydrated);
		console.log(`wrote ${SSR_FIXTURE} and ${HYDRATED_FIXTURE}`);
		return 'wrote';
	}
	return [compare(SSR_FIXTURE, ssr), compare(HYDRATED_FIXTURE, hydrated)].every(Boolean);
}

// check-boards imports STRIPPED_ATTRIBUTES, so the capture runs only when this file is the script node was given.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await runCapture('capture-derivatives-islands', main);
