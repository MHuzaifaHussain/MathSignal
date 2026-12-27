# 0028: Notify IndexNow of changed pages after each deploy, instead of Crawler Hints

Status: accepted, 2026-12-22. Replaces DEPLOY.md's earlier step 8 (Cloudflare Crawler Hints).

## Context
IndexNow tells Bing, Yandex, Seznam and Naver that a URL changed, so they crawl it soon instead of on their next sitemap read. Google doesn't use it; it reads the sitemap.

Until now Cloudflare Crawler Hints sent the notifications. Bing Webmaster Tools showed 169 URLs submitted from 18 to 20 December 2026, and every one listed was a file Cloudflare caches at its edge: `/_astro/` fonts and SVGs, `favicon.svg`, `robots.txt`. Cloudflare doesn't cache the HTML pages, so Crawler Hints never reported a new or changed page. Bing still indexed all 41 pages, from the sitemap alone.

## Decision
1. **A workflow sends the pages a push to `main` changed, once that push is live.** `.github/workflows/indexnow.yml` runs `scripts/indexnow.mjs <before> <after>` on every push to `main`. Pure logic lives in `scripts/lib/indexnow.mjs` and is checked by `npm run check:indexnow` before every build.
2. **Changed pages come from the content files.** `git diff --name-status -M` over `src/content/docs/` maps each `.md` or `.mdx` file to its URL: `index.mdx` becomes `/`, and `probability/bayes-theorem.mdx` becomes `/probability/bayes-theorem/`. A rename counts as deleting the old page and adding the new one. A push that changes only components, styles or layout sends nothing: those don't change what a page says.
3. **The workflow waits for the deploy.** After `astro build`, `scripts/write-build-commit.mjs` writes `dist/build-commit.txt` with `CF_PAGES_COMMIT_SHA`, or `local` outside Cloudflare. The workflow polls that file every 20 seconds until the site serves the pushed commit, or a later one that contains it, and fails after 45 minutes: one Cloudflare build may take 20, and another may be ahead of it. Pushes wait in a queue (`queue: max`), because by default GitHub cancels a waiting run when a third push arrives, and its pages would never be sent. A notification sent before the deploy would point crawlers at the old page.
4. **Only published pages and real removals are sent.** A changed URL is sent only if it's in the live sitemap, so draft `lab/` pages and unreleased pages never are. A deleted URL is sent only if it now answers 404 or 410.
5. **One key file, read by name.** `public/<32 hex>.txt` contains the key, as IndexNow requires. The key is public by design: it proves the site owner sent the notification, and it isn't a secret. The script and the check find it from the file name, so the key is written in one place only. `check:indexnow` fails if there isn't exactly one such file, or if its content doesn't match its name.
6. **It fails loudly.** Any IndexNow answer other than 200 or 202, an unreadable sitemap, or a deploy that doesn't arrive in time fails the run, with the status and body in the log. A brand-new branch has no previous commit to compare with, so that push is skipped with a notice.
7. **Crawler Hints goes off** (DEPLOY.md step 8), because it added nothing but asset URLs.

## Consequences
- Bing learns about a new or edited page minutes after it goes live, not on its next sitemap read.
- Layout-wide changes aren't announced. If one ever matters for search, run the script by hand with the commits around it, or rely on the sitemap.
- The workflow needs no secrets and only read access to the repository.
- Moving off Cloudflare Pages means replacing `CF_PAGES_COMMIT_SHA` with the new host's commit variable.
