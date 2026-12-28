// Board hides each handle that has no name from screen readers. Whether the browser then writes that attribute before or
// after the handle's style depends on when it wrote the style, not on the page: the same attributes, with the same values.
// The captures compare the handles with one order; every other tag, and any other change in a handle's own, still counts.
const HANDLE_TAG = /<g class="mafs-movable-point "[^>]*>/g;
const HIDDEN = ' aria-hidden="true"';

/** `html` with a hidden handle's aria-hidden right after its tabindex. */
export const steadyHandleTags = (html) =>
	html.replace(HANDLE_TAG, (tag) => (tag.split(HIDDEN).length === 2 ? tag.replace(HIDDEN, '').replace(/ tabindex="-1"/, (tabindex) => tabindex + HIDDEN) : tag));
