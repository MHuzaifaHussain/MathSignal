// What decision 0037 changes in VectorBoard2D's captured markup, undone, so that everything else is still compared
// character by character with the fixtures of 0029. Two things may differ:
//  1. a negative number that stands alone in a table cell, a step row or a slider's value has a spoken half: "minus 4";
//  2. on trips-add, trips-scale, cart-push and align, the names of a plane stand elsewhere, where two of them lay on each
//     other in the fixture. No two may lie on each other now, and where none did, none may move.
import { LABEL_SIZE, VIEW_LIMIT, VIEW_PADDING, labelHalfSize } from '../../src/components/react/vectorBoard/model.ts';

/** Only the same number with "minus" for its sign, alone in a cell or between the step buttons. */
const SPOKEN_CELL = /(<td>|<span class="ms-vec-value">)<span aria-hidden="true">−([\d.]+)<\/span><span class="sr-only">minus \2<\/span>(?=<\/)/g;
const SPOKEN_SLIDER = /(aria-valuetext="scale [cd], )minus (?=[\d.]+")/g;

/** A slider's spoken value as 0029 had it: "scale c, −2". */
export const sliderBefore0037 = (spoken) => spoken.replace(/^(scale [cd], )minus (?=[\d.]+$)/, '$1−');

const PLANE = /<svg\b[^>]*viewBox="[^"]*"[^>]*>.*?<\/svg>/gs;
/** A name as Mafs writes it. Axis numbers have no halo class. */
const NAME = /<text x="([^"]*)" y="([^"]*)" font-size="([^"]*)" dominant-baseline="middle" text-anchor="(start|middle|end)" class="mafs-shadow"([^>]*)>([^<]*)<\/text>/g;

const planeSizeOf = (plane) => Number(plane.match(/^<svg\b[^>]*\swidth="([\d.]+)"/)?.[1]);

/** True when two names of a plane share a spot, by the width and height the board itself reckons with. */
function namesShareSpot(plane) {
	const size = planeSizeOf(plane);
	if (!(size > 0)) throw new Error('vector-board-0037: a plane without its width');
	const pixels = size / (2 * (VIEW_LIMIT + VIEW_PADDING));
	const boxes = [...plane.matchAll(NAME)].map(([, x, y, fontSize, anchor, , text]) => {
		if (Number(fontSize) !== LABEL_SIZE) throw new Error(`vector-board-0037: "${text}" is ${fontSize}px, not ${LABEL_SIZE}px`);
		const [halfWidth, halfHeight] = labelHalfSize(text, size).map((half) => half * pixels);
		const middle = Number(x) + { start: halfWidth, middle: 0, end: -halfWidth }[anchor];
		return { left: middle - halfWidth, right: middle + halfWidth, top: Number(y) - halfHeight, bottom: Number(y) + halfHeight };
	});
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

/** The found markup as it was before decision 0037, wherever the change is one of the two; any other difference stays. */
export function markupBefore0037(old, found) {
	const unsaid = found.replace(SPOKEN_CELL, '$1−$2').replace(SPOKEN_SLIDER, '$1−');
	const planes = old.match(PLANE) ?? [];
	if ((unsaid.match(PLANE) ?? []).length !== planes.length) return unsaid;
	let index = 0;
	return unsaid.replace(PLANE, (plane) => namesBefore(planes[index++], plane));
}
