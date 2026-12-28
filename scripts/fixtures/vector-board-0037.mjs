// What decision 0037 changes in VectorBoard2D's captured markup, undone, so that everything else is still compared
// character by character with the fixtures of 0029. Three things may differ:
//  1. a negative number that stands alone in a table cell, a step row or a slider's value has a spoken half: "minus 4";
//  2. on trips-add, trips-scale, cart-push and align, the names of a plane stand elsewhere, where two of them lay on each
//     other in the fixture. No two may lie on each other now, and where none did, none may move;
//  3. a negative axis number is left out where an arrow, a handle or a name is drawn at its minus.
import { LABEL_SIZE, VIEW_LIMIT, VIEW_PADDING, labelHalfSize } from '../../src/components/react/vectorBoard/model.ts';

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

/** True when an arrow or line, a handle or a name of the plane is drawn at this point. The grid's lines have no width of their own. */
function isCovered(plane, point) {
	const lines = [...plane.matchAll(/<line x1="([^"]*)" y1="([^"]*)" x2="([^"]*)" y2="([^"]*)" stroke-width="[\d.]+"/g)].map((line) => line.slice(1, 5).map(Number));
	// A solid line is a polyline in grid units, up being positive.
	const unit = planeSizeOf(plane) / (2 * (VIEW_LIMIT + VIEW_PADDING));
	for (const [, points] of plane.matchAll(/<polyline points="([^"]*)"/g)) {
		const [x1, y1, x2, y2] = points.trim().split(/[\s,]+/).map(Number);
		lines.push([x1 * unit, -y1 * unit, x2 * unit, -y2 * unit]);
	}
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

/** The found markup as it was before decision 0037, wherever the change is one of the three; any other difference stays. */
export function markupBefore0037(old, found) {
	const unsaid = found.replace(SPOKEN_CELL, '$1−$2').replace(SPOKEN_SLIDER, '$1−');
	const planes = old.match(PLANE) ?? [];
	if ((unsaid.match(PLANE) ?? []).length !== planes.length) return unsaid;
	let index = 0;
	return unsaid.replace(PLANE, (plane) => {
		const old = planes[index++];
		return namesBefore(old, numbersBefore(old, plane));
	});
}
