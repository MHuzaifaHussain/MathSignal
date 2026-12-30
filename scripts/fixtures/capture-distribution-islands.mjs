// The eight published DistributionBoard islands as markup: the server-rendered HTML from dist/, and the hydrated DOM
// at the opening and after each step of a fixed action list per island. Written once, at the commit before the board
// grows its count and sums modes, and compared again after every later change to the board's shared files
// (decision 0027). Never regenerate them: a change here is a change to a published page.
//
// Usage: npm run build, npm run preview -- --port 4322, then
//   npx -y -p playwright@1.65.1 -c "node scripts/fixtures/capture-distribution-islands.mjs [--write] [--url http://localhost:4322]"
// With --write it writes both fixtures; without, it compares and exits 1 at the first difference.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runCapture } from '../lib/capture-result.mjs';

const PLAYWRIGHT_VERSION = '1.65.1';
const DEFAULT_URL = 'http://localhost:4322';
const SSR_FIXTURE = fileURLToPath(new URL('./distribution-islands-ssr.html', import.meta.url));
const HYDRATED_FIXTURE = fileURLToPath(new URL('./distribution-islands-hydrated.html', import.meta.url));
const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));
/** The attributes that name built chunks, whose hashes change with any source change anywhere. */
export const STRIPPED_ATTRIBUTES = ['component-url', 'renderer-url', 'before-hydration-url'];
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

/** The four published pages, in the order their islands appear in the fixtures, with each island's setup in page order. */
const PAGES = [
	{ path: '/probability/random-variables-and-distributions/', setups: ['candy-build', 'coins-heads'] },
	{ path: '/probability/expectation-and-variance/', setups: ['candy-balance', 'candy-spread'] },
	{ path: '/probability/binomial-distribution/', setups: ['coins-binomial', 'binomial-spread'] },
	{ path: '/probability/probability-density-functions/', setups: ['sand-pour', 'sand-interval'] },
];

// ---- The action lists (frozen with the fixture) ----
// Each step is a name and a list of actions. An action finds its control by role and accessible name, inside the
// island; a missing control throws, naming the island and the step.
const press = (name) => ({ kind: 'press', role: 'button', name });
const pressTimes = (name, times) => Array.from({ length: times }, () => press(name));
const toggle = (name) => ({ kind: 'press', role: 'switch', name });
const choose = (group, name) => ({ kind: 'press', role: 'radio', name, group });
const preset = (name) => ({ kind: 'press', role: 'button', name, group: 'Presets' });
const pressUntilRefused = (name, group) => ({ kind: 'until-refused', role: 'button', name, group });
const keys = (role, name, key, times, group) => ({ kind: 'keys', role, name, key, times, group });
const TABLE_VIEW = toggle('Table view');

const STEPS = {
	'candy-build': [
		['press Check (not yet)', [press('Check')]],
		["press face 1's − until it refuses", [pressUntilRefused('Fewer candies for face 1')]],
		// The presets are hidden while the chart is covered (OutcomeBoard.tsx: `!covered && setup.presets.length > 0`),
		// so the Game card values are set with the steppers, then Check matches.
		['set the Game card with + (faces 4, 5, 6 to 1, 1, 5), then Check (matched)', [press('More candies for face 4'), press('More candies for face 5'), ...pressTimes('More candies for face 6', 5), press('Check')]],
		['Table view on', [TABLE_VIEW]],
		['choose Numbers under Show as', [choose('Show as', 'Numbers')]],
	],
	'coins-heads': [
		['press Check (not yet)', [press('Check')]],
		['press Lower X for HH at its range end (refused)', [pressUntilRefused('Lower X for HH')]],
		// Covered, so no presets yet (as on candy-build): Number of heads is set with the steppers, then Check matches.
		['set Number of heads with + (HH 2, HT 1, TH 1), then Check (matched)', [...pressTimes('Raise X for HH', 2), press('Raise X for HT'), press('Raise X for TH'), press('Check')]],
		['Table view on', [TABLE_VIEW]],
		['choose Numbers under Show as', [choose('Show as', 'Numbers')]],
		['preset Coins match', [preset('Coins match')]],
	],
	'candy-balance': [
		['press Balance it with the pencil parked (refused)', [press('Balance it')]],
		['Pencil position ArrowRight ×3, then Balance it', [keys('slider', 'Pencil position', 'ArrowRight', 3), press('Balance it')]],
		['Table view on', [TABLE_VIEW]],
		['preset Lopsided', [preset('Lopsided')]],
	],
	'candy-spread': [
		['press More candies for face 1 (refused: fixed values)', [press('More candies for face 1')]],
		['Show the spread on', [toggle('Show the spread')]],
		['preset Many amounts', [preset('Many amounts')]],
		['Table view on', [TABLE_VIEW]],
	],
	'coins-binomial': [
		['press Check with no guess (refused)', [press('Check')]],
		['pick About 1 time in 2, then Check', [choose('Your guess for 6 heads in 10 flips', 'About 1 time in 2'), press('Check')]],
		['Table view on', [TABLE_VIEW]],
		['preset 1 coin', [preset('1 coin')]],
		["press the read pair's − until it refuses", [pressUntilRefused('Fewer heads to read', 'Read the bar for')]],
	],
	'binomial-spread': [
		['Show the spread on', [toggle('Show the spread')]],
		['preset Right 9 in 10', [preset('Right 9 in 10')]],
		['Table view on', [TABLE_VIEW]],
		["press the read pair's − until it refuses", [pressUntilRefused('Fewer successes to read', 'Read the bar for')]],
	],
	'sand-pour': [
		// Bar width is a radio group shown only in the Bars view (DensityBoard.tsx: `state.stage === "bars"`), so its
		// ArrowLeft comes before Curve; sand-pour has no "Show the mean and spread" switch (densitySetups.ts: spreadSwitch false).
		['Bar width ArrowLeft ×1', [keys('radio', '1 cm', 'ArrowLeft', 1, 'Bar width')]],
		['choose Curve under Show as', [choose('Show as', 'Curve')]],
		['preset Sand heap', [preset('Sand heap')]],
		['Table view on', [TABLE_VIEW]],
	],
	'sand-interval': [
		['From ArrowRight ×2', [keys('slider', 'From', 'ArrowRight', 2)]],
		['To ArrowLeft ×2', [keys('slider', 'To', 'ArrowLeft', 2)]],
		['Show the mean and spread on', [toggle('Show the mean and spread')]],
		['preset Sand heap', [preset('Sand heap')]],
		['Table view on', [TABLE_VIEW]],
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
		if (depth < 0) throw new Error(`capture-distribution-islands: a stray </astro-island> at ${match.index}`);
		if (depth === 0) elements.push(html.slice(start, match.index + match[0].length));
	}
	if (depth !== 0) throw new Error('capture-distribution-islands: an astro-island is never closed');
	return elements;
}

function boardIslands(html, where, expected) {
	const islands = islandElements(html).filter((element) => BOARD_ISLAND.test(element.match(/<astro-island\b[^>]*>/)[0]));
	if (islands.length !== expected) throw new Error(`capture-distribution-islands: ${where} has ${islands.length} DistributionBoard islands, expected ${expected}`);
	return islands;
}

/** One island per entry, each after a comment line naming it. */
const fixtureText = (entries) => entries.map(({ name, html }) => `<!-- ${name} -->\n${html}\n`).join('');

function ssrFixture() {
	const entries = PAGES.flatMap(({ path, setups }) => {
		const built = join(DIST, path, 'index.html');
		if (!existsSync(built)) throw new Error(`capture-distribution-islands: ${built} is missing; run npm run build first`);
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
		if (version !== PLAYWRIGHT_VERSION) throw new Error(`capture-distribution-islands: ${packageJson} is playwright ${version}; run through npx -y -p playwright@${PLAYWRIGHT_VERSION}`);
		return createRequire(packageJson)(dirname(packageJson));
	}
	throw new Error(`capture-distribution-islands: playwright is not on PATH; run through npx -y -p playwright@${PLAYWRIGHT_VERSION}`);
}

/**
 * Loads the page and hydrates every island on it. Islands are display: contents, so client:visible watches their
 * parent; each is scrolled into view in page order. The family and density modes are lazy chunks: their server HTML
 * stays in place, unhydrated, until the chunk arrives, so the wait ends only once a control in every board carries
 * React's fiber.
 */
async function loadHydrated(page, baseUrl, path) {
	const response = await page.goto(new URL(path, baseUrl).href, { waitUntil: 'load' });
	if (!response || !response.ok()) throw new Error(`capture-distribution-islands: ${path} answered ${response?.status()}`);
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
	if (count !== 1) throw new Error(`capture-distribution-islands: ${where} finds ${count} ${action.role} controls named "${action.name}"${action.group ? ` in "${action.group}"` : ''}`);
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
	throw new Error(`capture-distribution-islands: ${where} pressed "${action.name}" ${MAX_PRESSES} times and it never refused`);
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
	if (!baseUrl) throw new Error('capture-distribution-islands: --url needs a value');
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
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await runCapture('capture-distribution-islands', main);
