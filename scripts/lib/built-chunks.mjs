// The JS chunks of a built site and what each loads, for the scripts in scripts/fixtures/ that measure a page's weight.
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { gzipSync } from 'node:zlib';

export const GZIP_LEVEL = 9;
/** `import{a as b}from"./x.js"`, `import"./x.js"` and `export{a}from"./x.js"`; never `import(…)`, which is lazy. */
const STATIC_IMPORT = /(?:\bimport\s*(?:[^'"`()]*?\bfrom\s*)?|\bexport\s*(?:\*|\{[^}]*\})\s*from\s*)["']([^"']+)["']/g;
const DYNAMIC_IMPORT = /\bimport\(\s*["'`]([^"'`]+)["'`]\s*\)/g;

/** The chunks of the build in the folder `dist`, named by their path from the site root; each is read and gzipped once. */
export function builtChunks(dist) {
	const known = new Map();
	const read = (chunk) => {
		if (!known.has(chunk)) {
			const bytes = readFileSync(join(dist, chunk));
			const text = bytes.toString('utf8');
			const targets = (pattern) => [...text.matchAll(pattern)].map(([, specifier]) => posix.normalize(posix.join(posix.dirname(chunk), specifier)));
			known.set(chunk, { bytes: gzipSync(bytes, { level: GZIP_LEVEL }).length, imports: targets(STATIC_IMPORT), lazy: targets(DYNAMIC_IMPORT) });
		}
		return known.get(chunk);
	};
	return {
		/** The start chunks and every chunk they reach through static imports, as a Set in the order first reached. */
		closure: (starts) => {
			const reached = new Set(starts);
			// A Set's loop also visits what is added while it runs.
			for (const chunk of reached) read(chunk).imports.forEach((target) => reached.add(target));
			return reached;
		},
		/** The chunks this one loads only when asked, through `import(…)`. */
		lazyOf: (chunk) => read(chunk).lazy,
		/** A chunk's size after gzip. */
		bytesOf: (chunk) => read(chunk).bytes,
	};
}
