// The seven batch-2 DistributionBoard islands as markup: the server-rendered HTML from dist/, and the hydrated DOM at
// the opening and after each step of a fixed action list per island. Written once, before the board's shared modules
// grow for the distribution curve island, and compared again after every later change to them (decision 0035). Never
// regenerate them: a change here is a change to a published page.
//
// Usage: npm run build, npm run preview -- --port 4322, then
//   npx -y -p playwright@1.65.1 -c "node scripts/fixtures/capture-distribution-batch2-islands.mjs [--write] [--url http://localhost:4322]"
// With --write it writes both fixtures; without, it compares and exits 1 at the first difference.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runCapture } from '../lib/capture-result.mjs';
import { STRIPPED_ATTRIBUTES } from './capture-distribution-islands.mjs';

export { STRIPPED_ATTRIBUTES };

const PLAYWRIGHT_VERSION = '1.65.1';
const DEFAULT_URL = 'http://localhost:4322';
const SSR_FIXTURE = fileURLToPath(new URL('./distribution-batch2-islands-ssr.html', import.meta.url));
const HYDRATED_FIXTURE = fileURLToPath(new URL('./distribution-batch2-islands-hydrated.html', import.meta.url));
const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));
const BOARD_ISLAND = /opts="\{&quot;name&quot;:&quot;DistributionBoard&quot;/;
const BOARD_SELECTOR = 'astro-island[opts*=\'"name":"DistributionBoard"\']';
const VIEWPORT = { width: 1280, height: 1000 };
/** After every press or key: reduced motion, so nothing animates. */
const ACTION_WAIT_MS = 300;
/**
 * After every step, before the capture: past the keyboard commit delay of − / + bursts and sliders (600 ms,
 * boardTiming.ts) and the live region's refill gap (REANNOUNCE_GAP_MS, announcer.ts), so no announcement is still on its way.
 */
const STEP_SETTLE_MS = 1000;
const HYDRATION_TIMEOUT_MS = 30000;
/** A press loop that never meets its refusal is a broken step, not a long one. */
const MAX_PRESSES = 12;

/** The four batch-2 pages, in the order their islands appear in the fixtures, with each island's setup in page order. */
const PAGES = [
	{ path: '/probability/poisson-distribution/', setups: ['stars-slices', 'poisson-rate'] },
	{ path: '/probability/waiting-times-geometric-distribution/', setups: ['first-six', 'geometric-memory'] },
	{ path: '/probability/linearity-of-expectation/', setups: ['hats-balance'] },
	{ path: '/probability/sums-of-random-variables/', setups: ['two-dice-sum', 'dice-pairings'] },
];
/** The islands the server markup fixture holds. */
export const BATCH2_ISLAND_COUNT = PAGES.reduce((total, { setups }) => total + setups.length, 0);

// ---- The action lists (frozen with the fixture) ----
// Each step is a name and a list of actions. An action finds its control by role and accessible name, inside the
// island; a missing control throws, naming the island and the step. A guess option or preset with a spoken form is
// named by it, since its visible text is hidden from the accessibility tree.
const press = (name) => ({ kind: 'press', role: 'button', name });
const toggle = (name) => ({ kind: 'press', role: 'switch', name });
const choose = (name) => ({ kind: 'press', role: 'radio', name });
const preset = (name) => ({ kind: 'press', role: 'button', name, group: 'Presets' });
const pressUntilRefused = (name, group) => ({ kind: 'until-refused', role: 'button', name, group });
const keys = (role, name, key, times) => ({ kind: 'keys', role, name, key, times });
const CHECK = press('Check');
const TABLE_VIEW = toggle('Table view');
const SPREAD = toggle('Show the spread');

const STEPS = {
	'stars-slices': [
		['press Check with no guess (refused)', [CHECK]],
		['pick It rises, then settles, then Check', [choose('It rises, then settles'), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['preset 60 slices', [preset('60 slices')]],
	],
	'poisson-rate': [
		// No guess on this board, so its refusal is the read pair's end.
		["press the read pair's Fewer stars until it refuses", [pressUntilRefused('Fewer stars', 'Read the bar for')]],
		['Table view on', [TABLE_VIEW]],
		['Show the spread on', [SPREAD]],
		// From Shooting stars with the spread on, so the ghost shows.
		['preset Eight an hour', [preset('Eight an hour')]],
	],
	'first-six': [
		// No spread switch and no presets on this board.
		['press Check with no guess (refused)', [CHECK]],
		['pick Roll 1, then Check', [choose('Roll 1'), CHECK]],
		['Table view on', [TABLE_VIEW]],
	],
	'geometric-memory': [
		['press Check with no guess (refused)', [CHECK]],
		['pick Exactly 1/6, then Check', [choose('Exactly 1 over 6'), CHECK]],
		['Table view on', [TABLE_VIEW]],
		// Check sets 5 misses, which hide the mean and spread marks; with 0 misses the switch shows them.
		['Tries already missed Home, then Show the spread on', [keys('slider', 'Tries already missed', 'Home', 1), SPREAD]],
		['preset Coin, p = 1/2', [preset('Coin, p equals 1 over 2')]],
	],
	'hats-balance': [
		['press Balance it with the pencil parked (refused)', [press('Balance it')]],
		// From the parked −0.5 to 1, the balance point of Hats returned.
		['Pencil position ArrowRight ×9, then Balance it', [keys('slider', 'Pencil position', 'ArrowRight', 9), press('Balance it')]],
		['Table view on', [TABLE_VIEW]],
		["preset Ana's hat", [preset("Ana's hat")]],
	],
	'two-dice-sum': [
		// No spread switch and no presets on this board.
		['press Check with no guess (refused)', [CHECK]],
		['pick 7 alone, then Check', [choose('7 alone, six times as likely as 12'), CHECK]],
		['Table view on', [TABLE_VIEW]],
	],
	'dice-pairings': [
		['press Check with no guess (refused)', [CHECK]],
		// Check turns the spread on.
		['pick About 2.4, then Check', [choose('About 2.4'), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['Show the spread off', [SPREAD]],
		['preset Copy', [preset('Copy')]],
		['Show the spread on', [SPREAD]],
	],
};

// ---- Markup ----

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
		if (depth < 0) throw new Error(`capture-distribution-batch2-islands: a stray </astro-island> at ${match.index}`);
		if (depth === 0) elements.push(html.slice(start, match.index + match[0].length));
	}
	if (depth !== 0) throw new Error('capture-distribution-batch2-islands: an astro-island is never closed');
	return elements;
}

function boardIslands(html, where, expected) {
	const islands = islandElements(html).filter((element) => BOARD_ISLAND.test(element.match(/<astro-island\b[^>]*>/)[0]));
	if (islands.length !== expected) throw new Error(`capture-distribution-batch2-islands: ${where} has ${islands.length} DistributionBoard islands, expected ${expected}`);
	return islands;
}

/** One island per entry, each after a comment line naming it. */
const fixtureText = (entries) => entries.map(({ name, html }) => `<!-- ${name} -->\n${html}\n`).join('');

function ssrFixture() {
	const entries = PAGES.flatMap(({ path, setups }) => {
		const built = join(DIST, path, 'index.html');
		if (!existsSync(built)) throw new Error(`capture-distribution-batch2-islands: ${built} is missing; run npm run build first`);
		const islands = boardIslands(readFileSync(built, 'utf8'), built, setups.length);
		return islands.map((html, index) => ({ name: `${setups[index]}, server-rendered`, html: stripChunkAttributes(html) }));
	});
	return fixtureText(entries);
}

// ---- The browser ----

/** Playwright from the npx bin directory on PATH (`npx -y -p playwright@…` puts it there); nothing is installed. */
function loadPlaywright() {
	for (const entry of (process.env.PATH ?? '').split(delimiter)) {
		const packageJson = join(entry, '..', 'playwright', 'package.json');
		if (!existsSync(packageJson)) continue;
		const { version } = JSON.parse(readFileSync(packageJson, 'utf8'));
		if (version !== PLAYWRIGHT_VERSION) throw new Error(`capture-distribution-batch2-islands: ${packageJson} is playwright ${version}; run through npx -y -p playwright@${PLAYWRIGHT_VERSION}`);
		return createRequire(packageJson)(dirname(packageJson));
	}
	throw new Error(`capture-distribution-batch2-islands: playwright is not on PATH; run through npx -y -p playwright@${PLAYWRIGHT_VERSION}`);
}

/**
 * Loads the page and hydrates every island on it. Islands are display: contents, so client:visible watches their
 * parent; each is scrolled into view in page order. The count and sums modes are lazy chunks: their server HTML stays
 * in place, unhydrated, until the chunk arrives, so the wait ends only once a control in every board carries React's
 * fiber.
 */
async function loadHydrated(page, baseUrl, path) {
	const response = await page.goto(new URL(path, baseUrl).href, { waitUntil: 'load' });
	if (!response || !response.ok()) throw new Error(`capture-distribution-batch2-islands: ${path} answered ${response?.status()}`);
	await page.evaluate(() => document.fonts.ready);
	const islands = page.locator('astro-island');
	for (let index = 0; index < (await islands.count()); index += 1) {
		const island = islands.nth(index);
		await island.evaluate((element) => element.parentElement.scrollIntoView({ block: 'center' }));
		await page.waitForFunction((element) => !element.hasAttribute('ssr'), await island.elementHandle(), { timeout: HYDRATION_TIMEOUT_MS });
	}
	await page.waitForFunction(() => document.querySelectorAll('astro-island[ssr]').length === 0, null, { timeout: HYDRATION_TIMEOUT_MS });
	await page.waitForFunction(
		(selector) =>
			[...document.querySelectorAll(selector)].every((board) => {
				const control = board.querySelector('button, input');
				return control !== null && Object.keys(control).some((key) => key.startsWith('__reactFiber$'));
			}),
		BOARD_SELECTOR,
		{ timeout: HYDRATION_TIMEOUT_MS },
	);
	await page.waitForLoadState('networkidle');
}

/** The one control an action names, inside its island (and its group, if the action has one). */
async function controlFor(island, action, where) {
	const scope = action.group ? island.getByRole('group', { name: action.group, exact: true }) : island;
	const control = scope.getByRole(action.role, { name: action.name, exact: true });
	const count = await control.count();
	if (count !== 1) throw new Error(`capture-distribution-batch2-islands: ${where} finds ${count} ${action.role} controls named "${action.name}"${action.group ? ` in "${action.group}"` : ''}`);
	return control;
}

const isRefused = async (control) => (await control.getAttribute('aria-disabled')) === 'true';

/**
 * A real click at the control. A refused control is aria-disabled but stays pressable (guided/refusal.tsx), and
 * Playwright counts aria-disabled as not enabled, so that press skips the enabled wait.
 */
async function click(page, control) {
	await control.click({ force: await isRefused(control) });
	await page.waitForTimeout(ACTION_WAIT_MS);
}

async function perform(page, island, action, where) {
	const control = await controlFor(island, action, where);
	if (action.kind === 'press') {
		await click(page, control);
		return;
	}
	if (action.kind === 'keys') {
		await control.focus();
		for (let time = 0; time < action.times; time += 1) {
			await page.keyboard.press(action.key);
			await page.waitForTimeout(ACTION_WAIT_MS);
		}
		return;
	}
	// until-refused: press while the control goes through; the press made while it is marked refused is the last.
	for (let presses = 0; presses < MAX_PRESSES; presses += 1) {
		const refused = await isRefused(control);
		await click(page, control);
		if (refused) return;
	}
	throw new Error(`capture-distribution-batch2-islands: ${where} pressed "${action.name}" ${MAX_PRESSES} times and it never refused`);
}

/** The island's markup, after the mouse leaves the board so no hover link is left on a row. */
async function islandMarkup(page, island) {
	await page.mouse.move(0, 0);
	await page.waitForTimeout(STEP_SETTLE_MS);
	return stripChunkAttributes(await island.evaluate((element) => element.outerHTML));
}

async function captureIsland(page, baseUrl, path, index, setupId) {
	await loadHydrated(page, baseUrl, path);
	const island = page.locator(BOARD_SELECTOR).nth(index);
	const entries = [{ name: `${setupId}, hydrated, opening`, html: await islandMarkup(page, island) }];
	for (const [step, actions] of STEPS[setupId]) {
		const where = `${setupId} step "${step}"`;
		for (const action of actions) await perform(page, island, action, where);
		entries.push({ name: `${setupId}, hydrated, ${step}`, html: await islandMarkup(page, island) });
	}
	return entries;
}

async function hydratedFixture(baseUrl) {
	const { chromium } = loadPlaywright();
	const browser = await chromium.launch({ channel: 'msedge' });
	try {
		const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'light', reducedMotion: 'reduce' });
		const page = await context.newPage();
		const entries = [];
		// The page is loaded again for every island, so each one starts from its opening.
		for (const { path, setups } of PAGES) {
			for (const [index, setupId] of setups.entries()) entries.push(...(await captureIsland(page, baseUrl, path, index, setupId)));
		}
		return fixtureText(entries);
	} finally {
		await browser.close();
	}
}

const CONTEXT_CHARS = 120;

/** False at the first line that differs, after printing the text around the first differing character. */
function compare(path, actual) {
	const expected = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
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
	if (!baseUrl) throw new Error('capture-distribution-batch2-islands: --url needs a value');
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

// check-boards imports from this file, so the capture runs only when this file is the script node was given.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await runCapture('capture-distribution-batch2-islands', main);
