// The links between VectorBoard2D's rows and its arrows, and its handles moved by keyboard, as hydrated markup: what
// capture-vector-islands.mjs can't hold, because it takes the mouse off the board before every capture. For each of the
// seven setups: each table row hovered, each row of step buttons hovered and then reached with Tab, the link gone again,
// and one arrow key on every handle. Never regenerate a file: a change here is a change to a published page.
//
// Usage: npm run build, npm run preview -- --port 4322, npm run dev -- --port 4323, then
//   npx -y -p playwright@1.65.1 -c "node scripts/fixtures/capture-vector-links.mjs [--write] [--set published|0029]
//     [--expect classes] [--url http://localhost:4322] [--lab-url http://localhost:4323]"
// With --write it captures twice, and writes the set's file only if both runs agree and no such file exists; without, it
// compares and exits 1 at a difference. --expect classes allows the changes the parts of decision 0029 in force bring.
//
// It waits for what a step brings (a linked row, a filled live region), never for a guessed time. The browser helpers
// repeat some of capture-vector-islands.mjs, which is frozen and exports only the attributes and the comparator.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { asDifference, runCapture } from '../lib/capture-result.mjs';
import { STRIPPED_ATTRIBUTES, compareByClass, fixtureEntries } from './capture-vector-islands.mjs';
import { NORMS_SETUP, partsInForce } from './vector-board-classes.mjs';
import { withoutUids } from './vector-board-0037.mjs';

const SCRIPT = 'capture-vector-links';
const PLAYWRIGHT_VERSION = '1.65.1';
const DEFAULT_URL = 'http://localhost:4322';
const DEFAULT_LAB_URL = 'http://localhost:4323';
const SETS = { published: 'vector-links', '0029': 'vector-links-0029' };
const BOARD_SELECTOR = `astro-island[opts*='"name":"VectorBoard2D"']`;
const VIEWPORT = { width: 1280, height: 1000 };
const HYDRATION_TIMEOUT_MS = 30000;
/** The dev server compiles a page's modules when it is first asked for them. */
const LAB_WARMUP_TIMEOUT_MS = 120000;
/** How long a step may take to bring what it should. Only a failing run waits this long. */
const STATE_TIMEOUT_MS = 10000;

const TABLE_ROWS = '.ms-vec-table tbody tr';
const STEP_ROWS = '.ms-vec-steppers-row';
/** How the dotted component legs are drawn (planeLines.tsx). Rails, routes and circles share it, so legs are counted against the unlinked board. */
const DOTTED_STROKE = 'var(--ms-plot-dotted-dash)';

// ---- What each setup is put through (frozen with the fixture) ----
// `answer` opens the board; `tableRows` and `stepRows` are its rows after that, by visible name, all of them; `handles`
// are the plane's handles, each with an arrow key that has room to move it.

const LAB_PATH = '/lab/vector-board/';
const CHECK = { role: 'button', name: 'Check' };
/** Two misses bring "Show the answer". */
const SHOW_ANSWER = [CHECK, CHECK, { role: 'button', name: 'Show the answer' }];
const oneGuess = (name) => [{ role: 'radio', name }, CHECK];
const TIP_OF_A = 'Tip of vector a';
const TIP_OF_B = 'Tip of vector b';

const PLANS = [
	{
		setupId: 'trips-add',
		path: '/linear-algebra/vectors/',
		// The guess has a row and a handle only before Check. Its row links with no legs: it has no arrow.
		beforeAnswer: { stepRow: 'Your guess', handle: ['Your guess for where the two trips end', 'ArrowUp'] },
		answer: SHOW_ANSWER,
		tableRows: ['Trip a', 'Trip b', 'Both trips'],
		stepRows: ['Trip a', 'Trip b'],
		// b has no handle of its own here: the end of both trips moves it.
		handles: [['Tip of trip a', 'ArrowDown'], ['End of trip b, where both trips end', 'ArrowLeft']],
	},
	{
		setupId: 'trips-scale',
		path: '/linear-algebra/vectors/',
		answer: SHOW_ANSWER,
		tableRows: ['a', 'c a'],
		stepRows: ['a'],
		handles: [[TIP_OF_A, 'ArrowLeft']],
	},
	{
		setupId: 'cart-push',
		path: '/linear-algebra/dot-product/',
		answer: SHOW_ANSWER,
		tableRows: ['a', 'û'],
		stepRows: ['a'],
		handles: [['Tip of your push', 'ArrowUp']],
	},
	{
		setupId: 'align',
		path: '/linear-algebra/dot-product/',
		answer: oneGuess('Zero'),
		tableRows: ['a', 'b'],
		stepRows: ['a', 'b'],
		handles: [[TIP_OF_A, 'ArrowUp'], [TIP_OF_B, 'ArrowRight']],
	},
	{
		setupId: 'span-reach',
		path: '/linear-algebra/linear-combinations-and-span/',
		answer: SHOW_ANSWER,
		tableRows: ['a', 'b', 'c a', 'd b', 'c a + d b'],
		stepRows: ['a', 'b'],
		handles: [[TIP_OF_A, 'ArrowUp'], [TIP_OF_B, 'ArrowRight']],
	},
	{
		setupId: 'span-shape',
		path: '/linear-algebra/linear-combinations-and-span/',
		answer: oneGuess('The whole plane'),
		tableRows: ['a', 'b'],
		stepRows: ['a', 'b'],
		handles: [[TIP_OF_A, 'ArrowUp'], [TIP_OF_B, 'ArrowUp']],
	},
	{
		setupId: NORMS_SETUP,
		path: LAB_PATH,
		answer: oneGuess('Circle'),
		// city-walk folds the table of three measures, whose rows name no arrow, so none of them links (assertHolds).
		tableRows: ['Walk (L1)', 'Bird (L2)', 'King (L∞)'],
		tableLinks: false,
		stepRows: ['Your pin'],
		handles: [['Your pin', 'ArrowLeft']],
	},
];

const handleLabel = (name) => `${name}. It also moves with the buttons under the plane. Use the arrow keys to move it.`;

/**
 * A setup's steps in order. `does` runs in the browser; the rest is what the step's markup must hold: `linked`, the row
 * that is linked (null: none), with `legs` or without, and `moved`, the handle that isn't where the step before left it.
 */
function stepsOf({ beforeAnswer, answer, tableRows, tableLinks = true, stepRows, handles }) {
	const step = (name, does, holds = {}) => ({ name: `hydrated, ${name}`, does, linked: null, legs: false, moved: null, ...holds });
	const moveSteps = (moves) => moves.map(([handle, key]) => step(`${key} on the handle ${handle}`, (board) => pressHandle(board, handle, key), { moved: handle }));
	const stepRowSteps = (rows, legs, firstHandle) => [
		...rows.map((row) => step(`hover the step buttons of ${row}`, (board) => hoverRow(board, STEP_ROWS, row, true), { linked: row, legs })),
		step(`leave the step buttons of ${rows.at(-1)}`, leaveWithMouse),
		// Tab goes on from the last handle, the stop before the step buttons, so the mouse never comes near.
		...rows.map((row, index) => step(`Tab to the step buttons of ${row}`, (board) => tabToRow(board, row, index === 0 ? firstHandle : null), { linked: row, legs })),
	];
	const before = beforeAnswer
		? [...stepRowSteps([beforeAnswer.stepRow], false, beforeAnswer.handle[0]), step(`Shift+Tab out of the step buttons of ${beforeAnswer.stepRow}`, (board) => tabOut(board, 'Shift+Tab')), ...moveSteps([beforeAnswer.handle])]
		: [];
	return [
		step('opening', async () => {}),
		...before,
		step('answered, Table view on', (board) => openBoard(board, answer, tableRows, stepRows)),
		...tableRows.map((row) => step(`hover the table row ${row}`, (board) => hoverRow(board, TABLE_ROWS, row, tableLinks), tableLinks ? { linked: row, legs: true } : {})),
		step(`leave the table row ${tableRows.at(-1)}`, leaveWithMouse),
		...stepRowSteps(stepRows, true, handles.at(-1)[0]),
		step(`Tab out of the step buttons of ${stepRows.at(-1)}`, (board) => tabOut(board, 'Tab')),
		...moveSteps(handles),
	];
}

// ---- What the entries must hold ----

/** Rows whose class says they are linked, by visible name: table rows, then rows of step buttons. */
function linkedRows(html) {
	const named = (pattern) => [...html.matchAll(pattern)].map((match) => match[1]);
	return [
		...named(/<tr class="is-linked"><th scope="row">(?:<span aria-hidden="true">)?([^<]*)/g),
		...named(/<div role="group" aria-label="([^"]*)" class="ms-vec-steppers-row is-linked">/g),
	];
}

const countOf = (html, text) => html.split(text).length - 1;

/** Where a handle is drawn, in the plane's own units. */
function handlePosition(html, name) {
	const label = html.indexOf(`aria-label="${handleLabel(name)}"`);
	const position = label < 0 ? null : html.slice(label).match(/<circle\b[^>]*\scx="([^"]+)" cy="([^"]+)"/);
	if (!position) throw new Error(`no handle "${name}"`);
	return `${position[1]}, ${position[2]}`;
}

/**
 * Throws, naming the setup and step, unless the entries hold what their steps are for: the linked row in every place it
 * is shown, its legs, no link anywhere else, and each handle moved. Run on a fixture and on every capture, so neither
 * can come to hold nothing.
 */
function assertHolds(entries, source) {
	const byName = new Map(entries.map(({ name, html }) => [name, html]));
	for (const plan of PLANS) {
		// The table is in the markup even while folded, so a row with step buttons shows its link in both places.
		const tableLinks = plan.tableLinks !== false;
		const stepRows = [...plan.stepRows, plan.beforeAnswer?.stepRow];
		const shownIn = (row) => (stepRows.includes(row) && tableLinks ? 2 : 1);
		let unlinked = null;
		let previous = null;
		for (const { name, linked, legs, moved } of stepsOf(plan)) {
			const entry = `${plan.setupId}, ${name}`;
			const fail = (what) => new Error(`${SCRIPT}: ${source}: ${entry}: ${what}`);
			const html = byName.get(entry);
			if (html === undefined) throw fail('missing');
			const wanted = linked === null ? [] : Array(shownIn(linked)).fill(linked);
			const found = linkedRows(html);
			if (found.join('|') !== wanted.join('|') || countOf(html, 'is-linked') !== wanted.length) throw fail(`linked rows ${found.join(', ') || 'none'}, expected ${wanted.join(', ') || 'none'}`);
			if (linked === null) unlinked = html;
			const legCount = countOf(html, DOTTED_STROKE) - countOf(unlinked, DOTTED_STROKE);
			if (legCount > 0 !== legs || legCount < 0) throw fail(`${legCount} component legs, expected ${legs ? 'some' : 'none'}`);
			if (moved !== null && handlePosition(html, moved) === handlePosition(previous, moved)) throw fail(`the handle "${moved}" didn't move`);
			previous = html;
		}
	}
}

// ---- Markup ----

const OPENING_TAG = /<astro-island\b[^>]*>/g;
const strippedAttribute = new RegExp(`\\s(?:${STRIPPED_ATTRIBUTES.join('|')})="[^"]*"`, 'g');
/** Astro's mark at an island's end, which its script removes or leaves depending on load timing. */
const END_MARK = '<!--astro:end-->';

/** An entry without what changes from run to run, and on the lab page without the ids that count the page's islands. */
function steadyEntry(setupId, step, html) {
	const kept = html.replace(OPENING_TAG, (tag) => tag.replace(strippedAttribute, '')).replaceAll(END_MARK, '');
	return { setupId, name: `${setupId}, ${step}`, html: setupId === NORMS_SETUP ? steadyLabIds(kept) : kept };
}

/** React's id prefix counts every island on the lab page, so it becomes "lab"; Astro's uid is a hash of markup with it. */
function steadyLabIds(html) {
	const prefix = html.match(/^<astro-island\b[^>]*\sprefix="(r\d+)"/)?.[1];
	if (!prefix) throw new Error(`${SCRIPT}: ${NORMS_SETUP}'s island has no React id prefix`);
	return html.replace(OPENING_TAG, (tag) => tag.replace(/\suid="[^"]*"/, '').replace(`prefix="${prefix}"`, 'prefix="lab"')).replace(new RegExp(`_${prefix}(?=[Rr]_)`, 'g'), '_lab');
}

/** One island per entry, each after a comment line naming it, as fixtureEntries reads them. */
const fixtureText = (entries) => entries.map(({ name, html }) => `<!-- ${name} -->\n${html}\n`).join('');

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

/** Mafs draws its SVG only once it has measured its container: every hydrated plane holds one, and two frames have passed. */
async function waitForPlanes(page) {
	await page.waitForFunction(
		() => [...document.querySelectorAll('astro-island:not([ssr]) .ms-board .MafsView')].every((plane) => plane.querySelector('svg')),
		null,
		{ timeout: HYDRATION_TIMEOUT_MS },
	);
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

/** Loads the page and hydrates its islands one by one in page order, because Mafs numbers its markers and grids in the order the planes mount. */
async function loadHydrated(page, baseUrl, path) {
	const response = await page.goto(new URL(path, baseUrl).href, { waitUntil: 'load', timeout: LAB_WARMUP_TIMEOUT_MS });
	if (!response || !response.ok()) throw new Error(`${SCRIPT}: ${path} answered ${response?.status()}`);
	await page.evaluate(() => document.fonts.ready);
	const islands = page.locator('astro-island');
	for (let index = 0; index < (await islands.count()); index += 1) {
		const island = islands.nth(index);
		await island.evaluate((element) => element.parentElement.scrollIntoView({ block: 'center' }));
		await page.waitForFunction((element) => !element.hasAttribute('ssr'), await island.elementHandle(), { timeout: HYDRATION_TIMEOUT_MS });
		await waitForPlanes(page);
	}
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

// A board under test is { page, island }: its page, and the locator of its island.

/** Waits until `holds([island element, argument])` is true in the page; `what` says what never came. */
async function waitForState({ page, island }, holds, argument, what) {
	try {
		await page.waitForFunction(holds, [await island.elementHandle(), argument], { timeout: STATE_TIMEOUT_MS });
	} catch (error) {
		if (error.name !== 'TimeoutError') throw error;
		throw new Error(`${what} (waited ${STATE_TIMEOUT_MS} ms)`, { cause: error });
	}
}

/** The one element a step names. */
async function only(locator, what) {
	const count = await locator.count();
	if (count !== 1) throw new Error(`finds ${count} of ${what}, expected 1`);
	return locator;
}

/** The visible names of the board's rows, in order; a name with a spoken half has its visible half first. */
const rowNames = ({ island }, rows) =>
	island.locator(rows).evaluateAll((elements) =>
		elements.map((row) => {
			const cell = row.querySelector('th, .ms-vec-steppers-name');
			return (cell.querySelector('[aria-hidden="true"]') ?? cell).textContent;
		}),
	);

async function rowNamed(board, rows, name) {
	const names = await rowNames(board, rows);
	const index = names.indexOf(name);
	if (index < 0 || names.lastIndexOf(name) !== index) throw new Error(`the rows "${rows}" are ${names.join(', ') || 'none'}, expected one "${name}"`);
	return board.island.locator(rows).nth(index);
}

async function assertRows(board, rows, expected) {
	const names = await rowNames(board, rows);
	if (names.join('|') !== expected.join('|')) throw new Error(`the rows "${rows}" are ${names.join(', ') || 'none'}, expected ${expected.join(', ')}`);
}

const hasLinkedRow = ([island, [rows, index]]) => island.querySelectorAll(rows)[index]?.classList.contains('is-linked') ?? false;
const hasNoLinkedRow = ([island]) => island.querySelector('.is-linked') === null;

async function waitForLink(board, rows, name) {
	const index = (await rowNames(board, rows)).indexOf(name);
	await waitForState(board, hasLinkedRow, [rows, index], `the row "${name}" never linked to its arrow`);
}
const waitForNoLink = (board) => waitForState(board, hasNoLinkedRow, null, 'a row stayed linked');

async function hoverRow(board, rows, name, links) {
	await (await rowNamed(board, rows, name)).hover();
	if (links) await waitForLink(board, rows, name);
}

async function leaveWithMouse(board) {
	await board.page.mouse.move(0, 0);
	await waitForNoLink(board);
}

const handleNamed = ({ island }, name) => only(island.getByRole('button', { name: handleLabel(name), exact: true }), `the handle "${name}"`);

/** The visible name of the row of step buttons that holds keyboard focus, or null. */
const focusedStepRow = ({ page }) => page.evaluate((rows) => document.activeElement.closest(rows)?.getAttribute('aria-label') ?? null, STEP_ROWS);

/** Presses Tab until focus enters the row, from `fromHandle` if given, else from where it is. */
async function tabToRow(board, name, fromHandle) {
	if (fromHandle) await (await handleNamed(board, fromHandle)).focus();
	await tabUntil(board, 'Tab', (row) => row === name, `the step buttons of "${name}"`);
	await waitForLink(board, STEP_ROWS, name);
}

/** Presses the key until focus is on no step button, the way a reader leaves them. */
async function tabOut(board, key) {
	await tabUntil(board, key, (row) => row === null, 'a control past the step buttons');
	await waitForNoLink(board);
}

async function tabUntil(board, key, arrived, what) {
	// A row has a − and a + for each of two axes, so one more press always leaves it.
	const mostPresses = 5;
	for (let press = 0; press < mostPresses; press += 1) {
		await board.page.keyboard.press(key);
		if (arrived(await focusedStepRow(board))) return;
	}
	throw new Error(`${mostPresses} presses of ${key} never reach ${what}`);
}

/** Opens the answer and the table. Turning Table view on is announced at once, in place of anything still waiting. */
async function openBoard(board, answer, tableRows, stepRows) {
	const { island } = board;
	for (const { role, name } of answer) {
		const control = island.getByRole(role, { name, exact: true });
		await control.first().waitFor({ timeout: STATE_TIMEOUT_MS });
		await (await only(control, `the ${role} "${name}"`)).click();
	}
	await waitForState(board, ([element]) => ![...element.querySelectorAll('button')].some((button) => button.textContent === 'Check'), null, 'the answer never opened: Check is still there');
	await (await only(island.getByRole('switch', { name: 'Table view', exact: true }), 'the switch "Table view"')).click();
	await waitForState(board, ([element]) => element.querySelector('[aria-live="polite"]').textContent.startsWith('Table shown'), null, 'Table view was never announced');
	await board.page.mouse.move(0, 0);
	await waitForNoLink(board);
	await assertRows(board, TABLE_ROWS, tableRows);
	await assertRows(board, STEP_ROWS, stepRows);
}

/** One arrow key on a handle, then the board's sentence about it: the live region is emptied and filled once for each. */
async function pressHandle(board, name, key) {
	const { page, island } = board;
	const handle = await handleNamed(board, name);
	await island.evaluate((element) => {
		const live = element.querySelector('[aria-live="polite"]');
		element.msFilledAgain = false;
		new MutationObserver((_changes, observer) => {
			if (live.textContent === '') return;
			element.msFilledAgain = true;
			observer.disconnect();
		}).observe(live, { childList: true, characterData: true, subtree: true });
	});
	await handle.focus();
	await page.keyboard.press(key);
	await waitForState(board, ([element]) => element.msFilledAgain, null, `the handle "${name}" was never announced`);
}

/** Loads the setup's page afresh, so the board starts from its opening, then captures it after every step. */
async function captureSetup(page, baseUrl, plan) {
	await loadHydrated(page, baseUrl, plan.path);
	const board = { page, island: page.locator(`${BOARD_SELECTOR}[props*='"setup":[0,"${plan.setupId}"]']`) };
	await only(board.island, `the board ${plan.setupId} on ${plan.path}`);
	const entries = [];
	for (const { name, does } of stepsOf(plan)) {
		try {
			await does(board);
			await waitForPlanes(page);
		} catch (error) {
			throw new Error(`${SCRIPT}: ${plan.setupId}, ${name}: ${error.message}`, { cause: error });
		}
		entries.push(steadyEntry(plan.setupId, name, await board.island.evaluate((element) => element.outerHTML)));
	}
	return entries;
}

/** Captures every setup `times` times, and checks each run for what it must hold. */
async function captureRuns(url, labUrl, times) {
	const { chromium } = loadPlaywright();
	const browser = await chromium.launch({ channel: 'msedge' });
	try {
		const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'light', reducedMotion: 'reduce' });
		const page = await context.newPage();
		// The dev server may reload a page while it still compiles what the page needs, so the lab page is visited once first.
		await loadHydrated(page, labUrl, LAB_PATH);
		const runs = [];
		for (let run = 0; run < times; run += 1) {
			const entries = [];
			for (const plan of PLANS) entries.push(...(await captureSetup(page, plan.path === LAB_PATH ? labUrl : url, plan)));
			assertHolds(entries, 'the page');
			runs.push(entries);
		}
		return runs;
	} finally {
		await browser.close();
	}
}

// ---- The compare ----

/** With no part of decision 0029 allowed, the comparator accepts only equal markup. */
const NO_PARTS = [];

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

async function writeSet(path, url, labUrl) {
	if (existsSync(path)) throw new Error(`${SCRIPT}: ${path} exists, and a fixture is never regenerated`);
	const [first, second] = await captureRuns(url, labUrl, 2);
	compareByClass(first, second, NO_PARTS, {});
	writeFileSync(path, fixtureText(first));
	console.log(`wrote ${path}: ${first.length} entries, the same in two runs`);
	return 'wrote';
}

async function compareSet(path, url, labUrl, parts) {
	if (!existsSync(path)) throw new Error(`${SCRIPT}: ${path} is missing`);
	const fixture = fixtureEntries(readFileSync(path, 'utf8').replace(/\r\n/g, '\n'));
	assertHolds(fixture, 'the fixture');
	const [entries] = await captureRuns(url, labUrl, 1);
	const found = {};
	const steady = (list) => list.map((entry) => ({ ...entry, html: withoutUids(entry.html) }));
	asDifference(() => compareByClass(steady(fixture), steady(entries), parts, found));
	if (parts.length > 0) for (const [setupId, counts] of Object.entries(found)) console.log(`${setupId}: ${Object.entries(counts).map(([name, count]) => `${name} ${count}`).join(', ')}`);
	return true;
}

function main() {
	const { write, set, expect, url, labUrl } = optionsOf(process.argv.slice(2));
	const path = fileURLToPath(new URL(`./${SETS[set]}-hydrated.html`, import.meta.url));
	return write ? writeSet(path, url, labUrl) : compareSet(path, url, labUrl, expect === 'classes' ? partsInForce() : NO_PARTS);
}

await runCapture(SCRIPT, main);
