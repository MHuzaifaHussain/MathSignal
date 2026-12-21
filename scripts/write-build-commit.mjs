// Writes dist/build-commit.txt after `astro build`: the commit Cloudflare Pages built, or "local" outside Cloudflare.
// The IndexNow workflow polls this file to know when a push to main is live before it notifies search engines.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BUILD_COMMIT_FILE, LOCAL_BUILD_COMMIT } from './lib/indexnow.mjs';

const target = fileURLToPath(new URL(`../dist/${BUILD_COMMIT_FILE}`, import.meta.url));
const commit = process.env.CF_PAGES_COMMIT_SHA?.trim() || LOCAL_BUILD_COMMIT;

await writeFile(target, `${commit}\n`);
console.log(`write-build-commit: dist/${BUILD_COMMIT_FILE} = ${commit}`);
