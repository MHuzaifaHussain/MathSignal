// The seven VectorBoard2D islands as markup: the server-rendered HTML, and the hydrated DOM at the opening and after
// each step of a fixed action list per island. Six come from the published pages in dist/. The seventh, city-walk, goes
// live with the vector norms page, so it is taken from the draft lab page on the dev server. Written once, before
// decision 0029 changes the board's numbers and spoken words. Never regenerate a file: a change here is a change to a
// published page. Markup can't show CSS: a table's width and a wrapped line are for the browser pass.
//
// Usage: npm run build, npm run preview -- --port 4322, npm run dev -- --port 4323, then
//   npx -y -p playwright@1.65.1 -c "node scripts/fixtures/capture-vector-islands.mjs [--write] [--set published|0029]
//     [--expect classes] [--url http://localhost:4322] [--lab-url http://localhost:4323]"
// With --write it writes the set's two files; without, it compares and exits 1 at a difference. --expect classes allows
// the changes the parts of decision 0029 in force bring (vector-board-classes.mjs), counts them and fails on any other.
//
// The lab page grows with later boards, and city-walk's ids count them: its React id prefix counts every island on the
// page, so it is stored as "lab" (steadyLabIds). Mafs numbers planes and arrows in the order they mount, so a new board
// there still goes after city-walk.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { KEYBOARD_COMMIT_DELAY_MS } from '../../src/components/react/boardTiming.ts';
import { markupBefore0037, withoutUids } from './vector-board-0037.mjs';
import { NORMS_SETUP, addClasses, compareMarkup, expectedClasses, noClasses, partsInForce } from './vector-board-classes.mjs';

const SCRIPT = 'capture-vector-islands';
const PLAYWRIGHT_VERSION = '1.65.1';
const DEFAULT_URL = 'http://localhost:4322';
const DEFAULT_LAB_URL = 'http://localhost:4323';
const SETS = { published: 'vector-islands', '0029': 'vector-islands-0029' };
const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));
/**
 * The attributes that change from run to run: those that name built chunks, whose hashes change with any source change
 * anywhere, and the render times the dev server writes on city-walk's island.
 */
export const STRIPPED_ATTRIBUTES = ['component-url', 'renderer-url', 'before-hydration-url', 'server-render-time', 'client-render-time'];
/** What src/components/scrollBoxes/focusableScrollBoxes.ts sets on a box that overflows. No table does at this width. */
const SCROLL_BOX_ATTRIBUTE = 'data-ms-scroll-box';
const ISLAND_NAME = 'VectorBoard2D';
const BOARD_ISLAND = new RegExp(`opts="\\{&quot;name&quot;:&quot;${ISLAND_NAME}&quot;`);
const SETUP_PROP = /&quot;setup&quot;:\[0,&quot;([^&]+)&quot;\]/;
const BOARD_SELECTOR = `astro-island[opts*='"name":"${ISLAND_NAME}"']`;
const boardSelector = (setupId) => `${BOARD_SELECTOR}[props*='"setup":[0,"${setupId}"]']`;
const VIEWPORT = { width: 1280, height: 1000 };
/** After every press: reduced motion, so nothing animates. */
const ACTION_WAIT_MS = 300;
/** Between the presses of one repeated action: short, so a slow machine still presses again before the announcement. */
const REPEAT_WAIT_MS = 100;
/**
 * After every step, before the capture: past the commit delay of sliders and step buttons (KEYBOARD_COMMIT_DELAY_MS)
 * and the live region's refill gap (50 ms, announcer.ts), so no announcement is still on its way.
 */
const STEP_SETTLE_MS = 1000;
const HYDRATION_TIMEOUT_MS = 30000;
/** The dev server compiles a page's modules when it is first asked for them. */
const LAB_WARMUP_TIMEOUT_MS = 120000;

/** The three published pages, in the order their islands appear in the fixtures, with each island's setup in page order. */
const PAGES = [
	{ path: '/linear-algebra/vectors/', setups: ['trips-add', 'trips-scale'] },
	{ path: '/linear-algebra/dot-product/', setups: ['cart-push', 'align'] },
	{ path: '/linear-algebra/linear-combinations-and-span/', setups: ['span-reach', 'span-shape'] },
];
const LAB_PATH = '/lab/vector-board/';
const LAB_SETUPS = ['trips-add', 'trips-scale', 'cart-push', 'align', 'span-reach', 'span-shape', NORMS_SETUP];

// ---- The action lists (frozen with the fixture) ----
// Each step is a name and a list of actions. An action finds its control by role and accessible name, inside the
// island; a missing control throws, naming the island and the step.
const press = (name) => ({ kind: 'press', role: 'button', name });
const toggle = (name) => ({ kind: 'press', role: 'switch', name });
const choose = (group, name) => ({ kind: 'press', role: 'radio', name, group });
const preset = (name) => ({ kind: 'press', role: 'button', name, group: 'Presets' });
const keys = (role, name, key, times) => ({ kind: 'keys', role, name, key, times });
/** Presses a step button `times` times; a press at an edge is refused, and the board says why. */
const steps = (name, direction, times) => ({ kind: 'steps', role: 'button', name: `Move ${name} 1 ${direction}`, times });
const CHECK = press('Check');
const TABLE_VIEW = toggle('Table view');
const SHOW_AS = 'Show as';
const SHAPE_FOR = 'Shape for';
/** Its name is the symbol until the option has a spoken form (decision 0029). */
const L_INFINITY = /^(?:L∞|L infinity)$/;
const presetSteps = (...names) => names.map((name) => [`preset ${name}`, [preset(name)]]);

const STEPS = {
	'trips-add': [
		['press Check with the guess at the start (a miss)', [CHECK]],
		['step the guess to (4, 5), then Check (passed)', [steps('your guess', 'east', 4), steps('your guess', 'north', 5), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['Show b first too on', [toggle('Show b first too')]],
		['choose Arrows under Show as', [choose(SHOW_AS, 'Arrows')]],
		['step a west', [steps('a', 'west', 1)]],
		['step a east to the edge for a + b, and past it', [steps('a', 'east', 3)]],
		['arrow key on the handle of a', [keys('button', 'Tip of trip a. It also moves with the buttons under the plane. Use the arrow keys to move it.', 'ArrowDown', 1)]],
		...presetSteps('Two trips', 'There and back', 'Same direction', 'Square corner'),
		['choose Lists under Show as', [choose(SHOW_AS, 'Lists')]],
		['choose Trips under Show as', [choose(SHOW_AS, 'Trips')]],
		['Show b first too off', [toggle('Show b first too')]],
		['Table view off', [TABLE_VIEW]],
	],
	'trips-scale': [
		['press Check with c = 1 (a miss)', [CHECK]],
		['Scale c ArrowLeft ×4 (c = −1), then Check (passed)', [keys('slider', 'Scale c', 'ArrowLeft', 4), CHECK]],
		['Table view on', [TABLE_VIEW]],
		...presetSteps('Double', 'Half', 'Turn around', 'Zero'),
		['Scale c ArrowRight ×3 (c = 1.5)', [keys('slider', 'Scale c', 'ArrowRight', 3)]],
		['step a west to (0, 1), where 1.5 a has an exact length', [steps('a', 'west', 2)]],
		['step a north to its limit, and past it', [steps('a', 'north', 2)]],
		['choose Lists under Show as', [choose(SHOW_AS, 'Lists')]],
		['choose Arrows under Show as', [choose(SHOW_AS, 'Arrows')]],
		['Table view off', [TABLE_VIEW]],
	],
	'cart-push': [
		['press Check with the push at (5, 0) (a miss)', [CHECK]],
		['step the push to (5, 1), then Check (the wrong length)', [steps('your push', 'north', 1), CHECK]],
		['step the push to (3, 4), then Check (passed)', [steps('your push', 'north', 3), steps('your push', 'west', 2), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['step the push west to (2, 4)', [steps('your push', 'west', 1)]],
		...presetSteps('Sideways', 'Backward', 'Longer track arrow', 'Tilted track'),
		['step the push north to the edge, and past it', [steps('your push', 'north', 6)]],
		['Table view off', [TABLE_VIEW]],
	],
	align: [
		['press Check with no guess (refused)', [CHECK]],
		['choose Zero, then Check (a miss)', [choose('Your guess: a dot b is', 'Zero'), CHECK]],
		['Table view on', [TABLE_VIEW]],
		...presetSteps('Perpendicular', 'Opposite', 'Short b', 'Long b'),
		['step b east to its limit, and past it', [steps('b', 'east', 3)]],
		['step a west', [steps('a', 'west', 1)]],
		['Table view off', [TABLE_VIEW]],
	],
	'span-reach': [
		['press Check with c = 1 and d = 1 (a miss)', [CHECK]],
		['Scale d ArrowRight ×2 (d = 2), then Check (passed)', [keys('slider', 'Scale d', 'ArrowRight', 2), CHECK]],
		['Table view on', [TABLE_VIEW]],
		...presetSteps('East and north'),
		['Scale c ArrowLeft ×1 (c = 3.5)', [keys('slider', 'Scale c', 'ArrowLeft', 1)]],
		...presetSteps('Weights swapped', 'A step back', 'Same line'),
		['Scale c End (c = 5, past the edge)', [keys('slider', 'Scale c', 'End', 1)]],
		['Scale d End (d = 5, past the edge)', [keys('slider', 'Scale d', 'End', 1)]],
		['step b east to the edge, and past it', [steps('b', 'east', 2)]],
		['choose Lists under Show as', [choose(SHOW_AS, 'Lists')]],
		['choose Arrows under Show as', [choose(SHOW_AS, 'Arrows')]],
		['Table view off', [TABLE_VIEW]],
	],
	'span-shape': [
		['press Check with no guess (refused)', [CHECK]],
		['choose The whole plane, then Check (a miss)', [choose('Your guess: the span of a and b is', 'The whole plane'), CHECK]],
		['Table view on', [TABLE_VIEW]],
		...presetSteps('Different lines', 'Nearly lined up', 'One zero vector', 'Both zero'),
		['step a west to the edge, and past it', [steps('a', 'west', 6)]],
		['Table view off', [TABLE_VIEW]],
	],
	[NORMS_SETUP]: [
		['press Check with no shape (refused)', [CHECK]],
		['step the pin west', [steps('your pin', 'west', 1)]],
		['choose Circle, then Check (a miss)', [choose("Corners 4 blocks' walk from home make a", 'Circle'), CHECK]],
		['Table view on', [TABLE_VIEW]],
		['choose Bird under Shape for', [choose(SHAPE_FOR, 'Bird')]],
		['choose King under Shape for', [choose(SHAPE_FOR, 'King')]],
		['choose All three under Shape for', [choose(SHAPE_FOR, 'All three')]],
		['choose Walk under Shape for', [choose(SHAPE_FOR, 'Walk')]],
		['Length r Home (r = 1)', [keys('slider', 'Length r', 'Home', 1)]],
		['Length r ArrowRight ×2 (r = 3)', [keys('slider', 'Length r', 'ArrowRight', 2)]],
		['Length r End (r = 5)', [keys('slider', 'Length r', 'End', 1)]],
		...presetSteps("Friend's house", 'Straight street', 'Diagonal', 'Nested shapes'),
		['choose Numbers under Show as', [choose(SHOW_AS, 'Numbers')]],
		...presetSteps("Friend's house", 'Straight street', 'Diagonal', 'Nested shapes').map(([name, actions]) => [`${name}, in Numbers`, actions]),
		['choose L1 under Shape for', [choose(SHAPE_FOR, 'L1')]],
		['choose L2 under Shape for', [choose(SHAPE_FOR, 'L2')]],
		['choose L∞ under Shape for', [choose(SHAPE_FOR, L_INFINITY)]],
		['choose All three under Shape for, in Numbers', [choose(SHAPE_FOR, 'All three')]],
		['step the pin north to the edge, and past it', [steps('your pin', 'north', 3)]],
		['step the pin west to the edge, and past it', [steps('your pin', 'west', 9)]],
		['choose Blocks under Show as', [choose(SHOW_AS, 'Blocks')]],
		['Table view off', [TABLE_VIEW]],
	],
};

// ---- Markup ----

const OPENING_TAG = /<astro-island\b[^>]*>/g;
const strippedAttribute = new RegExp(`\\s(?:${STRIPPED_ATTRIBUTES.join('|')})="[^"]*"`, 'g');

/** Astro's mark at an island's end. Its script removes it, but only when it starts before the page is parsed. */
const END_MARK = '<!--astro:end-->';

/** Drops what changes from run to run: the attributes above from every island's opening tag, and the end mark. */
function stripVarying(html) {
	return html.replace(OPENING_TAG, (tag) => tag.replace(strippedAttribute, '')).replaceAll(END_MARK, '');
}

/**
 * city-walk's markup with ids that don't depend on how many islands the lab page has: React's id prefix, which counts
 * them all, becomes "lab" (in ids made on the server, _r13R_…, and in the browser, _r13r_…), and Astro's uid, a hash of the markup with those ids in it, goes.
 */
function steadyLabIds(html) {
	const prefix = html.match(/^<astro-island\b[^>]*\sprefix="(r\d+)"/)?.[1];
	if (!prefix) throw new Error(`${SCRIPT}: city-walk's island has no React id prefix`);
	return html.replace(OPENING_TAG, (tag) => tag.replace(/\suid="[^"]*"/, '').replace(`prefix="${prefix}"`, 'prefix="lab"')).replace(new RegExp(`_${prefix}(?=[Rr]_)`, 'g'), '_lab');
}

/** Every top-level astro-island element in the HTML, in page order, matched by depth so nesting cannot cut one short. */
function islandElements(html) {
	const elements = [];
	let depth = 0;
	let start = -1;
	for (const match of html.matchAll(/<astro-island\b|<\/astro-island>/g)) {
		if (match[0] !== '</astro-island>') {
			if (depth === 0) start = match.index;
			depth += 1;
			continue;
		}
		depth -= 1;
		if (depth < 0) throw new Error(`${SCRIPT}: a stray </astro-island> at ${match.index}`);
		if (depth === 0) elements.push(html.slice(start, match.index + match[0].length));
	}
	if (depth !== 0) throw new Error(`${SCRIPT}: an astro-island is never closed`);
	return elements;
}

const boardElements = (html) => islandElements(html).filter((element) => BOARD_ISLAND.test(element.match(/<astro-island\b[^>]*>/)[0]));

/** The page's VectorBoard2D islands by setup, after checking that they are `setups`, in that order. */
function boardIslands(html, where, setups) {
	const islands = boardElements(html);
	const found = islands.map((element) => element.match(SETUP_PROP)?.[1]);
	if (found.join() !== setups.join()) throw new Error(`${SCRIPT}: ${where} has the boards ${found.join(', ') || 'none'}, expected ${setups.join(', ')}`);
	return new Map(setups.map((setupId, index) => [setupId, islands[index]]));
}

function checkedEntry(setupId, step, html) {
	const name = `${setupId}, ${step}`;
	if (html.includes(SCROLL_BOX_ATTRIBUTE)) throw new Error(`${SCRIPT}: ${name}: a table overflows its box at ${VIEWPORT.width}px, so the box has a tab stop`);
	const kept = stripVarying(html);
	return { setupId, name, html: setupId === NORMS_SETUP ? steadyLabIds(kept) : kept };
}

/** One island per entry, each after a comment line naming it. */
const fixtureText = (entries) => entries.map(({ name, html }) => `<!-- ${name} -->\n${html}\n`).join('');

async function serverEntries(labUrl) {
	const entries = PAGES.flatMap(({ path, setups }) => {
		const built = join(DIST, path, 'index.html');
		if (!existsSync(built)) throw new Error(`${SCRIPT}: ${built} is missing; run npm run build first`);
		return [...boardIslands(readFileSync(built, 'utf8'), built, setups)];
	});
	const url = new URL(LAB_PATH, labUrl).href;
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${SCRIPT}: ${url} answered ${response.status}`);
	const lab = labIslands(await response.text(), url);
	entries.push([NORMS_SETUP, lab.get(NORMS_SETUP)]);
	return entries.map(([setupId, html]) => checkedEntry(setupId, 'server-rendered', html));
}

/** The lab page's boards up to city-walk, whose ids depend on them; more boards may follow. */
function labIslands(html, where) {
	return boardIslands(boardElements(html).slice(0, LAB_SETUPS.length).join(''), where, LAB_SETUPS);
}

// ---- The browser ----

/** Playwright from the npx bin directory on PATH (`npx -y -p playwright@…` puts it there); nothing is installed. */
function loadPlaywright() {
	for (const entry of (process.env.PATH ?? '').split(delimiter)) {
		const packageJson = join(entry, '..', 'playwright', 'package.json');
		if (!existsSync(packageJson)) continue;
		const { version } = JSON.parse(readFileSync(packageJson, 'utf8'));
		if (version !== PLAYWRIGHT_VERSION) throw new Error(`${SCRIPT}: ${packageJson} is playwright ${version}; run through npx -y -p playwright@${PLAYWRIGHT_VERSION}`);
		return createRequire(packageJson)(dirname(packageJson));
	}
	throw new Error(`${SCRIPT}: playwright is not on PATH; run through npx -y -p playwright@${PLAYWRIGHT_VERSION}`);
}

/**
 * Mafs draws its SVG only once it has measured its container, a frame or more after hydration, so the capture waits
 * until every plane on the page holds one, then for two more frames.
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
	if (!response || !response.ok()) throw new Error(`${SCRIPT}: ${path} answered ${response?.status()}`);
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
	if (count !== 1) throw new Error(`${SCRIPT}: ${where} finds ${count} ${action.role} controls named "${action.name}"${action.group ? ` in "${action.group}"` : ''}`);
	return control;
}

const isRefused = async (control) => (await control.getAttribute('aria-disabled')) === 'true';

/**
 * A slider and a run of step presses are announced KEYBOARD_COMMIT_DELAY_MS after the last one, unless another press or
 * a Check comes first, and a passed Check says nothing that would replace what was already announced. So on a slow
 * machine the live region would hold the guess, which reads like a change to the board: say that the run was too slow.
 */
function assertAheadOfCommit(sinceMs, where) {
	const elapsed = performance.now() - sinceMs;
	if (elapsed < KEYBOARD_COMMIT_DELAY_MS) return;
	throw new Error(`${SCRIPT}: too slow, rerun: ${where} took ${Math.round(elapsed)} ms from a press to the next, past the board's ${KEYBOARD_COMMIT_DELAY_MS} ms announcement delay`);
}

/**
 * A real click at the control. A refused control is aria-disabled but stays pressable (guided/refusal.tsx), and
 * Playwright counts aria-disabled as not enabled, so that press skips the enabled wait.
 */
async function click(control) {
	await control.click({ force: await isRefused(control) });
}

/** Presses a key or a step button, waiting only between presses. Returns the moment before the last one. */
async function pressRepeatedly(page, action, pressOnce, where, moreFollows) {
	let pressedAt = null;
	for (let time = 0; time < action.times; time += 1) {
		if (time > 0) await page.waitForTimeout(REPEAT_WAIT_MS);
		const startedAt = performance.now();
		await pressOnce();
		if (moreFollows && pressedAt !== null) assertAheadOfCommit(pressedAt, where);
		pressedAt = startedAt;
	}
	return pressedAt;
}

/** One step's actions in order. A press after keys or step presses has to land before those are announced. */
async function performStep(page, island, actions, where) {
	let pressedAt = null;
	for (const [index, action] of actions.entries()) {
		const control = await controlFor(island, action, where);
		const moreFollows = index < actions.length - 1;
		if (action.kind === 'press') {
			await click(control);
			if (pressedAt !== null) assertAheadOfCommit(pressedAt, where);
			pressedAt = null;
			await page.waitForTimeout(ACTION_WAIT_MS);
			continue;
		}
		if (action.kind === 'keys') await control.focus();
		pressedAt = await pressRepeatedly(page, action, action.kind === 'keys' ? () => page.keyboard.press(action.key) : () => click(control), where, moreFollows);
	}
}

/** The island's markup, after the mouse leaves the board so no hover link is left on a row. */
async function islandMarkup(page, island) {
	await page.mouse.move(0, 0);
	await page.waitForTimeout(STEP_SETTLE_MS);
	await waitForPlanes(page);
	return island.evaluate((element) => element.outerHTML);
}

/** Loads the island's page afresh, so it starts from its opening, then captures it there and after every step. */
async function captureIsland(page, baseUrl, path, setupId) {
	await loadHydrated(page, baseUrl, path);
	const island = page.locator(boardSelector(setupId));
	const boards = await island.count();
	if (boards !== 1) throw new Error(`${SCRIPT}: ${path} has ${boards} ${setupId} boards, expected 1`);
	const entries = [checkedEntry(setupId, 'hydrated, opening', await islandMarkup(page, island))];
	for (const [step, actions] of STEPS[setupId]) {
		await performStep(page, island, actions, `${setupId} step "${step}"`);
		entries.push(checkedEntry(setupId, `hydrated, ${step}`, await islandMarkup(page, island)));
	}
	return entries;
}

/** Visits the lab page once first: the dev server may reload a page while it still compiles what the page needs. */
async function warmUpLab(page, labUrl) {
	await page.goto(new URL(LAB_PATH, labUrl).href, { waitUntil: 'networkidle', timeout: LAB_WARMUP_TIMEOUT_MS });
	await loadHydrated(page, labUrl, LAB_PATH);
}

async function hydratedEntries(baseUrl, labUrl) {
	const { chromium } = loadPlaywright();
	const browser = await chromium.launch({ channel: 'msedge' });
	try {
		const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'light', reducedMotion: 'reduce' });
		const page = await context.newPage();
		const entries = [];
		for (const { path, setups } of PAGES) for (const setupId of setups) entries.push(...(await captureIsland(page, baseUrl, path, setupId)));
		await warmUpLab(page, labUrl);
		entries.push(...(await captureIsland(page, labUrl, LAB_PATH, NORMS_SETUP)));
		return entries;
	} finally {
		await browser.close();
	}
}

// ---- The compare ----

const readFixture = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const CONTEXT_CHARS = 120;

/** False at the first line that differs, after printing the text around the first differing character. */
function compareExactly(path, entries) {
	const fixture = readFixture(path);
	const expected = withoutUids(fixture);
	const wanted = new Map(fixtureEntries(fixture).map(({ name, html }) => [name, html]));
	const actual = withoutUids(fixtureText(entries.map((entry) => ({ ...entry, html: markupBefore0037(wanted.get(entry.name) ?? '', entry.html) }))));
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
	const name = want.slice(0, at).findLast((text) => text.startsWith('<!-- '));
	console.error(`${path} differs at line ${at + 1}, character ${char + 1}, in ${name ?? 'its first line'}:`);
	console.error(`  fixture: ${one.slice(from, from + CONTEXT_CHARS)}`);
	console.error(`  page:    ${two.slice(from, from + CONTEXT_CHARS)}`);
	return false;
}

/** The entries of a fixture's text, by name. */
export function fixtureEntries(text) {
	const parts = text.split(/^<!-- (.+) -->\n/m).slice(1);
	return Array.from({ length: parts.length / 2 }, (_, index) => {
		const name = parts[2 * index];
		return { setupId: name.slice(0, name.indexOf(',')), name, html: parts[2 * index + 1].replace(/\n$/, '') };
	});
}

/**
 * Compares entries with the fixture's, allowing what the parts of decision 0029 bring, and adds the changes to `found`,
 * the counts by setup. Throws, naming the entry, at any other difference.
 */
export function compareByClass(expected, actual, parts, found) {
	const names = (entries) => entries.map(({ name }) => name).join('\n');
	if (names(expected) !== names(actual)) throw new Error(`${SCRIPT}: the captured steps aren't the fixture's`);
	expected.forEach(({ setupId, name, html }, index) => {
		const counts = compareMarkup({ old: html, found: actual[index].html, setupId, parts, where: name });
		found[setupId] = addClasses(found[setupId] ?? noClasses(), counts);
	});
}

/** On these setups the steps only pass an edge whose note holds no symbol ("the board ends at 5."), so no class (g) shows. */
const NO_SYMBOL_IN_NOTES = ['cart-push', 'span-reach'];

/** Prints the counts and says whether each setup shows every class its parts bring, and no other. */
function reportClasses(found, parts) {
	let right = true;
	for (const [setupId, counts] of Object.entries(found)) {
		const { some, none } = expectedClasses(setupId, parts);
		const wrong = [...some.filter((name) => counts[name] === 0 && !(name === 'g' && NO_SYMBOL_IN_NOTES.includes(setupId))), ...none.filter((name) => counts[name] > 0)];
		console.log(`${setupId}: ${Object.entries(counts).map(([name, count]) => `${name} ${count}`).join(', ')}`);
		if (wrong.length === 0) continue;
		right = false;
		console.error(`${setupId}: the wrong count in class ${wrong.join(', ')}, with parts (${parts.join(', ')}) in force`);
	}
	return right;
}

function optionsOf(args) {
	const valueOf = (flag, fallback) => {
		const at = args.indexOf(flag);
		if (at < 0) return fallback;
		if (!args[at + 1] || args[at + 1].startsWith('--')) throw new Error(`${SCRIPT}: ${flag} needs a value`);
		return args[at + 1];
	};
	const options = { write: args.includes('--write'), set: valueOf('--set', 'published'), expect: valueOf('--expect', null), url: valueOf('--url', DEFAULT_URL), labUrl: valueOf('--lab-url', DEFAULT_LAB_URL) };
	if (!Object.hasOwn(SETS, options.set)) throw new Error(`${SCRIPT}: unknown set "${options.set}"; use ${Object.keys(SETS).join(' or ')}`);
	if (options.expect !== null && options.expect !== 'classes') throw new Error(`${SCRIPT}: --expect takes only "classes"`);
	return options;
}

async function main() {
	const { write, set, expect, url, labUrl } = optionsOf(process.argv.slice(2));
	const [serverPath, hydratedPath] = ['ssr', 'hydrated'].map((kind) => fileURLToPath(new URL(`./${SETS[set]}-${kind}.html`, import.meta.url)));
	const server = await serverEntries(labUrl);
	const hydrated = await hydratedEntries(url, labUrl);
	if (write) {
		writeFileSync(serverPath, fixtureText(server));
		writeFileSync(hydratedPath, fixtureText(hydrated));
		console.log(`wrote ${serverPath} and ${hydratedPath}`);
		return;
	}
	if (expect === 'classes') {
		const parts = partsInForce();
		const found = {};
		compareByClass(fixtureEntries(readFixture(serverPath)), server, parts, found);
		compareByClass(fixtureEntries(readFixture(hydratedPath)), hydrated, parts, found);
		if (!reportClasses(found, parts)) process.exit(1);
	} else if (![compareExactly(serverPath, server), compareExactly(hydratedPath, hydrated)].every(Boolean)) process.exit(1);
	console.log(`vector islands match the fixtures${expect === 'classes' ? ' by class' : ''}`);
}

// check-boards imports STRIPPED_ATTRIBUTES, so the capture runs only when this file is the script node was given.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
