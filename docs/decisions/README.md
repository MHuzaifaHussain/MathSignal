# Decision records

Short records of choices that shape the project, so later changes start from the reasoning rather than guesses. Add one before making a change of similar size.

Format: context, decision, consequences, alternatives considered. Number them in order; never rewrite an accepted record, supersede it with a new one.

| # | Decision | Status |
|---|---|---|
| [0001](0001-chalk-margin-design-system.md) | Chalk Margin design system | Accepted |
| [0002](0002-two-full-themes.md) | Two full themes, light by default from the OS | Accepted |
| [0003](0003-tuned-full-code-highlighting.md) | Tuned full syntax highlighting | Accepted |
| [0004](0004-stay-on-astro-starlight.md) | Stay on Astro and Starlight, upgrade to Astro 7 | Accepted |
| [0005](0005-remove-tailwind.md) | Remove Tailwind; tokens and component CSS only | Accepted |
| [0006](0006-no-decorative-rules-or-shadows.md) | No decorative vertical rules, bars or shadows | Accepted |
| [0007](0007-no-katex-in-islands.md) | No KaTeX in board islands | Accepted |
| [0008](0008-spine-and-folds-article-template.md) | Spine and folds article template | Accepted |
| [0009](0009-single-sources-of-truth.md) | Single sources of truth for topics, notation and references | Accepted; amended by [0037](0037-improvements-to-boards-and-pages.md) |
| [0010](0010-american-english.md) | American English | Accepted |
| [0011](0011-eventspace-html-board.md) | EventSpace, the first HTML board | Accepted; amended 2026-11-24 (condition and compare modes) and by [0013](0013-shared-board-modules.md) and [0037](0037-improvements-to-boards-and-pages.md) |
| [0012](0012-distribution-board.md) | DistributionBoard, the second HTML board | Accepted; amended by [0013](0013-shared-board-modules.md), [0017](0017-table-view-fold.md), [0018](0018-distribution-families-and-density.md) and [0027](0027-distribution-board-counts-and-sums.md) |
| [0013](0013-shared-board-modules.md) | Shared guided board modules | Accepted; amended by [0017](0017-table-view-fold.md) |
| [0014](0014-vector-board.md) | VectorBoard2D, a Mafs board for vectors | Accepted; amended by [0017](0017-table-view-fold.md), [0021](0021-norm-balls-and-normball-model.md), [0029](0029-vector-board-numbers-and-speech.md), [0030](0030-vector-rank.md) and [0037](0037-improvements-to-boards-and-pages.md) |
| [0015](0015-descriptive-stats-board.md) | DescriptiveStats, the third HTML board | Accepted; amended 2026-11-25 (line-up presets, answer gating) and by [0017](0017-table-view-fold.md) |
| [0016](0016-bayes-board-presets-and-table.md) | Page presets and a count table on the BayesTheorem board | Accepted; amended by [0017](0017-table-view-fold.md) and [0037](0037-improvements-to-boards-and-pages.md) |
| [0017](0017-table-view-fold.md) | A "Table view" fold for tall boards | Accepted; amended 2026-11-26 (BayesTheorem heights) and by [0027](0027-distribution-board-counts-and-sums.md) and [0037](0037-improvements-to-boards-and-pages.md) |
| [0018](0018-distribution-families-and-density.md) | DistributionBoard families and density mode | Accepted; amends [0012](0012-distribution-board.md); amended by [0027](0027-distribution-board-counts-and-sums.md) and [0035](0035-distribution-curve.md) |
| [0019](0019-normal-distribution-z-mode.md) | NormalDistribution z mode | Accepted; amended by [0037](0037-improvements-to-boards-and-pages.md) |
| [0020](0020-function-curve-board.md) | FunctionCurve, a Mafs board for slopes, rulers and corners | Accepted; the drawing is provisional until its browser pass; amended by [0026](0026-function-curve-float-curves.md) and [0037](0037-improvements-to-boards-and-pages.md) |
| [0021](0021-norm-balls-and-normball-model.md) | Norm balls on VectorBoard2D, and the NormBall model | Accepted; amends [0014](0014-vector-board.md); NormBall's numbers are provisional and its UI follows its page specs; amended by [0029](0029-vector-board-numbers-and-speech.md) |
| [0022](0022-regression-board-model.md) | The regression board, rebuilt on an exact model | Accepted for the model and data sets; amended by [0032](0032-regression-board-ui.md), which builds the UI |
| [0023](0023-page-footer-and-properties-table.md) | The full page footer and PropertiesTable | Accepted; extends [0009](0009-single-sources-of-truth.md) |
| [0024](0024-focusable-scroll-boxes.md) | Wide tables and formulas scroll in focusable, named boxes | Accepted; amended by [0027](0027-distribution-board-counts-and-sums.md), [0029](0029-vector-board-numbers-and-speech.md) and [0037](0037-improvements-to-boards-and-pages.md) |
| [0025](0025-large-screen-scaling.md) | The site grows on very large screens | Accepted |
| [0026](0026-function-curve-float-curves.md) | FunctionCurve week 3: one number formatter, float curves, and the composition, area and layer setups | Accepted; amends [0020](0020-function-curve-board.md); amended by [0034](0034-function-curve-sigmoid-logit.md), [0036](0036-function-curve-honest-forecast.md) and [0037](0037-improvements-to-boards-and-pages.md) |
| [0027](0027-distribution-board-counts-and-sums.md) | DistributionBoard week 3: long-tailed counts, sums of two dice and the hats balance | Accepted; amends [0018](0018-distribution-families-and-density.md), [0012](0012-distribution-board.md), [0017](0017-table-view-fold.md) and [0024](0024-focusable-scroll-boxes.md); amended by [0035](0035-distribution-curve.md) |
| [0028](0028-indexnow-after-deploy.md) | Notify IndexNow of changed pages after each deploy, instead of Crawler Hints | Accepted |
| [0029](0029-vector-board-numbers-and-speech.md) | VectorBoard2D: 4-place numbers, spoken numbers and the city-walk re-pin | Accepted; the drawing is provisional until its browser pass; amends [0014](0014-vector-board.md), [0021](0021-norm-balls-and-normball-model.md) and [0024](0024-focusable-scroll-boxes.md); amended by [0037](0037-improvements-to-boards-and-pages.md) |
| [0030](0030-vector-rank.md) | VectorRank: a query and stored arrows, ranked by dot product, cosine and distance | Accepted; the drawing is provisional until its browser pass; amends [0014](0014-vector-board.md); amended by [0037](0037-improvements-to-boards-and-pages.md) |
| [0032](0032-regression-board-ui.md) | The regression board's UI: setup families, an HTML frame around the plane, and exact r and Huber lines | Accepted; the first setup is built and the drawing is provisional until its browser pass; amends [0022](0022-regression-board-model.md); amended by [0037](0037-improvements-to-boards-and-pages.md) |
| [0034](0034-function-curve-sigmoid-logit.md) | FunctionCurve: the sigmoid-logit setup, read by a probability | Accepted; the drawing is provisional until its browser pass; amends [0026](0026-function-curve-float-curves.md); amended by [0036](0036-function-curve-honest-forecast.md) and [0037](0037-improvements-to-boards-and-pages.md) |
| [0035](0035-distribution-curve.md) | DistributionCurve, a second island for running totals, the exponential wait and beta curves | Accepted; the drawing is provisional until its browser pass; amends [0018](0018-distribution-families-and-density.md) and [0027](0027-distribution-board-counts-and-sums.md); amended by [0037](0037-improvements-to-boards-and-pages.md) |
| [0036](0036-function-curve-honest-forecast.md) | FunctionCurve: honest-forecast, a guess of where a curve is lowest | Accepted; the drawing is provisional until its browser pass; amends [0026](0026-function-curve-float-curves.md) and [0034](0034-function-curve-sigmoid-logit.md); amended by [0037](0037-improvements-to-boards-and-pages.md) |
| [0037](0037-improvements-to-boards-and-pages.md) | Improvements to boards and pages: phones, large text, the keyboard and the ear | Accepted; the drawing is provisional until its browser pass; amends [0009](0009-single-sources-of-truth.md), [0014](0014-vector-board.md), [0016](0016-bayes-board-presets-and-table.md), [0019](0019-normal-distribution-z-mode.md), [0020](0020-function-curve-board.md), [0026](0026-function-curve-float-curves.md), [0029](0029-vector-board-numbers-and-speech.md), [0030](0030-vector-rank.md), [0032](0032-regression-board-ui.md), [0034](0034-function-curve-sigmoid-logit.md), [0035](0035-distribution-curve.md) and [0036](0036-function-curve-honest-forecast.md) |
