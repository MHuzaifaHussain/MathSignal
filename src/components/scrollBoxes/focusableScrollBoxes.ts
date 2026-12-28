// Content tables and display formulas scroll inside their own box when they are wider than the column (Starlight's
// table rule, `.katex-display` in global.css). This makes each one focusable and named while, and only while, it
// overflows, so a keyboard reader can scroll it with the arrow keys and a screen reader hears what it is (decision
// 0024). Expressive Code does the same for code blocks. Boxes that fit get no extra tab stop.
// The count and sums boards' tables and the hats-balance table (`.ms-dist-table-fit`, decision 0027) get the same: their box mounts with the table,
// after Check or a Reset, and their caption follows the board, so they are found and renamed as the page changes.
// So do VectorBoard2D's tables (`.ms-vec-table-wrap`, decision 0029), whose 4-place lengths can outgrow a phone's tray.
// On pages narrower than a 320px one with the usual font size, so does every board's "Table view" fold (`.ms-board-table-fold`, decision
// 0037). A table with a box of its own inside the fold never widens the fold, so it gets one stop, not two.
// An inline formula gets the same when one of its pieces is wider than its line: KaTeX breaks it only between pieces,
// so this script marks it, and global.css turns it into a box that scrolls on the text's baseline.
import { captionScrollLabel, FORMULA_SCROLL_LABEL, tableScrollLabels, type ContentTable } from './labels.ts';

const TABLE_SELECTOR = '.sl-markdown-content table:not(:where(.not-content *))';
const FORMULA_SELECTOR = '.sl-markdown-content .katex-display';
const HEADING_SELECTOR = '.sl-markdown-content :is(h2, h3, h4)';
const BOARD_TABLE_SELECTOR = '.ms-dist-table-fit';
const VECTOR_TABLE_SELECTOR = '.ms-vec-table-wrap';
const TABLE_FOLD_SELECTOR = '.ms-board-table-fold';
/** Every board table's box. */
const BOARD_TABLES = `${BOARD_TABLE_SELECTOR}, ${VECTOR_TABLE_SELECTOR}, ${TABLE_FOLD_SELECTOR}`;
const ISLAND_SELECTOR = 'astro-island';
const INLINE_FORMULA_SELECTOR = '.sl-markdown-content .katex:not(:where(.not-content *, .katex-display *))';
/** The pieces KaTeX can break an inline formula between (after a top-level relation or operator). */
const FORMULA_PIECE_SELECTOR = ':scope > .katex-html > .katex-base';
/** Set on an inline formula with a piece wider than its line; global.css makes it scroll. */
const WIDE_FORMULA_CLASS = 'ms-formula-scroll';
/** Marks a box this script changed, holding what it added, so it can undo exactly that when the box fits again. */
const ADDED_ATTRIBUTE = 'data-ms-scroll-box';
/** Sub-pixel rounding can leave scrollWidth one pixel over clientWidth on a box that fits. */
const OVERFLOW_TOLERANCE_PX = 1;

/** The text a screen reader hears in `element`: without KaTeX's hidden MathML copy or a SpokenText's visible half. */
function removeHidden(element: Element): string {
	const copy = element.cloneNode(true) as Element;
	for (const hidden of copy.querySelectorAll('.katex-mathml, [aria-hidden="true"]')) hidden.remove();
	return copy.textContent ?? '';
}

/** A header cell's visible text, without KaTeX's hidden MathML copy of any formula in it. */
function headerText(cell: Element): string {
	const copy = cell.cloneNode(true) as Element;
	for (const mathml of copy.querySelectorAll('.katex-mathml')) mathml.remove();
	return copy.textContent ?? '';
}

/** The text of the last heading before `table` in document order, or null. */
function headingAbove(table: Element, headings: readonly Element[]): string | null {
	const above = headings.filter((heading) => heading.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING);
	return above.at(-1)?.textContent ?? null;
}

/** Every content table's name, worked out once for the whole page so repeated headers can be told apart. */
function tableNames(): Map<Element, string> {
	const tables = [...document.querySelectorAll(TABLE_SELECTOR)];
	const headings = [...document.querySelectorAll(HEADING_SELECTOR)];
	const described: ContentTable[] = tables.map((table) => ({
		headers: [...table.querySelectorAll('thead th')].map(headerText),
		heading: headingAbove(table, headings),
	}));
	const names = tableScrollLabels(described);
	return new Map(tables.map((table, index) => [table, names[index]]));
}

let namesOfTables: Map<Element, string> | null = null;

/** A board table's box, named from its caption now: the caption changes with the board, so it is never cached. */
function boardBoxLabel(box: HTMLElement): string {
	const caption = box.querySelector('caption');
	if (!caption) throw new Error('focusableScrollBoxes: a board table box holds no caption.');
	return captionScrollLabel(removeHidden(caption));
}

function labelFor(box: HTMLElement): string {
	if (box.matches(BOARD_TABLES)) return boardBoxLabel(box);
	if (!box.matches('table')) return FORMULA_SCROLL_LABEL;
	namesOfTables ??= tableNames();
	const name = namesOfTables.get(box);
	if (name === undefined) throw new Error('focusableScrollBoxes: a content table has no name.');
	return name;
}

function markScrollable(box: HTMLElement) {
	const added = ['tabindex'];
	box.tabIndex = 0;
	if (!box.hasAttribute('aria-label') && !box.hasAttribute('aria-labelledby')) {
		box.setAttribute('aria-label', labelFor(box));
		added.push('aria-label');
	}
	// A span or a div with a name needs a role for the name to be read; a table keeps its own.
	if (!box.matches('table')) {
		box.setAttribute('role', 'group');
		added.push('role');
	}
	box.setAttribute(ADDED_ATTRIBUTE, added.join(' '));
}

function unmarkScrollable(box: HTMLElement) {
	for (const attribute of (box.getAttribute(ADDED_ATTRIBUTE) ?? '').split(' ')) box.removeAttribute(attribute);
	box.removeAttribute(ADDED_ATTRIBUTE);
}

function update(box: HTMLElement) {
	const overflows = box.scrollWidth - box.clientWidth > OVERFLOW_TOLERANCE_PX;
	const marked = box.hasAttribute(ADDED_ATTRIBUTE);
	if (overflows && !marked) markScrollable(box);
	if (!overflows && marked) unmarkScrollable(box);
	// A marked board box follows its caption (a preset or the dial renames the table).
	if (overflows && marked && box.matches(BOARD_TABLES)) {
		const label = boardBoxLabel(box);
		if (box.getAttribute('aria-label') !== label) box.setAttribute('aria-label', label);
	}
}

// Fires once per box on observe, again when a fold opens or the column resizes.
const resizes = new ResizeObserver((entries) => {
	for (const entry of entries) update(entry.target as HTMLElement);
});

/** The board table boxes in or around `node`. */
function boardBoxesIn(node: Node): HTMLElement[] {
	if (!(node instanceof Element)) return [];
	const inside = [...node.querySelectorAll<HTMLElement>(BOARD_TABLES)];
	return node.matches(BOARD_TABLES) ? [node as HTMLElement, ...inside] : inside;
}

/**
 * Each mounted board table box, with the observer of its own text. Its table can widen inside it without the box
 * resizing (`contain: inline-size`), and its caption changes with the board, so its text is watched, not the page's.
 */
const boardBoxes = new Map<HTMLElement, MutationObserver>();

function watchBoardBox(box: HTMLElement) {
	if (boardBoxes.has(box)) return;
	const texts = new MutationObserver(() => update(box));
	texts.observe(box, { childList: true, subtree: true, characterData: true });
	boardBoxes.set(box, texts);
	resizes.observe(box);
	update(box);
}

function unwatchBoardBox(box: HTMLElement) {
	boardBoxes.get(box)?.disconnect();
	boardBoxes.delete(box);
	resizes.unobserve(box);
}

/**
 * Board table boxes mount and unmount with a board's state (after Check, on Reset), so the React islands are watched
 * for added and removed elements only: text changes elsewhere, a slider's readout, never wake this.
 */
function watchBoardBoxes(islands: readonly Element[]) {
	const mounts = new MutationObserver((records) => {
		for (const record of records) {
			// React can move a box (removed, then added in a later record), so the page decides, not the record.
			for (const removed of record.removedNodes) boardBoxesIn(removed).filter((box) => !box.isConnected).forEach(unwatchBoardBox);
			for (const added of record.addedNodes) boardBoxesIn(added).filter((box) => box.isConnected).forEach(watchBoardBox);
		}
	});
	for (const island of islands) {
		boardBoxesIn(island).forEach(watchBoardBox);
		mounts.observe(island, { childList: true, subtree: true });
	}
}

/** The block whose lines an inline formula is laid out in. */
function lineBlockOf(formula: HTMLElement): HTMLElement {
	let block = formula.parentElement;
	while (block && getComputedStyle(block).display.startsWith('inline')) block = block.parentElement;
	if (!block) throw new Error('focusableScrollBoxes: an inline formula sits in no block.');
	return block;
}

/** Whether a piece of `formula` that KaTeX can't break is wider than the lines of `block`. */
function hasWidePiece(formula: HTMLElement, block: HTMLElement): boolean {
	const pieces = [...formula.querySelectorAll(FORMULA_PIECE_SELECTOR)];
	if (pieces.length === 0) throw new Error('focusableScrollBoxes: an inline formula has no KaTeX pieces; check the KaTeX class names.');
	const style = getComputedStyle(block);
	const lineWidth = block.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
	const widest = Math.max(...pieces.map((piece) => piece.getBoundingClientRect().width));
	return widest - lineWidth > OVERFLOW_TOLERANCE_PX;
}

/** Inline formulas by the block their lines sit in. */
const formulasByBlock = new Map<HTMLElement, HTMLElement[]>();

/** Marks or unmarks each formula of a block, then gives a marked one that overflows its tab stop and name. */
function fitFormulas(block: HTMLElement) {
	const formulas = formulasByBlock.get(block) ?? [];
	// Every width is read before any class changes, so the page lays out once.
	const wide = formulas.map((formula) => hasWidePiece(formula, block));
	formulas.forEach((formula, index) => formula.classList.toggle(WIDE_FORMULA_CLASS, wide[index]));
	formulas.forEach(update);
}

// Fires once per block on observe, again when a fold opens or the column resizes.
const formulaBlocks = new ResizeObserver((entries) => {
	for (const entry of entries) fitFormulas(entry.target as HTMLElement);
});

function watchInlineFormulas() {
	for (const formula of document.querySelectorAll<HTMLElement>(INLINE_FORMULA_SELECTOR)) {
		const block = lineBlockOf(formula);
		formulasByBlock.set(block, [...(formulasByBlock.get(block) ?? []), formula]);
	}
	for (const block of formulasByBlock.keys()) formulaBlocks.observe(block);
}

/** Fits every watched formula again once the fonts have loaded; a failure is logged, after the boxes are already updated. */
function refitFormulasAfterFonts() {
	try {
		[...formulasByBlock.keys()].forEach(fitFormulas);
	} catch (error) {
		console.error('focusableScrollBoxes: fitting the inline formulas after the fonts loaded failed', error);
	}
}

function watchScrollBoxes() {
	const boxes = [...document.querySelectorAll<HTMLElement>(`${TABLE_SELECTOR}, ${FORMULA_SELECTOR}`)];
	// Only a React island can hold a board table.
	const islands = [...document.querySelectorAll(ISLAND_SELECTOR)];
	if (boxes.length === 0 && islands.length === 0 && !document.querySelector(INLINE_FORMULA_SELECTOR)) return;
	for (const box of boxes) resizes.observe(box);
	watchBoardBoxes(islands);
	// A web font can widen a box or a formula's piece without resizing it. The inline formulas come after the tables and
	// the board boxes, here and in the setup below, so a failure in them (a KaTeX class renamed) leaves the tables and
	// board boxes working. A setup failure partway still fits the formulas collected before it, but never watches them.
	const recheck = () => {
		[...boxes, ...boardBoxes.keys()].forEach(update);
		refitFormulasAfterFonts();
	};
	document.fonts.ready.then(recheck, (error: unknown) => console.error('focusableScrollBoxes: waiting for fonts failed', error));
	try {
		watchInlineFormulas();
	} catch (error) {
		console.error('focusableScrollBoxes: setting up the inline formulas failed', error);
		throw error;
	}
}

watchScrollBoxes();
