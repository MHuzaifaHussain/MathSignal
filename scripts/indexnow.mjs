// Notifies IndexNow (Bing, Yandex, Seznam, Naver) about the pages a push to main changed, once that push is live.
// Run by .github/workflows/indexnow.yml:  node scripts/indexnow.mjs <before-sha> <after-sha>
//   1. maps the content files changed between the two commits to page URLs
//   2. waits until https://mathsignal.dev/build-commit.txt reports <after-sha>, or a later commit that contains it
//   3. keeps changed URLs that are in the live sitemap (drafts and unreleased pages never are),
//      and deleted URLs that now answer 404 or 410
//   4. posts them to IndexNow and fails loudly on any status other than 200 or 202
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_URL } from '../src/seo/site.mjs';
import {
	BUILD_COMMIT_FILE,
	buildSubmission,
	COMMIT_SHA,
	CONTENT_DIR,
	findKey,
	GONE_STATUSES,
	INDEXNOW_ENDPOINT,
	isAcceptedStatus,
	isDeployed,
	isZeroCommit,
	parseNameStatus,
	parseSitemapLocations,
	pathsToUrls,
} from './lib/indexnow.mjs';

const POLL_INTERVAL_MS = 20_000;
/** One Cloudflare build may take 20 minutes, and another may be ahead of it. The workflow's own limit is longer. */
const DEPLOY_TIMEOUT_MS = 45 * 60_000;
const REQUEST_TIMEOUT_MS = 30_000;
const SITEMAP_INDEX_URL = `${SITE_URL}/sitemap-index.xml`;

function log(message) {
	console.log(`indexnow: ${message}`);
}

function readCommitArguments() {
	const [before, after] = process.argv.slice(2);
	for (const [name, value] of [['before', before], ['after', after]]) {
		if (!COMMIT_SHA.test(value ?? '')) throw new Error(`indexnow: <${name}-sha> must be a 40-character commit, got "${value}"`);
	}
	return { before, after };
}

function changedContent(before, after) {
	const output = execFileSync('git', ['diff', '--name-status', '-M', before, after, '--', CONTENT_DIR], {
		encoding: 'utf8',
	});
	const { changed, deleted } = parseNameStatus(output);
	return { changedUrls: pathsToUrls(changed, SITE_URL), deletedUrls: pathsToUrls(deleted, SITE_URL) };
}

async function fetchWithTimeout(url, options = {}) {
	return fetch(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

async function fetchText(url) {
	const response = await fetchWithTimeout(url, { cache: 'no-store' });
	if (!response.ok) throw new Error(`indexnow: GET ${url} answered ${response.status}`);
	return response.text();
}

async function liveBuildCommit() {
	try {
		// The query string sidesteps any cached copy of the marker file.
		return (await fetchText(`${SITE_URL}/${BUILD_COMMIT_FILE}?commit-check=${Date.now()}`)).trim();
	} catch (error) {
		log(`could not read the live build commit yet (${error.message})`);
		return null;
	}
}

/** True when `later` contains `commit`. A push after this one isn't in the checkout yet, so main is fetched first. */
function contains(later, commit) {
	const fetched = spawnSync('git', ['fetch', '--quiet', 'origin', 'main'], { encoding: 'utf8' });
	if (fetched.status !== 0) {
		log(`could not fetch main yet (${fetched.stderr.trim()})`);
		return false;
	}
	const { status, stderr } = spawnSync('git', ['merge-base', '--is-ancestor', commit, later], { encoding: 'utf8' });
	if (status !== 0 && status !== 1) log(`git can't place the live commit ${later} (${stderr.trim()})`);
	return status === 0;
}

async function waitForDeploy(commit) {
	const deadline = Date.now() + DEPLOY_TIMEOUT_MS;
	for (;;) {
		const live = await liveBuildCommit();
		if (isDeployed(live, commit, contains)) {
			log(live === commit ? `the live site is built from ${commit}` : `the live site is built from ${live}, which contains ${commit}`);
			return;
		}
		if (Date.now() > deadline) {
			throw new Error(
				`indexnow: ${SITE_URL} still serves ${live ?? 'an unreadable build'} after ${DEPLOY_TIMEOUT_MS / 60_000} minutes, not ${commit}. Check the Cloudflare Pages deployment.`,
			);
		}
		log(`live build is ${live ?? 'unknown'}, waiting for ${commit}`);
		await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
	}
}

async function liveSitemapUrls() {
	const sitemaps = parseSitemapLocations(await fetchText(SITEMAP_INDEX_URL));
	if (sitemaps.length === 0) throw new Error(`indexnow: ${SITEMAP_INDEX_URL} lists no sitemaps`);
	const pages = await Promise.all(sitemaps.map(async (sitemap) => parseSitemapLocations(await fetchText(sitemap))));
	return new Set(pages.flat());
}

async function isGone(url) {
	const response = await fetchWithTimeout(url, { method: 'HEAD', redirect: 'manual' });
	return GONE_STATUSES.has(response.status);
}

async function submit(urls) {
	const key = findKey(readdirSync(fileURLToPath(new URL('../public/', import.meta.url))));
	const body = buildSubmission({ siteUrl: SITE_URL, key, urls });
	const response = await fetchWithTimeout(INDEXNOW_ENDPOINT, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=utf-8' },
		body: JSON.stringify(body),
	});
	if (!isAcceptedStatus(response.status)) {
		throw new Error(`indexnow: ${INDEXNOW_ENDPOINT} answered ${response.status}: ${await response.text()}`);
	}
	log(`submitted ${urls.length} URL(s), IndexNow answered ${response.status}:\n  ${urls.join('\n  ')}`);
}

async function main() {
	const { before, after } = readCommitArguments();
	if (isZeroCommit(before)) {
		log('no previous commit to compare with (first push of the branch); nothing submitted');
		return;
	}

	const { changedUrls, deletedUrls } = changedContent(before, after);
	if (changedUrls.length === 0 && deletedUrls.length === 0) {
		log(`no pages under ${CONTENT_DIR} changed between ${before} and ${after}; nothing submitted`);
		return;
	}

	await waitForDeploy(after);

	const inSitemap = await liveSitemapUrls();
	const published = changedUrls.filter((url) => inSitemap.has(url));
	const skipped = changedUrls.filter((url) => !inSitemap.has(url));
	if (skipped.length > 0) log(`not in the live sitemap (draft or unreleased), skipped:\n  ${skipped.join('\n  ')}`);

	const gone = [];
	for (const url of deletedUrls) {
		if (inSitemap.has(url)) continue; // another file now builds this URL, so the page still exists
		if (await isGone(url)) gone.push(url);
		else log(`deleted page ${url} still answers, so it isn't reported as removed`);
	}

	const urls = [...new Set([...published, ...gone])];
	if (urls.length === 0) {
		log('no published or removed pages to report; nothing submitted');
		return;
	}
	await submit(urls);
}

await main();
