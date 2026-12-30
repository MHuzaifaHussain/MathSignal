// Finds links that a screen reader can't name (WCAG 2.4.4), for scripts/check-links.mjs. A link needs words: text of its own, an
// aria-label, or an image with an alt text. A formula alone doesn't count. KaTeX hides its drawing, and what is left is MathML,
// which many screen readers don't read as a link's name.

const TAG = /<(\/?)([a-z][\w-]*)((?:\s[^>]*?)?)(\/?)>/gi;
const VOID_ELEMENTS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const HIDDEN = /\saria-hidden="true"/;

const attribute = (attributes, name) => attributes.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]?.trim() ?? '';
const hasWords = (text) => text.replace(/&nbsp;|\s/g, '') !== '';

/** The address of every link in `html` that has no name. */
export function namelessLinks(html) {
	const found = [];
	/** The link being read, and how many open elements inside it are hidden or a formula. */
	let link = null;
	let silent = 0;
	let end = 0;
	for (const { 0: tag, 1: closing, 2: rawName, 3: attributes, 4: selfClosing, index } of html.matchAll(TAG)) {
		const name = rawName.toLowerCase();
		if (link && silent === 0 && hasWords(html.slice(end, index))) link.named = true;
		end = index + tag.length;
		if (name === 'a' && !closing) {
			link = attribute(attributes, 'href') === '' ? null : { href: attribute(attributes, 'href'), named: attribute(attributes, 'aria-label') !== '' || attribute(attributes, 'aria-labelledby') !== '' };
			silent = 0;
			continue;
		}
		if (!link) continue;
		if (name === 'a') {
			if (!link.named) found.push(link.href);
			link = null;
			continue;
		}
		if (silent === 0 && !closing && !HIDDEN.test(attributes) && (attribute(attributes, 'alt') !== '' || attribute(attributes, 'aria-label') !== '')) link.named = true;
		if (selfClosing || VOID_ELEMENTS.has(name)) continue;
		if (closing) silent = Math.max(0, silent - 1);
		else if (silent > 0 || name === 'math' || HIDDEN.test(attributes)) silent += 1;
	}
	return found;
}
