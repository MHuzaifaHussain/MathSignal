// The seven published batch-1 FunctionCurve islands as markup: the server-rendered HTML from dist/, and the hydrated
// DOM at the opening and after each step of a fixed action list per island. Written once, at the commit before
// FunctionCurve grows its logit family, and compared again after every later change to the board kit (decision 0034).
// Never regenerate them: a change here is a change to a published page. One ruled difference: the live region is empty once
// a board has answered (decision 0037), which `withLiveRegionEmptied` writes into the hydrated fixture as it is read.
//
// Usage: npm run build, npm run preview -- --port 4322, then
//   npx -y -p playwright@1.65.1 -c "node scripts/fixtures/capture-function-curve-islands.mjs [--write] [--url http://localhost:4322]"
// With --write it writes both fixtures; without, it compares and exits 1 at the first difference.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { steadyHandleTags } from './handle-tags.mjs';
import { KEYBOARD_COMMIT_DELAY_MS } from '../../src/components/react/boardTiming.ts';

const PLAYWRIGHT_VERSION = '1.65.1';
const DEFAULT_URL = 'http://localhost:4322';
const SSR_FIXTURE = fileURLToPath(new URL('./function-curve-islands-ssr.html', import.meta.url));
const HYDRATED_FIXTURE = fileURLToPath(new URL('./function-curve-islands-hydrated.html', import.meta.url));
const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));
/** The attributes that name built chunks, whose hashes change with any source change anywhere. */
export const STRIPPED_ATTRIBUTES = ['component-url', 'renderer-url', 'before-hydration-url'];
/** The five FunctionCurve islands, by the component name Astro writes in each island's opts. */
const ISLAND_NAMES = ['FunctionCurve', 'FunctionCurveJar', 'FunctionCurveChain', 'FunctionCurveArea', 'FunctionCurveLayers'];
const BOARD_ISLAND = new RegExp(`opts="\\{&quot;name&quot;:&quot;(?:${ISLAND_NAMES.join('|')})&quot;`);
const BOARD_SELECTOR = ISLAND_NAMES.map((name) => `astro-island[opts*='"name":"${name}"']`).join(', ');
const VIEWPORT = { width: 1280, height: 1000 };
/** After every press, and between the keys of one action: reduced motion, so nothing animates. */
const ACTION_WAIT_MS = 300;
/**
 * After every step, before the capture: past the keyboard commit delay of sliders (KEYBOARD_COMMIT_DELAY_MS) and the
 * live region's refill gap (50 ms, announcer.ts), so no announcement is still on its way.
 */
const STEP_SETTLE_MS = 1000;
const HYDRATION_TIMEOUT_MS = 30000;

/** The four published pages, in the order their islands appear in the fixtures, with each island's setup in page order. */
const PAGES = [
	{ path: '/calculus/logarithms-and-exponentials/', setups: ['doubling-jar', 'exp-slope'] },
	{ path: '/calculus/chain-rule/', setups: ['chain-of-rulers'] },
	{ path: '/calculus/integrals-for-probability/', setups: ['strips-to-area', 'area-so-far'] },
	{ path: '/ml/activation-functions/', setups: ['stack-layers', 'activation-slopes'] },
];

// ---- The action lists (frozen with the fixture) ----
// Each step is a name and a list of actions. An action finds its control by role and accessible name, inside the
// island; a missing control throws, naming the island and the step. The names are the built pages' own (the guess
// sliders' names hold the visible label and then the spoken one).
const press = (name) => ({ kind: 'press', role: 'button', name });
const toggle = (name) => ({ kind: 'press', role: 'switch', name });
const choose = (group, name) => ({ kind: 'press', role: 'radio', name, group });
const preset = (group, name) => ({ kind: 'press', role: 'button', name, group });
const keys = (role, name, key, times, group) => ({ kind: 'keys', role, name, key, times, group });
const CHECK = press('Check');
const TABLE_VIEW = toggle('Table view');
const SHOW_AS = 'Show as';

const STEPS = {
	'doubling-jar': [
		['press Check on night 7 (a miss)', [CHECK]],
		['guess ArrowRight ×3 (night 10), then Check (passed)', [keys('slider', 'First night with at least 1,000 candies', 'ArrowRight', 3), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['Night ArrowRight ×2', [keys('slider', 'Night', 'ArrowRight', 2)]],
		['choose Backward under Show as', [choose(SHOW_AS, 'Backward')]],
		['choose Log scale under Show as', [choose(SHOW_AS, 'Log scale')]],
		['preset Tenfold', [preset('Growth presets', 'Tenfold: 10 to the x')]],
		// Base e has no Log scale, so the board leaves it for Jar with a notice.
		['preset Base e (leaves Log scale for Jar)', [preset('Growth presets', 'Base e: e to the x')]],
		['choose Backward under Show as', [choose(SHOW_AS, 'Backward')]],
		['preset Doubling', [preset('Growth presets', 'Doubling: 2 to the x')]],
		['choose Jar under Show as', [choose(SHOW_AS, 'Jar')]],
	],
	'exp-slope': [
		['press Check with the guess at 0 (a miss)', [CHECK]],
		['guess ArrowRight ×4 (slope 1), then Check (passed)', [keys('slider', 'Your slope at x = 0, Your slope at x equals 0', 'ArrowRight', 4), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['Point x ArrowRight ×2', [keys('slider', 'Point x', 'ArrowRight', 2)]],
		['Ruler length h ArrowLeft ×1', [keys('slider', 'Ruler length h', 'ArrowLeft', 1)]],
		['choose Tangent under Show as', [choose(SHOW_AS, 'Tangent')]],
		['choose Slope curve under Show as', [choose(SHOW_AS, 'Slope curve')]],
		['preset Base 2', [preset('Curve presets', 'Base 2: 2 to the x at 0')]],
		['preset Base 3', [preset('Curve presets', 'Base 3: 3 to the x at 0')]],
		['preset Log', [preset('Curve presets', 'Log: log x at 2')]],
		['choose Ruler under Show as', [choose(SHOW_AS, 'Ruler')]],
		['preset Base e', [preset('Curve presets', 'Base e: e to the x at 0')]],
	],
	'chain-of-rulers': [
		['press Check with the guess at 0 (a miss)', [CHECK]],
		['guess ArrowRight ×16 (slope 8), then Check (passed)', [keys('slider', 'Your slope for the whole chain at x = 1, Your slope for the whole chain at x equals 1', 'ArrowRight', 16), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['Point x ArrowRight ×1', [keys('slider', 'Point x', 'ArrowRight', 1)]],
		['choose Inner link under Show as', [choose(SHOW_AS, 'Inner link')]],
		['choose Outer link under Show as', [choose(SHOW_AS, 'Outer link')]],
		['choose Whole chain under Show as', [choose(SHOW_AS, 'Whole chain')]],
		['Tangent on', [toggle('Tangent')]],
		['preset Gears', [preset('Chain presets', 'Gears: 2 times 3 x at 0')]],
		['preset Loss chain', [preset('Chain presets', 'Loss chain: 2 w minus 3, squared, at 0')]],
		['preset Chain', [preset('Chain presets', 'Chain: x squared plus 1, all squared, at 1')]],
	],
	'strips-to-area': [
		['press Check with the guess at 0 (a miss)', [CHECK]],
		['guess ArrowRight ×5 (5/16), then Check (passed)', [keys('slider', 'Your area from 0 to 1', 'ArrowRight', 5), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['Strips ArrowRight ×1', [keys('slider', 'Strips', 'ArrowRight', 1)]],
		['choose Right edge under Strip height', [choose('Strip height', 'Right edge')]],
		['choose Middle under Strip height', [choose('Strip height', 'Middle')]],
		['choose Area under Show as', [choose(SHOW_AS, 'Area')]],
		['preset Whole hill', [preset('Area presets', 'Whole hill: 0 to 2')]],
		['preset Right half', [preset('Area presets', 'Right half: 1 to 2')]],
		['preset Bowl', [preset('Area presets', 'Bowl: x squared from 0 to 2')]],
		['choose Strips under Show as', [choose(SHOW_AS, 'Strips')]],
		['preset Hill', [preset('Area presets', 'Hill: 0 to 1')]],
	],
	'area-so-far': [
		['press Check with no choice (refused)', [CHECK]],
		["choose the hill's top, then Check", [choose('The area so far grows fastest', "At the hill's top, x equals 4 over 3"), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['To ArrowRight ×2', [keys('slider', 'To', 'ArrowRight', 2)]],
		['choose Area-so-far curve under Show as', [choose(SHOW_AS, 'Area-so-far curve')]],
		['choose Area under Show as', [choose(SHOW_AS, 'Area')]],
	],
	'stack-layers': [
		['press Check with no choice (refused)', [CHECK]],
		['choose the dot at 1, 1, then Check', [choose('Pivot: which dot does every line pass?', 'the dot at 1, 1'), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['Weight v ArrowLeft ×2', [keys('slider', 'Weight v', 'ArrowLeft', 2)]],
		['choose relu under Activation', [choose('Activation', 'relu')]],
		['Show the units on', [toggle('Show the units')]],
		['preset Plateau', [preset('Target presets', 'Plateau: dots at 0, 0; 1, 1; and 2, 1')]],
		['preset Ramp', [preset('Target presets', 'Ramp: dots at 0, 0; 1, 1; and 2, 3')]],
		['choose None under Activation', [choose('Activation', 'None')]],
		['preset Tent', [preset('Target presets', 'Tent: dots at 0, 0; 1, 1; and 2, 0')]],
	],
	'activation-slopes': [
		['press Check with the guess at 0 (a miss)', [CHECK]],
		['guess ArrowRight ×5 (slope 0.25), then Check (passed)', [keys('slider', 'Your slope for sigmoid at x = 0, Your slope for sigmoid at x equals 0', 'ArrowRight', 5), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['Point x ArrowRight ×1', [keys('slider', 'Point x', 'ArrowRight', 1)]],
		['choose Tangent under Show as', [choose(SHOW_AS, 'Tangent')]],
		['choose Slope curve under Show as', [choose(SHOW_AS, 'Slope curve')]],
		['preset Tanh', [preset('Curve presets', 'Tanh')]],
		['preset gelu', [preset('Curve presets', 'gelu')]],
		['preset relu', [preset('Curve presets', 'relu')]],
		['choose Ruler under Show as', [choose(SHOW_AS, 'Ruler')]],
		['preset Sigmoid', [preset('Curve presets', 'Sigmoid')]],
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
		if (depth < 0) throw new Error(`capture-function-curve-islands: a stray </astro-island> at ${match.index}`);
		if (depth === 0) elements.push(html.slice(start, match.index + match[0].length));
	}
	if (depth !== 0) throw new Error('capture-function-curve-islands: an astro-island is never closed');
	return elements;
}

function boardIslands(html, where, expected) {
	const islands = islandElements(html).filter((element) => BOARD_ISLAND.test(element.match(/<astro-island\b[^>]*>/)[0]));
	if (islands.length !== expected) throw new Error(`capture-function-curve-islands: ${where} has ${islands.length} FunctionCurve islands, expected ${expected}`);
	return islands;
}

/** One island per entry, each after a comment line naming it. */
const fixtureText = (entries) => entries.map(({ name, html }) => `<!-- ${name} -->\n${html}\n`).join('');

function ssrFixture() {
	const entries = PAGES.flatMap(({ path, setups }) => {
		const built = join(DIST, path, 'index.html');
		if (!existsSync(built)) throw new Error(`capture-function-curve-islands: ${built} is missing; run npm run build first`);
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
		if (version !== PLAYWRIGHT_VERSION) throw new Error(`capture-function-curve-islands: ${packageJson} is playwright ${version}; run through npx -y -p playwright@${PLAYWRIGHT_VERSION}`);
		return createRequire(packageJson)(dirname(packageJson));
	}
	throw new Error(`capture-function-curve-islands: playwright is not on PATH; run through npx -y -p playwright@${PLAYWRIGHT_VERSION}`);
}

/**
 * Mafs draws its SVG only once it has measured its container, a frame or more after hydration or after a step adds a
 * plane (the slope strip, the area-so-far panel), so the capture waits until every plane on the page holds one, then
 * for two more frames.
 */
async function waitForPlanes(page) {
	await page.waitForFunction(
		() => [...document.querySelectorAll('astro-island:not([ssr]) .ms-board .MafsView')].every((plane) => plane.querySelector('svg')),
		null,
		{ timeout: HYDRATION_TIMEOUT_MS },
	);
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

/**
 * Loads the page and hydrates every island on it. Islands are display: contents, so client:visible watches their
 * parent; each is scrolled into view in page order and its planes drawn before the next, because Mafs numbers its grid
 * patterns in the order the planes mount. The wait ends once a control in every board carries React's fiber.
 */
async function loadHydrated(page, baseUrl, path) {
	const response = await page.goto(new URL(path, baseUrl).href, { waitUntil: 'load' });
	if (!response || !response.ok()) throw new Error(`capture-function-curve-islands: ${path} answered ${response?.status()}`);
	await page.evaluate(() => document.fonts.ready);
	const islands = page.locator('astro-island');
	for (let index = 0; index < (await islands.count()); index += 1) {
		const island = islands.nth(index);
		await island.evaluate((element) => element.parentElement.scrollIntoView({ block: 'center' }));
		await page.waitForFunction((element) => !element.hasAttribute('ssr'), await island.elementHandle(), { timeout: HYDRATION_TIMEOUT_MS });
		await waitForPlanes(page);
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
	await waitForPlanes(page);
}

/** The one control an action names, inside its island (and its group, if the action has one). */
async function controlFor(island, action, where) {
	const scope = action.group ? island.getByRole('group', { name: action.group, exact: true }) : island;
	const control = scope.getByRole(action.role, { name: action.name, exact: true });
	const count = await control.count();
	if (count !== 1) throw new Error(`capture-function-curve-islands: ${where} finds ${count} ${action.role} controls named "${action.name}"${action.group ? ` in "${action.group}"` : ''}`);
	return control;
}

const isRefused = async (control) => (await control.getAttribute('aria-disabled')) === 'true';

/**
 * A slider announces its value KEYBOARD_COMMIT_DELAY_MS after a key unless another key or a Check comes first. So on a slow
 * machine the live region would hold the guess, which reads like a change to the board: say that the run was too slow
 * instead.
 */
function assertAheadOfCommit(sinceMs, where) {
	const elapsed = performance.now() - sinceMs;
	if (elapsed < KEYBOARD_COMMIT_DELAY_MS) return;
	throw new Error(`capture-function-curve-islands: too slow, rerun: ${where} took ${Math.round(elapsed)} ms from a key to the next key or click, past the slider's ${KEYBOARD_COMMIT_DELAY_MS} ms announcement delay`);
}

/**
 * A real click at the control. A refused control is aria-disabled but stays pressable (guided/refusal.tsx), and
 * Playwright counts aria-disabled as not enabled, so that press skips the enabled wait.
 */
async function click(page, control) {
	await control.click({ force: await isRefused(control) });
}

/** Presses the action's key, waiting only between keys. Returns the moment before the last press, when its delay can start. */
async function pressKeys(page, action, where, clickFollows) {
	let keyedAt = null;
	for (let time = 0; time < action.times; time += 1) {
		if (time > 0) await page.waitForTimeout(ACTION_WAIT_MS);
		const startedAt = performance.now();
		await page.keyboard.press(action.key);
		if (clickFollows && keyedAt !== null) assertAheadOfCommit(keyedAt, where);
		keyedAt = startedAt;
	}
	return keyedAt;
}

/** One step's actions in order. A click after keys has to land before the slider announces the keyed value. */
async function performStep(page, island, actions, where) {
	let keyedAt = null;
	for (const [index, action] of actions.entries()) {
		const control = await controlFor(island, action, where);
		if (action.kind === 'keys') {
			await control.focus();
			keyedAt = await pressKeys(page, action, where, index < actions.length - 1);
			continue;
		}
		await click(page, control);
		if (keyedAt !== null) assertAheadOfCommit(keyedAt, where);
		keyedAt = null;
		await page.waitForTimeout(ACTION_WAIT_MS);
	}
}

/** The island's markup, after the mouse leaves the board so no hover link is left on a row. */
async function islandMarkup(page, island) {
	await page.mouse.move(0, 0);
	await page.waitForTimeout(STEP_SETTLE_MS);
	await waitForPlanes(page);
	return stripChunkAttributes(await island.evaluate((element) => element.outerHTML));
}

async function captureIsland(page, baseUrl, path, index, setupId) {
	await loadHydrated(page, baseUrl, path);
	const island = page.locator(BOARD_SELECTOR).nth(index);
	const entries = [{ name: `${setupId}, hydrated, opening`, html: await islandMarkup(page, island) }];
	for (const [step, actions] of STEPS[setupId]) {
		const where = `${setupId} step "${step}"`;
		await performStep(page, island, actions, where);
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

/** The step of each board whose Check answers it, right after a miss or a refused press. */
const ANSWERING_STEPS = {
	'doubling-jar': 'guess ArrowRight ×3 (night 10), then Check (passed)',
	'exp-slope': 'guess ArrowRight ×4 (slope 1), then Check (passed)',
	'chain-of-rulers': 'guess ArrowRight ×16 (slope 8), then Check (passed)',
	'strips-to-area': 'guess ArrowRight ×5 (5/16), then Check (passed)',
	'area-so-far': "choose the hill's top, then Check",
	'stack-layers': 'choose the dot at 1, 1, then Check',
	'activation-slopes': 'guess ArrowRight ×5 (slope 0.25), then Check (passed)',
};
const LIVE_REGION = /(<p class="sr-only" aria-live="polite">)([^<]*)(<\/p>)/g;

/**
 * The hydrated fixture as the pages read since decision 0037. The fixture was written while a board that had answered kept
 * the last "Not yet: ..." or "Pick ... first." in its live region; now it empties the region. Only the answering step of
 * each board changes, and only that text, which must be the one the step before it left there.
 */
export function withLiveRegionEmptied(fixture) {
	const lines = fixture.split('\n');
	for (const [setupId, step] of Object.entries(ANSWERING_STEPS)) {
		const name = `<!-- ${setupId}, hydrated, ${step} -->`;
		const at = lines.indexOf(name);
		if (at < 0 || lines.indexOf(name, at + 1) >= 0) throw new Error(`capture-function-curve-islands: the fixture must hold "${name}" once`);
		const [before, regions] = [at - 1, at + 1].map((line) => [...lines[line].matchAll(LIVE_REGION)]);
		if (regions.length !== 1 || before.length !== 1 || regions[0][2] === '' || regions[0][2] !== before[0][2]) throw new Error(`capture-function-curve-islands: ${setupId} holds no text left over from the step before "${step}"`);
		lines[at + 1] = lines[at + 1].replace(LIVE_REGION, '$1$3');
	}
	return lines.join('\n');
}

const CONTEXT_CHARS = 120;

/** False at the first line that differs, after printing the text around the first differing character. */
function compare(path, captured, ruled = (fixture) => fixture) {
	const expected = steadyHandleTags(ruled(readFileSync(path, 'utf8').replace(/\r\n/g, '\n')));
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
	if (!baseUrl) throw new Error('capture-function-curve-islands: --url needs a value');
	const ssr = ssrFixture();
	const hydrated = await hydratedFixture(baseUrl);
	if (write) {
		writeFileSync(SSR_FIXTURE, ssr);
		writeFileSync(HYDRATED_FIXTURE, hydrated);
		console.log(`wrote ${SSR_FIXTURE} and ${HYDRATED_FIXTURE}`);
		return;
	}
	const same = [compare(SSR_FIXTURE, ssr), compare(HYDRATED_FIXTURE, hydrated, withLiveRegionEmptied)].every(Boolean);
	if (!same) process.exit(1);
	console.log('function curve islands match the fixtures');
}

// check-boards imports STRIPPED_ATTRIBUTES, so the capture runs only when this file is the script node was given.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
