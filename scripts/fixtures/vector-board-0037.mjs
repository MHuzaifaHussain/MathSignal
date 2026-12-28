// What decision 0037 changes in VectorBoard2D's captured markup, undone, so that everything else is still compared
// character by character with the fixtures of 0029. Four things may differ:
//  1. a negative number that stands alone in a table cell, a step row or a slider's value has a spoken half: "minus 4";
//  2. on trips-add, trips-scale, cart-push and align, the names of a plane stand elsewhere, where two of them lay on each
//     other in the fixture. No two may lie on each other now, and where none did, none may move;
//  3. a negative axis number is left out where an arrow, a shape, a handle or a name is drawn at its minus;
//  4. after quick steps that end at an edge, the live region says where the arrow is before why it can't go on.
import { LABEL_SIZE, VIEW_LIMIT, VIEW_PADDING, labelHalfSize } from '../../src/components/react/vectorBoard/model.ts';

/** Astro's uid is a hash of the island's server markup, which is compared itself, so any change decision 0037 allows gives a new one. */
export const withoutUids = (text) => text.replace(/(<astro-island) uid="[^"]*"/g, '$1');

/** Only the same number with "minus" for its sign, alone in a cell or between the step buttons. */
const SPOKEN_CELL = /(<td>|<span class="ms-vec-value">)<span aria-hidden="true">−([\d.]+)<\/span><span class="sr-only">minus \2<\/span>(?=<\/)/g;
const SPOKEN_SLIDER = /(aria-valuetext="scale [cd], )minus (?=[\d.]+")/g;

const PLANE = /<svg\b[^>]*viewBox="[^"]*"[^>]*>.*?<\/svg>/gs;
/** A name as Mafs writes it. Axis numbers have no halo class. */
const NAME = /<text x="([^"]*)" y="([^"]*)" font-size="([^"]*)" dominant-baseline="middle" text-anchor="(start|middle|end)" class="mafs-shadow"([^>]*)>([^<]*)<\/text>/g;

const planeSizeOf = (plane) => Number(plane.match(/^<svg\b[^>]*\swidth="([\d.]+)"/)?.[1]);

/** The names' boxes on a plane, by the width and height the board itself reckons with. */
function nameBoxes(plane) {
	const size = planeSizeOf(plane);
	if (!(size > 0)) throw new Error('vector-board-0037: a plane without its width');
	const pixels = size / (2 * (VIEW_LIMIT + VIEW_PADDING));
	return [...plane.matchAll(NAME)].map(([, x, y, fontSize, anchor, , text]) => {
		if (Number(fontSize) !== LABEL_SIZE) throw new Error(`vector-board-0037: "${text}" is ${fontSize}px, not ${LABEL_SIZE}px`);
		const [halfWidth, halfHeight] = labelHalfSize(text, size).map((half) => half * pixels);
		const middle = Number(x) + { start: halfWidth, middle: 0, end: -halfWidth }[anchor];
		return { left: middle - halfWidth, right: middle + halfWidth, top: Number(y) - halfHeight, bottom: Number(y) + halfHeight };
	});
}

/** True when two names of a plane share a spot. */
function namesShareSpot(plane) {
	const boxes = nameBoxes(plane);
	return boxes.some((one, index) => boxes.slice(index + 1).some((two) => one.left < two.right && two.left < one.right && one.top < two.bottom && two.top < one.bottom));
}

/** `found` with its names where `old` has them, if they were allowed to move. */
function namesBefore(old, found) {
	const [before, after] = [old, found].map((plane) => [...plane.matchAll(NAME)]);
	const wording = (names) => names.map(([, , , , , style, text]) => [style, text]).join('\n');
	if (wording(before) !== wording(after) || !namesShareSpot(old) || namesShareSpot(found)) return found;
	let index = 0;
	return found.replace(NAME, () => before[index++][0]);
}

/** An axis number, whose text may be empty. */
const AXIS_NUMBER = /<text x="([^"]*)" y="([^"]*)" dominant-baseline="(hanging|central)"([^>]*)>([^<]*)<\/text>/g;
/** Where a number's minus has its middle, from the text's own anchor, in px. */
const MINUS_AT = { hanging: [-5.7, 9], central: [5.7, 1] };
/** Half an arrowhead's width, or a handle's dot, and some air: a mark farther off covers nothing. */
const COVER_PX = 14;

function distanceToLine([x, y], [x1, y1, x2, y2]) {
	const [dx, dy] = [x2 - x1, y2 - y1];
	const share = Math.min(Math.max(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1), 0), 1);
	return Math.hypot(x - x1 - share * dx, y - y1 - share * dy);
}

/** The sides of a shape whose corners are written in grid units, up being positive, as lines in px. */
function shapeSides(points, unit) {
	const corners = points.trim().split(/\s+/).map(Number);
	const at = (index) => [corners[(2 * index) % corners.length] * unit, -corners[(2 * index + 1) % corners.length] * unit];
	return Array.from({ length: corners.length / 2 }, (_, index) => [...at(index), ...at(index + 1)]);
}

/** True when an arrow or line, a shape, a handle or a name of the plane is drawn at this point. The grid's lines have no width of their own. */
function isCovered(plane, point) {
	const lines = [...plane.matchAll(/<line x1="([^"]*)" y1="([^"]*)" x2="([^"]*)" y2="([^"]*)" stroke-width="[\d.]+"/g)].map((line) => line.slice(1, 5).map(Number));
	// A solid line is a polyline in grid units, up being positive.
	const unit = planeSizeOf(plane) / (2 * (VIEW_LIMIT + VIEW_PADDING));
	for (const [, points] of plane.matchAll(/<polyline points="([^"]*)"/g)) {
		const [x1, y1, x2, y2] = points.trim().split(/[\s,]+/).map(Number);
		lines.push([x1 * unit, -y1 * unit, x2 * unit, -y2 * unit]);
	}
	for (const [, points] of plane.matchAll(/<polygon points="([^"]*)" stroke-width/g)) lines.push(...shapeSides(points, unit));
	const circles = [...plane.matchAll(/<ellipse cx="0" cy="0" rx="([\d.]+)" ry="\1"/g)].map(([, radius]) => Number(radius) * unit);
	if (circles.some((radius) => Math.abs(Math.hypot(...point) - radius) <= COVER_PX)) return true;
	const dots = [...plane.matchAll(/<circle class="mafs-movable-point-point" r="[^"]*" cx="([^"]*)" cy="([^"]*)"/g)].map(([, x, y]) => [Number(x), Number(y)]);
	const names = nameBoxes(plane);
	return lines.some((line) => distanceToLine(point, line) <= COVER_PX) || dots.some(([x, y]) => Math.hypot(x - point[0], y - point[1]) <= COVER_PX) || names.some(({ left, right, top, bottom }) => left <= point[0] + COVER_PX && point[0] - COVER_PX <= right && top <= point[1] && point[1] <= bottom);
}

/** `found` with the negative numbers `old` has back in their places, where something covers their minus. */
function numbersBefore(old, found) {
	const before = [...old.matchAll(AXIS_NUMBER)];
	if (before.length !== [...found.matchAll(AXIS_NUMBER)].length) return found;
	let index = 0;
	return found.replace(AXIS_NUMBER, (whole, x, y, baseline, style, text) => {
		const [wanted, , , , , number] = before[index++];
		const [dx, dy] = MINUS_AT[baseline];
		const isLeftOut = text === '' && number.startsWith('−') && wanted === whole.replace('></text>', `>${number}</text>`);
		return isLeftOut && isCovered(found, [Number(x) + dx, Number(y) + dy]) ? wanted : whole;
	});
}

/** The captured steps that end at an edge, as they are said now, word for word. */
const PLACE_BEFORE_REFUSAL = new Set([
	"a equals (4, 2). a plus b equals (5, 5). a plus b is at the top-right corner of the board. a can't go further east: a plus b would leave the board.",
	"a equals (0, 2). 1.5 times a equals (0, 3): same direction as a, 1.5 times as long. Length 1.5 times 2 equals 3. a can't go further north: its entries stay between minus 2 and 2.",
	"Your push: (5, 5), length the square root of 50, about 7.0711. The cart gets 7 of it. Your push is at the top-right corner of the board. Your push can't go further north: the board ends at 5.",
	"a equals (3, 1), b equals (4, 4). a dot b equals 16. Angle about 26.6°. b can't go further east: its entries stay between minus 4 and 4. b can't go further north: its entries stay between minus 4 and 4.",
	"a equals (2, 1), b equals (5, 2). c a plus d b equals (35, 15). c a equals (10, 5) and c a plus d b equals (35, 15) are past the edge of the board, so the drawing stops at the edge. a and b point along different lines, so their span is the whole plane. b is at the right edge of the board. b can't go further east: the board ends at 5.",
	"a equals (minus 5, 0), b equals (0, 0). b is the zero vector, so it adds nothing: the span is the line through a. a is at the left edge of the board. a can't go further west: the board ends at minus 5.",
	"Your pin: (3, 5). The L1 norm of v equals 8, the L2 norm of v equals the square root of 34, about 5.8310, the L-infinity norm of v equals 5. Your pin is outside all three. Your pin is at the top edge of the board. Your pin can't go further north: the board ends at 5.",
	"Your pin: (minus 5, 5). The L1 norm of v equals 10, the L2 norm of v equals the square root of 50, about 7.0711, the L-infinity norm of v equals 5. Your pin is outside all three. Your pin is at the top-left corner of the board. Your pin can't go further west: the board ends at minus 5.",
]);
const LIVE_REGION = /(aria-live="polite"[^>]*>)([^<]*)/;

/** `found` with the refusal alone in its live region, where `old` has it and the place is now said first. */
function refusalAlone(old, found) {
	const before = old.match(LIVE_REGION)?.[2];
	const now = found.match(LIVE_REGION)?.[2];
	if (!before?.includes(" can't go further ") || !PLACE_BEFORE_REFUSAL.has(now) || !now.includes(before)) return found;
	return found.replace(LIVE_REGION, (_, opening) => opening + before);
}

/** The found markup as it was before decision 0037, wherever the change is one of the four; any other difference stays. */
export function markupBefore0037(old, found) {
	const unsaid = refusalAlone(old, found).replace(SPOKEN_CELL, '$1−$2').replace(SPOKEN_SLIDER, '$1−');
	const planes = old.match(PLANE) ?? [];
	if ((unsaid.match(PLANE) ?? []).length !== planes.length) return unsaid;
	let index = 0;
	return unsaid.replace(PLANE, (plane) => {
		const old = planes[index++];
		return namesBefore(old, numbersBefore(old, plane));
	});
}
