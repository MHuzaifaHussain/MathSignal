// Checks the pure IndexNow logic (scripts/lib/indexnow.mjs) with node:assert, before every build,
// and that public/ holds exactly one key file whose content is the key itself.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_URL } from '../src/seo/site.mjs';
import {
	buildSubmission,
	contentPathToUrl,
	findKey,
	isAcceptedStatus,
	isDeployed,
	isZeroCommit,
	MAX_URLS_PER_SUBMISSION,
	parseNameStatus,
	parseSitemapLocations,
	pathsToUrls,
} from './lib/indexnow.mjs';

const SITE = 'https://example.test';
const KEY = '0123456789abcdef0123456789abcdef';

// ---- Content paths to page URLs ----

assert.equal(contentPathToUrl('src/content/docs/index.mdx', SITE), `${SITE}/`);
assert.equal(contentPathToUrl('src/content/docs/about.mdx', SITE), `${SITE}/about/`);
assert.equal(contentPathToUrl('src/content/docs/probability/bayes-theorem.mdx', SITE), `${SITE}/probability/bayes-theorem/`);
assert.equal(contentPathToUrl('src/content/docs/statistics/index.md', SITE), `${SITE}/statistics/`);
// Windows-style separators map the same way.
assert.equal(contentPathToUrl('src\\content\\docs\\calculus\\chain-rule.mdx', SITE), `${SITE}/calculus/chain-rule/`);
// Anything that isn't a page under the content folder is ignored.
assert.equal(contentPathToUrl('src/components/Var.astro', SITE), null);
assert.equal(contentPathToUrl('src/content/docs/probability/diagram.svg', SITE), null);
assert.equal(contentPathToUrl('docs/decisions/0001-x.md', SITE), null);

assert.deepEqual(
	pathsToUrls(['src/content/docs/about.mdx', 'src/content/docs/about.mdx', 'astro.config.mjs'], SITE),
	[`${SITE}/about/`],
);

// ---- git diff --name-status ----

assert.deepEqual(
	parseNameStatus(
		[
			'M\tsrc/content/docs/about.mdx',
			'A\tsrc/content/docs/new.mdx',
			'D\tsrc/content/docs/old.mdx',
			'R087\tsrc/content/docs/before.mdx\tsrc/content/docs/after.mdx',
			'',
		].join('\n'),
	),
	{
		changed: ['src/content/docs/about.mdx', 'src/content/docs/new.mdx', 'src/content/docs/after.mdx'],
		deleted: ['src/content/docs/old.mdx', 'src/content/docs/before.mdx'],
	},
);
assert.deepEqual(parseNameStatus('M\tsrc/content/docs/a.mdx\r\n'), { changed: ['src/content/docs/a.mdx'], deleted: [] });
assert.deepEqual(parseNameStatus(''), { changed: [], deleted: [] });
assert.throws(() => parseNameStatus('U\tsrc/content/docs/a.mdx'), /unexpected git status "U"/);

// ---- Commits ----

assert.equal(isZeroCommit('0000000000000000000000000000000000000000'), true);
assert.equal(isZeroCommit('2270e84680be4dc6693a471c72409f275f03a6ac'), false);

// ---- Key file ----

assert.equal(findKey(['robots.txt', `${KEY}.txt`, 'favicon.svg']), KEY);
assert.throws(() => findKey(['robots.txt']), /found 0/);
assert.throws(() => findKey([`${KEY}.txt`, 'fedcba9876543210fedcba9876543210.txt']), /found 2/);
// Upper-case hex or a short name is not a key file.
assert.throws(() => findKey(['0123456789ABCDEF0123456789ABCDEF.txt', 'abc.txt']), /found 0/);

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const realKey = findKey(readdirSync(publicDir));
assert.equal(readFileSync(`${publicDir}${realKey}.txt`, 'utf8').trim(), realKey, 'the key file must contain the key');

// ---- Sitemaps ----

assert.deepEqual(
	parseSitemapLocations(
		`<?xml version="1.0"?><urlset><url><loc>${SITE}/</loc></url><url><loc> ${SITE}/about/ </loc></url></urlset>`,
	),
	[`${SITE}/`, `${SITE}/about/`],
);
assert.deepEqual(parseSitemapLocations('<sitemapindex></sitemapindex>'), []);

// ---- Submission ----

assert.deepEqual(buildSubmission({ siteUrl: SITE, key: KEY, urls: [`${SITE}/about/`] }), {
	host: 'example.test',
	key: KEY,
	keyLocation: `${SITE}/${KEY}.txt`,
	urlList: [`${SITE}/about/`],
});
assert.throws(() => buildSubmission({ siteUrl: SITE, key: KEY, urls: [] }), /no URLs/);
assert.throws(() => buildSubmission({ siteUrl: SITE, key: KEY, urls: ['https://other.test/a/'] }), /outside/);
// A look-alike host must not pass the prefix check.
assert.throws(() => buildSubmission({ siteUrl: SITE, key: KEY, urls: [`${SITE}.evil/a/`] }), /outside/);
assert.throws(
	() => buildSubmission({ siteUrl: SITE, key: KEY, urls: Array(MAX_URLS_PER_SUBMISSION + 1).fill(`${SITE}/a/`) }),
	/exceeds the limit/,
);
assert.equal(buildSubmission({ siteUrl: SITE_URL, key: KEY, urls: [`${SITE_URL}/`] }).host, 'mathsignal.dev');

assert.equal(isAcceptedStatus(200), true);
assert.equal(isAcceptedStatus(202), true);
for (const status of [400, 403, 422, 429, 500]) assert.equal(isAcceptedStatus(status), false);

// ---- Is the push live? ----

const [PUSHED, LATER, OTHER] = ['a', 'b', 'c'].map((digit) => digit.repeat(40));
const contains = (live, commit) => live === LATER && commit === PUSHED;
assert.equal(isDeployed(PUSHED, PUSHED, () => assert.fail('git is not needed')), true);
assert.equal(isDeployed(LATER, PUSHED, contains), true, 'a later push that contains it');
assert.equal(isDeployed(OTHER, PUSHED, contains), false);
for (const unreadable of [null, '', 'local', '--help']) assert.equal(isDeployed(unreadable, PUSHED, () => assert.fail('never handed to git')), false);

console.log('check:indexnow: all IndexNow checks passed');
