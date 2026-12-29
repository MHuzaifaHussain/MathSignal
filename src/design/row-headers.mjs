// Makes the first cell of every row of a markdown table its row header (docs/decisions/0037). Markdown can only write
// plain cells there, and a screen reader that moves down a column then never says which row it is in. Each table on the
// site names its rows in the first column. The styles are in src/styles/global.css.

/** @param {any} node @param {string} tagName */
const childrenOf = (node, tagName) => node.children.filter((/** @type {any} */ child) => child.type === 'element' && child.tagName === tagName);

/** @param {any} node */
const hasContent = (node) => node.type === 'text' ? node.value.trim() !== '' : node.type !== 'comment' && (!node.children || node.children.length === 0 || node.children.some(hasContent));

/** @param {any} table */
function headRows(table) {
	for (const row of childrenOf(table, 'tbody').flatMap((/** @type {any} */ body) => childrenOf(body, 'tr'))) {
		const first = row.children.find((/** @type {any} */ child) => child.type === 'element');
		if (first?.tagName !== 'td' || !first.children.some(hasContent)) continue;
		first.tagName = 'th';
		first.properties = { ...first.properties, scope: 'row' };
	}
}

/** The rehype plugin. A table written as a component keeps its own cells. */
export default function rehypeRowHeaders() {
	const visit = (/** @type {any} */ node) => {
		if (node.type === 'element' && node.tagName === 'table') headRows(node);
		else node.children?.forEach(visit);
	};
	return visit;
}
