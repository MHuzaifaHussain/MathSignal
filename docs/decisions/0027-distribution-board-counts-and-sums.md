# 0027: DistributionBoard week 3: long-tailed counts, sums of two dice and the hats balance

Status: proposed, 2026-12-01. Amends [0018](0018-distribution-families-and-density.md) items 1, 4, 6 and 7, and [0012](0012-distribution-board.md).

## Context
Four week-3 probability pages reuse DistributionBoard: the Poisson distribution, the geometric distribution and waiting times, linearity of expectation, and sums of random variables. They need a Poisson chart whose bars settle as an hour is cut into more slices, a geometric chart with a tail that never ends and a view of tries already missed, two dice drawn as a 6 × 6 grid of pairs with their totals, and a balance for the number of hats returned to their owners. Eight setups are published on DistributionBoard (`candy-build`, `coins-heads`, `candy-balance`, `candy-spread` in the outcome mode; `coins-binomial`, `binomial-spread` in the family mode; `sand-pour`, `sand-interval` in the density mode), so none of this may change a byte of what they render.

The family and density registries can't take the new setups. Four add-only asserts in `scripts/check-boards.mjs` close them to anything that isn't a week-2 shape:
- `OUTCOME_SETUP_IDS` is exactly the four week-2 outcome ids;
- every `FAMILY_SETUPS` entry has 11 columns;
- binomial n and p actions are sent to every family id;
- every `SHAPES` entry is a piecewise-linear density.

Changing any of them would rewrite what the published boards are checked against, so the new setups get registries of their own. The board-wide rules win over every page flow, as in 0018 and [0026](0026-function-curve-float-curves.md): one ochre element per chart, controls that are the question not rendered before Check, commit before reveal, a keyboard path for everything, the shared guided modules ([0013](0013-shared-board-modules.md)), Table view ([0017](0017-table-view-fold.md)), rem sizing ([0025](0025-large-screen-scaling.md)), pink only for μ and blue only for σ.

## Decision
1. **One island, two new lazy modes and a second outcome registry** (amends 0018 item 1). Pages still write `<DistributionBoard client:visible setup="…" />`.

   | Mode | Setups |
   |---|---|
   | outcomes (0012; published, unchanged) | `candy-build`, `coins-heads`, `candy-balance`, `candy-spread`; **`hats-balance`** through a second record, `WEEK3_OUTCOME_SETUPS` |
   | family (0018; published, unchanged) | `coins-binomial`, `binomial-spread` |
   | density (0018; published, unchanged) | `sand-pour`, `sand-interval` |
   | **count** (new, lazy) | **`stars-slices`**, **`poisson-rate`** (Poisson page); **`first-six`**, **`geometric-memory`** (geometric page) |
   | **sums** (new, lazy) | **`two-dice-sum`**, **`dice-pairings`** (sums page) |

   - `CountBoard` and `SumBoard` load with `React.lazy`, each in its own root `<Suspense fallback={null}>`, as the family and density boards do; `OutcomeBoard` stays a static import outside Suspense. No published page uses the new modes, so their code stays in their own chunks.
   - The four count setups share one state shape (a dial over parameter values, a read pair over a support that ends in a "K or more" column, and optional tail pair, missed stepper, spread switch, presets and guess gate), so one reducer holds them with no empty fields. The sums mode shares the column chart, read pair, table, formatter and gate with it, and nothing else.
   - `hats-balance` is `candy-balance` on a new source, so it rides the unchanged outcome mode. Its record lives in `setups.ts` itself, after the existing constants, because a separate module that imports `validateSetup` from `setups.ts` while `setups.ts` imports it back would run before those constants exist. `getSetup` reads the week-2 record first, then the week-3 one; `OUTCOME_SETUP_IDS` keeps its week-2 meaning.
   - New ids are appended in `setupIds.ts` (`COUNT_SETUP_IDS`, `SUM_SETUP_IDS`, `WEEK3_OUTCOME_SETUP_IDS`) and in `boardSetups.ts`'s registry list; `boardModeOf` and its claimed-twice rule are unchanged. Each new board first calls a pure guard (`assertCountSetupId`, `assertSumSetupId`) that throws on an id of another mode.
   - **The published boards are frozen and proven so.** Before any board source changed, a golden snapshot of every reachable state of the eight published setups (`scripts/fixtures/distribution-board-week2.json.gz`) and the server-rendered and hydrated markup of their islands (`distribution-islands-ssr.html`, `distribution-islands-hydrated.html`, captured by `capture-distribution-islands.mjs`) were stored. `npm run check:boards` compares the snapshot on every run, and every change to a shared board file reruns the markup compare. Existing asserts change only by addition, and every export the snapshot calls keeps its name and signature. The fixtures are never regenerated: changing one is a change to a published page and needs its own decision.

2. **One formatter for the new modes, `distributionBoard/chanceNumbers.ts`** (amends 0018 item 6). Built on `boardText`; the published modes keep `numberFormat.ts` and its two-place sentences unchanged.
   - Exact values print exactly, float values print "≈" and 4 places, and "≈" marks every rounded number and only those. Exactness comes from the inputs, never from the digits: geometric chances, slices at 4, 6 and 12, and dice pairings are exact Fractions; Poisson is float at every λ.
   - An exact chance with a reduced denominator up to 10,000 prints its fraction, then "= d" when it terminates within 4 places ("5/16 = 0.3125") or "≈ d.dddd" ("1/6 ≈ 0.1667"). A larger denominator prints the expression it came from or its name, then the rounded decimal ("(5/6)¹⁵ ≈ 0.0649"); such a fraction never prints.
   - A nonzero chance under 0.00005 reads "under 0.0001"; an exact zero reads "0" and the sentence says why. "≈ 0.0000", "−0", "1.0000" for an exact 1, "e-" notation and more than 4 places can't print. The formatter throws on any float within 1e-12 of a 4-place rounding boundary, and the tests sweep every reachable value.
   - Four places, not 0018's two: the Poisson page's lesson is P(0) climbing from 0.0461 to 0.0497 and settling at e^(−3) ≈ 0.0498, which reads "0.05" three times at two places.
   - Sums-mode chances are counts of equally likely squares: "6/36 = 1/6", "1/36", "6/6 = 1", with no decimal.
   - e's exponent is written "e^(−3)", with a caret and parentheses, because λ = 5.5 has no superscript form. Whole exponents on other bases use superscript digits.
   - Spoken forms are built as visible and spoken pairs from the parts ("the quantity 5 over 6, all to the power 15", "e to the minus 3", "3 factorial"), never by post-processing a visible string. `spokenMath` is untouched. Table cells are spoken pairs too, so "≈" is heard as "about" everywhere.
   - The number of places is a parameter of the module, so a later decision can choose 2 or 4 places for the exponential page without changing a string on these boards.

3. **The support axis and its "K or more" column** (amends 0018 item 4). An unbounded support is cut at K, and the last column holds all of P(X ≥ K): `supportAxis.ts`, mode-neutral.
   - One lump design: a 45° ink hatch with an ink outline (`.is-lump`), always labeled with its short form ("12+", "16+"), its long form in sentences and the table ("16 or more rolls"), and its chance written with its own relation, P(X ≥ K), never P(X = K).
   - Its value is a tail sum (Poisson and slices) or the closed form (1 − p)^(K − 1) (geometric), never 1 − Σ, which goes negative or noisy for small tails. Every board with a lump says once, in the table sentence and in the read line, that the last column holds the rest.
   - Each setup has a fixed scale over every reachable state, as 0018 item 4 sets, now over its own axis: 13 columns on `stars-slices`, 17 on `poisson-rate` (the most that keep 14 px columns at a 320 px viewport), 16 on the geometric setups, 11 on the sums setups.
   - Value labels thin every second value as in 0018; the lump label is always kept and always end-aligned to the column area's right edge, and the value label next to it on the geometric axis gives way.

4. **A guess gate with four cover rules** (`guessGate.ts`). Each gate is one-shot (`recordCheck` with `once`), refuses Check with "Pick a guess first." until a guess is picked, and moves focus to the verdict ([0019](0019-normal-distribution-z-mode.md)). Only the right pick's verdict starts with "Yes". A cover rule says what waits for Check:
   - `all`: the whole chart (`first-six`, `two-dice-sum`);
   - `dial-from`: the chart from a dial position on (`stars-slices`, from 6 slices);
   - `conditional`: only the conditional heights, the shifted outline and their strings (`geometric-memory`);
   - `marks`: only μ, σ and their strings (`dice-pairings`).

   Commit before reveal is checked over every visible and spoken string, value text, table cell and announcement, and over the drawing data: columns and their heights, the outline, the marks, the ghost and the grid cells' classes. Controls that are the question are not rendered before Check, through a pure `controlsFor(state)` per mode.

5. **The "already missed" view** (`missedView.ts`, mode-neutral). On `geometric-memory`, "Tries already missed" draws the missed columns as dotted outlines with no fill before Check, and the remaining columns keep their starting heights. Only after Check do the conditional heights P(k | T > r), which are the starting column P(k − r) shifted, and the shifted starting outline appear. The starting outline is a dashed ink overlay; it is not a ghost. The ghost keeps 0018 item 7's meaning (from one named preset to another while the spread shows) and is unchanged (amends 0018 item 7 only by naming the new outline as something else).

6. **The pair grid and pairings.** Two dice are drawn as EventSpace's two dice ([0011](0011-eventspace-html-board.md)): first die down the rows, second die across, a pair labeled "2,5" and spoken "first die 2, second die 5". The cells are not controls. Pairings (Two dice, Copy, Mirror) are 6 × 6 weight grids in `pairings.ts`, checked so that Var[X + Y] = Var[X] + Var[Y] + 2Cov[X, Y] exactly (Cov 0, 35/12 and −35/12). The read total is one ochre group: its column and its grid cells together.

7. **Table view per setup** through `ValueTable` inside the shared fold (0017), off at the start and after Reset and absent while the gate covers the chart. A cell breaks only at a named point (before "or" in "16 or more", after "under", after "can't", between pairs, before "=" in a count chain); every other space is a no-break space. The "add up to 1" sentence replaces a footer row, and rounded tables end with "Values with ≈ are rounded to 4 decimal places."

8. **Heights are measured and recorded here,** as in 0018, and the room left for the next DistributionBoard pages (the CDF view, the exponential and beta densities) is listed under Consequences.

9. **DistributionBoard may define a source not in EventSpace** (amends 0012). The `three-hats` source (the six ways to hand back three hats) is defined in `sources.ts`. `sources.ts` stays the only DistributionBoard module that imports EventSpace scenarios: the two-dice pairs reach the sums mode through its new `twoDiceOutcomes()`, so a pair is spelled the same on every board.

10. **Two optional outcome-mode `Setup` fields** for the hats board, both absent on every week-2 setup, so the published setups' state objects and markup are unchanged:
    - `steppers: false`: the hats board renders no stepper rows. Its values can't be edited, so the rows would be six refused controls; each outcome's X still shows on the tiles, in the mean line and in the table;
    - `wholePreset`, the preset whose balance the parts line adds up to ("Hats returned"), with the state flag `wholeBalanced`, set only when that preset is balanced and cleared by Reset.

    The hats lines keep the outcome mode's shipped rules ("1/3 ≈ 0.33", and the pencil line's "= 1.00 hats"), because they come from the unchanged `describe.ts`; the new parts line uses bare exact fractions ("1/3 + 1/3 + 1/3 = 1").

11. **Mark labels at 2 places beside 4-place readouts.** The in-chart μ, σ and ghost labels keep the published marks' 2 places ("σ ≈ 1.73", "Before: σ ≈ 5.48") while every readout, table cell and announcement uses 4. The marks sit inside the chart's `aria-hidden` and only label a position; the readouts carry the value. Each reachable new mark label is checked to be no wider, by the width model, than the widest published one, "Before: σ ≈ 1.58". Whether mark labels move to 4 places is left open for the exponential page's decision.

12. **Mark labels are clamped inside their row on the new modes.** At a 320 px viewport with a 24 px default font, a centered label can run off the chart: the `geometric-memory` Die ghost "Before: σ ≈ 5.48" would run about 9 px past the row's edge. So on the count and sums modes each mark label is centered on its span and then clamped inside the row by a pure `markLabelBox(middlePercent, labelPx, rowPx)` in `supportAxis.ts`. `ChartMarks` (`chartTypes.ts`) gains an optional `placement` field, and `ColumnChart` renders a new `ClampedMarkRow.tsx` in place of the shared mark row only when it is set. The count and sums charts set it; the published charts never do. `chartMarks.tsx` and `chartMarkLayout.ts` are not edited: the published descriptive-statistics boards share them, and no fixture covers those boards. A label beside its mark serves the learner better than one cut off at the edge. The tests assert every reachable new mark label inside its row at column areas of 242, 297 and 372 px, at text scales 1, 1.25 and 1.5, and at the scaled-chrome areas below.

13. **The width model at 320 px with the rem chrome scaled.** A larger default font grows the rem chrome around the chart too (page and board padding and the 1.75rem gridline gutter, 78 px at scale 1), so the narrowest column area a reader can reach is (320 − 78s)/s px equivalent: 178.0 px at scale 1.25 and 135.3 px at 1.5. `supportAxis.ts` holds a label width model (per-glyph upper bounds in em for tick and mark labels), and the tests assert that no two tick or gridline labels meet at those areas as well as at 242, 297 and 372 px.
    - Where they would, the value labels nearest the lump give way through per-column-count container queries, in two ranks: rank 1, the label next to the lump (`poisson-rate` below a 16rem chart, `stars-slices` below 12.75rem, the geometric axis below 11.25rem); rank 2, `poisson-rate` only, the next one in (below 11.25rem). Every hidden value stays readable through the read pair and the table.
    - The 14 px column floor (`MIN_COLUMN_PX`) is checked at text scale 1, as for the published boards. At scale 1.5 with the chrome scaled, columns of about 11.9 px (17 columns) and 12.7 px (16 columns) are accepted: they stay distinct with their gaps, and every value is in the readout and the table.

14. **The pair grid's text is 0.75rem.** The grid sits inside the tray's 254 px at a 320 px viewport, which shrinks to 221 px at scale 1.5 with the chrome scaled. At 0.8125rem, "2,5" overflowed its cell there; at 0.75rem, with an outline (not a border) for the read ring and the 8 border spacings counted, every cell clears its text by at least 2 px at every scale. The gridline labels are already 0.6875rem, so 0.75rem is inside the site's range.

15. **The dotted ochre stub for a zero-chance read.** `ColumnChart` hides a zero column, so a read column at an exact zero chance would show no ochre. Instead it is drawn as a dotted `--ms-attention` box at the baseline with no fill (`.is-look.is-impossible`): on `stars-slices` reading a star count that a few slices can't reach, and on `dice-pairings` reading a total that Copy or Mirror can't reach (that total has no grid cells, so the stub is the whole group). The read column stays visible on every board, and every reachable state has exactly one ochre element, except a chart the gate covers, which draws nothing.

16. **Color.** Pink μ and blue σ appear only where a board marks a mean or spread (`poisson-rate`, `geometric-memory`, `first-six` after Check, `dice-pairings` after Check, `hats-balance` after Balance it); `stars-slices` and `two-dice-sum` have none. λ, p and every other parameter stay ink. The σ ghost and the Poisson and starting outlines are dashed ink. The lump hatch and the read grid cell keep at least 3:1 against their backgrounds in both themes. No new tokens; CSS in rem, with px only for hairlines and the forced-colors `Highlight` outlines.

17. **Property tables for the Poisson and geometric pages** go through a second list, `WEEK3_DISTRIBUTIONS` in `src/data/distributions.mjs`, read by a new `propertiesFamily(id)`. `DISTRIBUTIONS` and `getDistribution` are unchanged, so their asserts keep passing ([0023](0023-page-footer-and-properties-table.md)).

## Consequences
- Heights: measured in the browser pass.
- Entry-chunk growth on the published DistributionBoard pages: measured in the browser pass. The hats code, two `React.lazy` imports and the new id lists ride with the static `OutcomeBoard`; the estimate is 2 to 3 KB gzip.
- The eight published setups render byte for byte what they did before this change, checked by the snapshot on every `npm run check:boards` run and by the markup fixtures whenever a shared board file changes and at release.
- A new number on a count or sums setup goes through `chanceNumbers.ts`; no new describe or chart file formats a number itself.
- The dashed outline is checked for steps at least as tall as their bar. Where a step is shorter than its bar (`stars-slices`, where the Poisson chance is below the binomial one), the browser pass checks it on a pinned state.
- Label widths, table widths at 320 px, the pair grid at 1.5 with a 24 px default font, the lump hatch under forced colors, and print are checked in the browser pass. The NVDA pass checks "e to the minus 3" and "the quantity …, all to the power". If a real glyph is wider than its width-model constant, the label thresholds move with the model.
- Room left for the next DistributionBoard pages: the axis carries its variable, unit, lump words and relation ("More than 40 minutes" writes P(T > 40)); the formatter takes its places as a parameter; the cover rule takes new kinds; the missed view takes stretches instead of rolls; and the count and sums id lists take new ids without touching published registries.
- Until the browser pass, the drawing of the new setups is provisional, as 0018's was.

## Alternatives considered
- **A second island** (`DistributionBoardCount`, `DistributionBoardSums`): leaves `DistributionBoard.tsx` untouched, but copies 0018's mode switch, the per-mode Suspense and the id plumbing, and gives pages two board names for one board family. The lazy chunks already keep the new code off the published pages.
- **Extending the family mode** with per-setup axes and new kinds: the route 0018 sketched, but blocked by the frozen 11-column and binomial-sweep asserts, and it would rewrite the reducer the binomial page runs.
- **A new mode for the hats:** copies the tiles, plank, pencil and balance copy for one setup.
- **Exact Poisson on a λ grid:** λᵏ/k! passes safe integers by k = 15 at λ = 7.5, and e^(−λ) is irrational anyway, so the exact digits would be rounded to 4 places before anyone saw them.
- **Two-place sentences, as 0018:** the Poisson page's P(0) change (0.0461, 0.0497, 0.0498) vanishes.
- **Exact decimals up to 9 places for chances,** as FunctionCurve prints them ([0026](0026-function-curve-float-curves.md)): "0.00390625" beside "≈ 0.2298" can't be compared at a glance; the fraction with a 4-place companion keeps every chance on a board comparable.
- **A scrolling axis for the geometric tail:** it hides the tail and breaks the fixed-scale rule. **An axis that grows with 1/p:** the scale would move between presets, which 0018 item 4 forbids. The lump holds the rest of the tail in one column, so the bars visibly add to 1.
- **Grid cells as buttons:** cells about 30 to 38 px wide would have a tap-target floor to meet, and the read pair would no longer be the one keyboard path to a total.
- **σ side by side instead of the ghost:** the ghost is the existing pattern on `binomial-spread` and `poisson-rate`, so `dice-pairings` compares σ the same way.
