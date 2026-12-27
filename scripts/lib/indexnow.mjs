// Pure helpers for notifying IndexNow (Bing, Yandex, Seznam, Naver) about changed pages after a deploy.
// scripts/indexnow.mjs does the I/O; scripts/check-indexnow.mjs pins this logic with node:assert.

/** Written to dist/ by scripts/write-build-commit.mjs; tells CI which commit the live site was built from. */
export const BUILD_COMMIT_FILE = 'build-commit.txt';
/** Marker for builds outside Cloudflare Pages, which has no commit to report. */
export const LOCAL_BUILD_COMMIT = 'local';
export const CONTENT_DIR = 'src/content/docs/';
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
/** IndexNow accepts at most 10,000 URLs in one request. */
export const MAX_URLS_PER_SUBMISSION = 10_000;

const PAGE_EXTENSION = /\.mdx?$/;
const KEY_FILE_NAME = /^([0-9a-f]{32})\.txt$/;
export const COMMIT_SHA = /^[0-9a-f]{40}$/;
const ZERO_COMMIT = /^0+$/;
const SITEMAP_LOC = /<loc>\s*([^<\s]+)\s*<\/loc>/g;
const ACCEPTED_STATUSES = new Set([200, 202]);
/** Status codes that mean a deleted page is really gone, so IndexNow may be told to drop it. */
export const GONE_STATUSES = new Set([404, 410]);

/** GitHub reports an all-zero "before" commit when a branch is pushed for the first time. */
export function isZeroCommit(sha) {
	return ZERO_COMMIT.test(sha);
}

/**
 * Maps a content file to the page URL Starlight builds for it, or null when the file isn't a page.
 * `probability/bayes-theorem.mdx` -> `/probability/bayes-theorem/`; `index.mdx` -> `/` (trailingSlash: 'always').
 */
export function contentPathToUrl(path, siteUrl) {
	const normalized = path.replace(/\\/g, '/');
	if (!normalized.startsWith(CONTENT_DIR) || !PAGE_EXTENSION.test(normalized)) return null;

	const slug = normalized.slice(CONTENT_DIR.length).replace(PAGE_EXTENSION, '');
	const route = slug === 'index' ? '' : `${slug.replace(/\/index$/, '')}/`;
	return `${siteUrl}/${route}`;
}

/**
 * Splits `git diff --name-status -M` output into changed and deleted paths.
 * A rename counts as deleting the old path and changing the new one.
 */
export function parseNameStatus(output) {
	const changed = [];
	const deleted = [];
	for (const line of output.split(/\r?\n/)) {
		if (!line.trim()) continue;
		const [status, ...paths] = line.split('\t');
		const kind = status[0];
		if (kind === 'D') deleted.push(paths[0]);
		else if (kind === 'R') {
			deleted.push(paths[0]);
			changed.push(paths[1]);
		} else if (kind === 'A' || kind === 'M' || kind === 'C' || kind === 'T') changed.push(paths.at(-1));
		else throw new Error(`indexnow: unexpected git status "${status}" in line "${line}"`);
	}
	return { changed, deleted };
}

/** Maps paths to unique page URLs, dropping files that aren't pages. */
export function pathsToUrls(paths, siteUrl) {
	return [...new Set(paths.map((path) => contentPathToUrl(path, siteUrl)).filter(Boolean))];
}

/** Finds the IndexNow key from the files in public/: exactly one `<32 hex>.txt` must exist. */
export function findKey(fileNames) {
	const keys = fileNames.map((name) => KEY_FILE_NAME.exec(name)?.[1]).filter(Boolean);
	if (keys.length !== 1) {
		throw new Error(`indexnow: expected exactly one <32 hex>.txt key file in public/, found ${keys.length}`);
	}
	return keys[0];
}

/** Every <loc> in a sitemap or sitemap index. */
export function parseSitemapLocations(xml) {
	return [...xml.matchAll(SITEMAP_LOC)].map((match) => match[1]);
}

/** The JSON body IndexNow expects; the key file proves we own the host. */
export function buildSubmission({ siteUrl, key, urls }) {
	if (urls.length === 0) throw new Error('indexnow: refusing to build a submission with no URLs');
	if (urls.length > MAX_URLS_PER_SUBMISSION) {
		throw new Error(`indexnow: ${urls.length} URLs exceeds the limit of ${MAX_URLS_PER_SUBMISSION} per request`);
	}
	const foreign = urls.filter((url) => !url.startsWith(`${siteUrl}/`));
	if (foreign.length > 0) throw new Error(`indexnow: URLs outside ${siteUrl}: ${foreign.join(', ')}`);

	return {
		host: new URL(siteUrl).host,
		key,
		keyLocation: `${siteUrl}/${key}.txt`,
		urlList: urls,
	};
}

/**
 * True when the live site holds `commit`: it was built from it, or from a later commit that contains it, because another
 * push can be live by the time a waiting run starts. `contains(later, commit)` asks git; `live` may be null or "local".
 */
export function isDeployed(live, commit, contains) {
	return live === commit || (COMMIT_SHA.test(live ?? '') && contains(live, commit));
}

/** IndexNow answers 200 (OK) or 202 (accepted, key check pending); anything else is a failure. */
export function isAcceptedStatus(status) {
	return ACCEPTED_STATUSES.has(status);
}
