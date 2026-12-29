# 0035: DistributionCurve, a second island for running totals, the exponential wait and beta curves

Status: accepted, 2026-12-25, except the drawing, which is provisional until its browser pass. Proposed 2026-12-22. Amends [0018](0018-distribution-families-and-density.md) items 2 and 4, and [0027](0027-distribution-board-counts-and-sums.md) items 2 and 4 and its Consequences note on the room left for the next DistributionBoard pages. Amended 2026-12-29 with what each later board added to every published page (Consequences). Amended by [0037](0037-improvements-to-boards-and-pages.md) (one verdict's words).

## Context
Three probability pages need DistributionBoard's charts: PMF vs PDF vs CDF, the exponential distribution and memorylessness, and the beta distribution for unknown chances. They need a running total (the CDF) drawn as stairs for a discrete variable and as a ramp for a density, read at a value or back from a chance; a wait for a bus over 40 minutes with a column for "more than 40 minutes"; a view of minutes already waited; and beta curves whose shape follows the heads and tails seen. Fifteen setups are published on DistributionBoard across eight pages, so none of this may change a byte of what they render.

0027 expected the next pages to join DistributionBoard itself: its Consequences say "the count and sums id lists take new ids without touching published registries". (Its other expectation, that "the cover rule takes new kinds", still holds; item 7 uses it.) The add-only asserts in `scripts/check-boards.mjs`, 0027's own among them, close every route through DistributionBoard's registry and its folder:

| Route | Closed by |
|---|---|
| A new mode (for example `curve`) | the run of modes over every setup id is pinned to outcomes, family, density, outcomes, count, sums, so any new mode adds a run |
| A second density registry | the same run, unless it sits right after the density run; and the first nine ids are pinned to end at `hats-balance`, so nothing can sit there |
| A new setup in the count or sums list | `COUNT_SETUP_IDS` and `SUM_SETUP_IDS` are deep-equal to the ids 0027 published |
| A second count or sums registry after its run | the mode run allows it, but `assertCountSetupId` throws for it, so `CountBoard` would refuse it; and either board would call a density a count or a sum |
| Extending `DensityBoard` | it writes "cm", "per cm", "X" and the 4 cm ruler as literals, predates `useGuidedBoard`, has no gate and runs the published sand page; every `SHAPES` entry must stay a piecewise-linear density |
| Any new file in `distributionBoard/` | the folder listing is pinned, and a subfolder counts as an entry |

`DistributionBoard.tsx`'s source is not pinned, so a pre-dispatch there, before `boardModeOf`, stays legal. The choice between that and a second island is a cost trade, and it was settled by measurement: stub boards that import every shared module this design plans were built at the base and measured on all eight published DistributionBoard pages (gzip, level 9).

| Variant | Entry requests on every published page | Entry gzip | Largest page total (Poisson, geometric) |
|---|---|---|---|
| Base | 19 | 42,467 | 24 requests, 62,891 |
| **A: a second island** | **20 (+1)** | **42,797 (+330)** | 27 (+3), 63,756 (+865) |
| B: a pre-dispatch, its id list in the new folder | 22 (+3) | 43,094 (+627) | 29 (+5), 64,081 (+1,190) |
| B′: a pre-dispatch, its id list in `setupIds.ts` | 21 (+2) | 42,926 (+459) | 28 (+4), 63,916 (+1,025) |

No variant leaves the published pages unchanged. The bundler (Rolldown) moves `spokenParts.ts`, until now inlined in the island chunk, into a chunk of its own as soon as the new board reaches it through `chanceNumbers.ts`, whether the new board is a second entry (A) or a lazy child (B, which also splits out `model.ts`). A costs the least on every page and every measure.

The board-wide rules win over every page flow, as in 0018 and 0027: one ochre element per state, with named exceptions; controls that are the question not drawn before Check (not merely refused); commit before reveal, checked over strings and drawing data; a keyboard path for everything, with no handle on the chart; the shared guided modules ([0013](0013-shared-board-modules.md)) and `useGuidedBoard`; Table view ([0017](0017-table-view-fold.md)) with `ValueTable`'s `fit` box (0027 item 18); rem sizing ([0025](0025-large-screen-scaling.md)); pink only for μ and blue only for σ; 4 places with "≈" for every rounded readout, and "under 0.0001" below the last place.

## Decision
1. **A second island, `DistributionCurve`, with its own registry and its own folder** (amends 0027's Consequences note). Chosen on 2026-12-21 after the measurement above. The zero-growth criterion first set for the island assumed some option could reach zero; none can, so it is replaced by the release line in item 9.

   | Island (pages write) | Setups | Page |
   |---|---|---|
   | `DistributionBoard` (unchanged) | the 15 published setups | the eight published pages |
   | **`DistributionCurve`** (new) | **`cdf-stairs`**, **`cdf-sand`** | PMF vs PDF vs CDF |
   | | **`bus-wait`**, **`bus-memory`** | the exponential distribution |
   | | **`beta-flips`**, **`beta-sure`** | the beta distribution |

   - One board, `distributionCurve/CurveBoard.tsx`, draws a distribution over an axis of stops, as bars or a curve and as its running total. A setup's axis is `discrete` (`cdf-stairs`: whole values, bars and stairs) or `continuous` (the other five: a density curve and a ramp). Pages write `<DistributionCurve client:visible setup="…" />` inside `<div class="not-content">`. This follows FunctionCurve's precedent ([0026](0026-function-curve-float-curves.md) item 1): one island per family of setups, and the page names the island it uses.
   - `src/components/react/DistributionCurve.tsx` renders `CurveBoard` and nothing else; the board is a static import, since no published page loads this island. `curveSetupIds.ts` holds `CURVE_SETUP_IDS` and `assertCurveSetupId`, which throws on an unknown id and is `CurveBoard`'s first statement. The tests assert that the curve ids and every DistributionBoard id are disjoint, and that `boardModeOf` throws its "unknown setup" message for each curve id, so a page that writes the wrong island fails at build.
   - The new folder doesn't import `sharedState.ts`, which pulls in the outcome registry, its sources and EventSpace's scenarios for nothing. Its two small helpers (`withChanges`, `presetById`) are written again in `curveState.ts`, and `MAX_PRESETS` (4) again as a named constant that an assert ties to the original. This duplication is deliberate: moving them would need a new file in `distributionBoard/` or an edit to a module the count and sums boards load.
   - The new folder imports the pure modules and components of `distributionBoard/` and `guided/` read-only: `chanceNumbers.ts`, `spokenParts.ts`, `guessGate.ts`, `supportAxis.ts`, `labelWidths.ts`, `columnAxis.ts`, `ColumnChart.tsx` (with its overlay slot and the clamped mark row), `ValueTable.tsx` (with `fit`), `ReadPair.tsx`, `SpreadSwitch.tsx`, `families.ts`, `countFamilies.ts`, `density.ts` and the sand shapes of `densitySetups.ts`.
   - **The published boards are frozen and proven so.** `DistributionBoard.tsx` and `OutcomeBoard.tsx` are not edited, and no file in `distributionBoard/` changes except the two additive hooks in items 7 and 8. Both hooks load with the count and sums boards, which no markup fixture covered. So before any source change, a golden snapshot of every reachable state of 0027's seven setups (about 32,000 records, 1.4 MB gzipped) and the markup of their islands were stored beside the week-2 fixtures (0027 item 1). The fixtures are never regenerated.
   - 0027's Consequences sentence that "the count and sums id lists take new ids without touching published registries" doesn't hold, because the tests deep-equal both lists. Read it as: new setups need a registry of their own outside these lists.

2. **The Running total stage.** On `cdf-stairs`, `cdf-sand` and `beta-sure`, "Show as" gains Running total after Check.
   - For a discrete variable it draws stairs: ink treads at each running total, dotted ink risers, a filled dot at the top of each jump and a hollow dot at the bottom. The treads at 0 and 1 run to the plot's edges, so a reading outside the values still meets one. For a density it draws a ramp through the running total. Every running total has its own fixed scale, 0 to 1.
   - The dots are HTML, sized in rem and capped by the column pitch p = (100cqi − var(--ms-cols-gutter)) / columns, because the filled dot at k and the hollow dot at k + 1 sit at the same height one pitch apart. The dot is `min(0.5rem, p − 0.25rem)`, its border `max(0.0625rem, min(0.125rem, dot / 4))`, and the reading ring an outline on the dot of `max(0.0625rem, min(0.125rem, (p − 0.125rem − dot) / 2))`, leaving a 0.125rem gap. The floors are in rem because the tests hold `components.css` to a fixed list of px values. The narrowest case, First six at text scale 1.5 with the chrome scaled, has a 12.69 px pitch, a 6.69 px dot, a 1.50 px ring and a 3.00 px gap.
   - A step shorter than 0.875rem (a dot, its ring on both sides and the gap) draws the filled dot only, the step's top, which "at most" includes, and the board label says "Very small steps show only the filled dot." The readouts still give both levels ("from 5/16 to 11/16"). These are 0 and 4 heads on 4 coins, 0 to 2 and 8 to 10 heads on 10 coins, and rolls 5 to 15 on First six. The rule is the same at every text size: following the column's width would mean measuring it in the browser, and the fixed rule always leaves room for every dot drawn. The cost is up to three First six steps that lose an open dot which would fit, at large text on a narrow phone.
   - **There is one ochre reading:** `Read at` (a vertical guide at x) or, on `cdf-stairs`, `Read back from a chance` (a horizontal guide at u), ending where it meets the stairs or the ramp. Only the last-used reading is drawn and read out.
     - On the stairs, `Read at` on a whole value makes the filled dot there ochre, with the ring around it. The first design left the dot ink inside an ochre ring, but at 320 px with larger text that ring is about 1 px wide and was the only mark. Everywhere else (between values, the plot's ends, every Read back, the lump's edge) the guide's own end is the mark.
     - In Bars the reading is an ochre dot with the same ring on the bar's top, or on the baseline where no bar stands, with a guide up to it.
     - On a curve or a ramp no other dot is near, so the mark is a hollow ochre ring, 0.75rem across, that lets the line show through.
     - The guide is drawn under the treads and risers, and under the dots, because drawn over them it hid most of a short tread and the dotted risers it ran along. At a value it stops at the hollow dot, or runs to the filled dot where the step draws no hollow one. Where it would be too short to see (at or near 0 with no dot at its end) it starts a little under the baseline.
     - Read back opens "not in use yet". The first press of either button reads back at the chance already shown, and later presses step along 0.05, 0.25, 0.5, 0.75 and 0.95. A run of quick presses is said once, after the last one. If that last press is refused, or Table view or the preset already showing is pressed before the reading was said, the reading is said along with it; otherwise it would never be heard.
   - On First six, the lump is the last riser: the "16 or more" slot, hatched, filled from F(15) up to 1, so the climb visibly never reaches 1 inside the axis. The block fills the whole slot, without the bars' gap, so the last tread and both guides end on its edge; its own top is the level 1, so there is no tread after it.
   - On `beta-sure` each view has one ochre mark: From and To shade the curve, and `Read at` reads the running total. `Read at` keeps its place across the views.

3. **A setup's axis is fixed, except where a preset changes the variable itself** (amends 0018 item 4). The 4- and 10-coin presets on `cdf-stairs` are compared, so they share `coins-binomial`'s 0 to 10 axis. First six counts rolls, not heads (1 to 15 and "16 or more", 0027's first-six axis), so no position on one axis means anything on the other. The y scales stay shared, which keeps what the scale rule protects: heights the reader compares. It is the one exception.

4. **Float densities from closed forms, and exact beta heights** (amends 0018 item 2). The float shapes 0018 item 2 left room for now exist, behind `ContinuousShape`, with `Exactness` per answer (`curveShapes.ts`).
   - The exponential is float, from closed forms only: height λe^(−λt), running total 1 − e^(−λt), and a stretch's share S(a) − S(b) with S(t) = e^(−λt). Its mean 1/λ, variance 1/λ² and peak λ are exact Fractions; the median log 2/λ is float.
   - Beta heights x^(α−1)(1 − x)^(β−1)/B(α, β) and running totals are exact for whole α, β ≥ 1 while α + β ≤ 12, built with `countFamilies.ts`'s BigInt helpers and converted to a Fraction once. The largest number in a reduced height is 687,758,524,299 and in a running total 2⁴², both under 2⁵³, and the tests convert every reachable value. Only `beta-sure` draws a running total; `beta-flips` never does, because the share below 1/2 is the next board's question.
   - Beta(31, 11) is float: 1/B(α, β) is a whole number, and the powers are multiplied out one factor at a time, which every browser rounds alike. The running total is the float binomial tail. Both are checked against the exact values to 1e-12, and the running total is exactly 0 and 1 at the ends. Its mean 31/42 and variance 341/75852 stay exact; σ is float on every preset.
   - A float share is worked out from the smaller tails at each end, because two shares near 1 cancel to 0 or less where the curve is thin.
   - Drawn heights keep 10 decimals of a percent. `Math.exp` can differ in its last digit between the build and the reader's browser, and an unrounded height then broke hydration on a curve drawn before Check. The tests render every state before Check with those functions nudged by one last digit, and nothing may change.
   - `sandShape` adapts the published sand shapes read-only, exact as before.

5. **The density lump, "more than 40 minutes."** The exponential's unbounded tail is cut at 40 minutes, and the rest is one hatched column one slot (2.5 minutes) wide, labeled ">40", whose height is its share ÷ 2.5, so its area is its chance, as every bar on the density board is share ÷ width. Its chance is written P(T > 40), with its own relation, and it is named a share, never a density; the axis title says so too ("the hatched column is the share of waits past 40 minutes"), because the column stands under "per minute". To has a last stop, "beyond 40 minutes", that adds the column to the shaded stretch. With From at 40 as well, the sentence names the column alone ("From 40 minutes on: the more-than-40 column holds ≈ 0.0183, so P(T > 40) ≈ 0.0183."), because a shaded area with no width isn't there to see. There is no "40" tick: a centered "40" would overlap the end-aligned ">40" at every width, and the lump's left edge is the 40-minute line, which the readouts and table name.

6. **The waited view** (`waitedView.ts`), the continuous twin of 0027's missed view, on `bus-memory`. Before Check, "Minutes already waited" draws the minutes gone as a dotted line at their starting heights, and the rest of the curve keeps its starting heights, so nothing rescales and the answer isn't drawn. Only after Check do the chances given the wait appear, p(t)/S(r) = λe^(−λ(t − r)), with the starting curve moved r right as a dashed starting outline. The outline is 0027's: a dashed ink stroke on a board-color casing, raised 0.125rem, so where it coincides with the curve both lines stay visible. Over the more-than-40 slot the outline is a step at the moved share's height, as 0027's outline frames its lump. It is never called a ghost, which keeps 0018 item 7's meaning.
   - The shaded stretch is the first 2.5 minutes after the wait, the board's one ochre mark; there is no From or To.
   - Once the chances given the wait show, the axis title ends "the hatched column is the share past 40 minutes, given the wait", because the column then holds that share.
   - After Check with 0 minutes waited, nothing is gone and no outline is drawn, so the board label and the first readout say "No time waited yet: this is the starting curve."

7. **Answer controls are not drawn before Check, and two new cover rules** (amends 0027 item 4). `CoverRule` gains `stage` (only the answer stage, the readouts it unlocks and their strings wait: `cdf-stairs`, `cdf-sand`) and `controls` (nothing drawn waits; only the controls that would answer the question, and their strings: `beta-flips`). `bus-wait` and `beta-sure` use `all`, `bus-memory` uses `conditional`. The change is type-only: `isCovered` is unchanged, and the compiled JavaScript of `guessGate.ts` is the same. The setups' validator accepts only the four covers a curve board draws.
   - On every gated board the presets, Heads seen and Tails seen, and the Running total stage are not drawn before Check. On `beta-flips`, for example, the count sliders would let a reader set 3 heads and 1 tail and read the answer, so they are the question's controls. `controlsFor(state)` is the one source for what the tray draws.
   - **Check is drawn with `CheckButtons` and `RefusalNote`, not with `GuessCheck`,** the piece 0027 made for a one-shot guess. The markup is the same, which the tests assert, and so are the focus moves and what is said. With `GuessCheck` in this island the bundler would split a chunk that every published DistributionBoard page loads, and each of them would make one more request than item 9 allows. A one-shot guess counts no miss, so "Show the answer" never appears. On 2026-12-29 this was measured again: the regression board has since made `GuessCheck` a file of its own, but this island's `CheckButtons` is also what keeps `guided.ts` inside the `CheckButtons` file. With `GuessCheck` here it splits off, and 28 of the 35 published pages with a board load one more file (88 to 121 bytes).
   - Where a preset after Check changes what the verdict's numbers describe, a line under the verdict says which preset the verdict was about and what this one does (0027 item 19's pattern). It shows only after Check and only off the checked preset, sits outside the paragraph focus moves to, and is not announced.

8. **Named amounts past a denominator of 10,000** (amends 0027 item 2). `chanceNumbers.ts` gains two exports and one option, and every published caller gets what it got before:
   - `namedAmountLine(value)`: after a name or an expression, "≈ 2.5500" / "about 2.5500" (a beta tallest point such as "Tallest at 2/7:"; "Variance: 31 × 11/(42² × 43) ≈ 0.0045"), and `amountLine`'s form when the denominator is small. `amountLine` keeps refusing such a value without a name;
   - `amountCell(value)`: a table cell for an amount ("1.25", "≈ 2.1094", "6"), for beta heights above 1, which `chanceTableCell` refuses as more than a chance;
   - `nearOne`, an option of the chance writers: a float chance that rounds to 1 reads "above 0.9999", the mirror of "under 0.0001", as most of the curve's area does on 30 heads 10 tails. "1.0000" would claim certainty. Without the option such a value still throws.

   Both new exports refuse a negative value.

   Float amounts that are not chances (the median, the exponential's height past 0, every Beta(31, 11) height) go through `sizeLine(floatChance(x))`, the route `sigmaLine` already takes: "Median: log 2/λ ≈ 6.9315 minutes", "≈ 0.0368 per minute", "≈ 5.9189". Every number on the new setups goes through `chanceNumbers.ts`; no module in `distributionCurve/` formats a number itself.

9. **The release line.** `scripts/fixtures/measure-distribution-entry.mjs` is extended to all eight published pages, stores the base and the measured cost of option A per page as literals, and exits non-zero past any limit below. It runs at release, after `npm run build`, beside the markup compares. Limits in JavaScript requests and gzip bytes (level 9):

   | Page | Base entry | Entry limit | Base page total | Option A total | Page total limit |
   |---|---|---|---|---|---|
   | random variables, expectation and variance, linearity (outcome mode only) | 19, 42,467 | 20, 42,967 | the entry | the entry | the entry limit |
   | binomial | 19, 42,467 | 20, 42,967 | 22, 51,799 | 24, 52,407 | 25, 52,907 |
   | probability density functions | 19, 42,467 | 20, 42,967 | 21, 50,835 | 23, 51,626 | 24, 52,126 |
   | Poisson, geometric | 19, 42,467 | 20, 42,967 | 24, 62,891 | 27, 63,756 | 28, 64,256 |
   | sums | 19, 42,467 | 20, 42,967 | 25, 57,031 | 27, 57,558 | 28, 58,058 |

   The base is the build before this change and before [0034](0034-function-curve-sigmoid-logit.md)'s, whose board shares chunks with these pages too. The entry limit is the base plus 1 request (option A's measured cost) and 500 bytes (330 measured, 170 of margin). Each page total is held at its own option A figure plus 1 request and 500 bytes: the real board imports more than the stub did, and the bundler may split one more shared chunk. Pages in the outcome mode only load no lazy board, so the entry limit holds them. Anything past a limit stops the release until it is explained, fixed or decided, and the figures are recorded here.

10. **New CSS is scoped under `.ms-dist-curve`.** Two new marked blocks in `components.css`, the main block after 0027's and a forced-colors block after 0027's forced-colors block, and every selector in both starts with the island's root class, so no new rule can reach a published board's `.ms-cols-*`, `.ms-curve-*`, `.is-lump` or `.is-look`. A test parses both blocks and fails on any unscoped selector; at release a diff script fails on any changed or removed line that existed before this change. No existing rule changes, and there are no new tokens.
    - In forced colors the dot being read takes Highlight for its fill, border and ring, while the other filled dots stay CanvasText and the hollow ones Canvas. The stairs' reading ring is a Highlight outline of `max(0.0625rem, min(3px, (p − 0.125rem − dot) / 2))`, the same budget as the normal ring, so it keeps the gap to the neighboring hollow dot at every area and scale. A flat 3 px outline would breach that gap: on First six at a 20 px default font, with the chrome scaled, the pitch is about 13.91 px and the dot 8.91 px, so a 3 px ring leaves 2.0 px against the 0.125rem (2.5 px) gap. The tallest-point dot on `beta-flips` and the ring on a curve keep the 3 px Highlight outline, since no dot sits beside them, around a smaller box, so they stay 0.75rem across.
    - The minutes gone and the starting outline are both CanvasText at the same width, with distinct dash patterns, so they stay apart in high contrast.

11. **Words settled while building,** each where the first wording would have misled or read badly:
    - The Bars view of `cdf-stairs` has its own board label, because one label for both views called the bars stairs. On First six both labels name the hatched 16-or-more column, so a screen reader user hears that it is there.
    - A step's two levels are both fractions or both powers ("from 1 − (5/6)⁵ to 1 − (5/6)⁶"), never one of each.
    - The ends of a running total read "F(0) = 0, none of the sand." and "F(4) = 1, all the sand.", since "0 of the sand" isn't English; `beta-sure` says it of the belief.
    - On `beta-flips` at 0 heads and 0 tails the label says a flat curve, not a marked tallest point, because there is none.
    - "Beta(4, 2)" never breaks after its comma: a name split over two lines is hard to read.
    - On `beta-sure` the shaded area is "the chance that the coin's chance of heads lies in it"; "the coin's value" could be heard as money.
    - The verdict on "About 1 in 2" says where that guess comes from: "1 in 2 is the chance before any flips. Three heads and one tail tip it toward heads: from 0 to 1/2 the area is 3/16 = 0.1875, about 1 in 5."
    - With the spread on, the Running total view says "the curve balances there, not this running total", because a ramp balances nowhere.
    - A stretch with no width where the curve is 0 tall says "and the curve is 0 tall there"; "although" would promise a contrast that isn't there.

12. **Heights, tables at 320 px, and the entry and island chunks are measured and recorded here**, against the release line in item 9.

## Consequences
- Heights at 375 px with the table folded, measured on a production build of the lab page (Microsoft Edge). "Tallest" is the tallest state found.

  | Setup | Opening | Tallest after Check |
  |---|---|---|
  | `cdf-stairs` | 772 px | 1,044 px (First six, Running total, on a roll; the coins' tallest is 1,021 px) |
  | `cdf-sand` | 795 px | 1,011 px (Even sand, Running total, 0 cm, after a wrong guess) |
  | `bus-wait` | 633 px (covered) | 1,529 px (spread on with the ghost and the scope line); 1,108 px right after Check |
  | `bus-memory` | 937 px; 1,034 px once any minutes are waited, before Check | 1,043 px ("Lower", 5 to 20 minutes waited); 1,021 px on the other two guesses |
  | `beta-flips` | 739 px | 832 px (1 head 5 tails, or 5 heads 1 tail) |
  | `beta-sure` | 635 px (covered) | 1,362 px (30 heads 10 tails, spread and ghost on, From and To both at 1/16) |

  None meets the 480 px guideline, as no 0018 or 0027 setup does; every row holds a control or readout the pages use.
- Table widths at 320 px, against the tray's inner width of 254, 238 and 222 px at 16, 20 and 24 px default fonts:

  | Setup | 16 px | 20 px | 24 px |
  |---|---|---|---|
  | `cdf-stairs` | fits | 276 px (First six) | 331 px (First six) |
  | `cdf-sand` | fits | 279 px (Lopsided heap, Running total) | 334 px (the same) |
  | `bus-wait` | fits | fits | 272 px |
  | `bus-memory` | 258 px | 323 px | 387 px |
  | `beta-flips` | fits | fits | fits |
  | `beta-sure` | fits | 258 px | 309 px |

  A table that doesn't fit scrolls in its box, and no table widened the page. `bus-memory` is the one setup whose table scrolls at the usual 16 px, by 4 px, once any minutes are waited. Measured on the built lab page, with the table open in every state after Check.
- Entry and page totals on the eight published DistributionBoard pages, against the release line, on a production build with both this island and 0034's (gzip level 9). These figures, and the ones below, leave out React's own client script, one more request on every page with a board.

  | Pages | Entry | Page total | Limit of the page total |
  |---|---|---|---|
  | random variables, expectation and variance, linearity of expectation | 20 requests, 42,822 bytes | 20, 42,822 | 20, 42,967 |
  | binomial distribution | the same | 24, 52,432 | 25, 52,907 |
  | density functions | the same | 23, 51,746 | 24, 52,126 |
  | Poisson distribution, waiting times | the same | 27, 64,109 | 28, 64,256 |
  | sums of random variables | the same | 27, 57,875 | 28, 58,058 |

  When this island was built, every page was within its limits: the entry had no spare request and 145 bytes left. Later boards have taken every page past them (the account below). Just before this island, with 0034's board alone added, every entry measured 20 requests and 42,692 bytes, so the one spare request was already used.
- The new island's chunk and the chunks it pulls load only on the three new pages: `DistributionCurve`'s own chunk is 24,259 bytes, and with every chunk it loads it is 21 requests and 60,165 bytes (a production build with the lab page included). It loads nothing lazily, so every setup costs the same.
- The published pages pay for sharing the formatter and the guided modules: 1 request and 355 bytes more than the base (19 requests, 42,467 bytes) on each entry, from `spokenParts.ts` and the guided modules moving into shared chunks. Nothing they run changes, the markup fixtures prove what they render, and the release line held this record's own growth.
- The 15 published setups render byte for byte what they did before this change, checked by the snapshots of 0018's and 0027's setups on every `npm run check:boards` run and by the markup fixtures whenever a shared board file changes and at release.
- Pages that use the new setups name a second island, `DistributionCurve`, instead of `DistributionBoard`.
- Running totals and the waited view are drawn by `CurveOverlay.tsx` (lines, in one SVG) and `CurveMarks.tsx` (dots, in HTML, so they stay round and forced colors can style them), both positioned from the same percent data.
- The dot sizes, the ring and the filled-dot-only steps are asserted at every area and scale 0027 checks; their look at 320 px with a 24 px default font (First six; 10 coins at 1 head; First six at roll 12), the forced-colors ring, and the reading switch on `cdf-stairs` are checked in the browser and screen reader passes.
- Known limits of the drawing, for the browser pass:
  - In Bars the lower half of the ochre dot lies on the ink bar, where ochre on ink is only 1.20:1 in dark and 2.22:1 in light. The upper half stands on the board, at 9.37:1 and 4.89:1, and it is the only round shape on the chart.
  - At 320 px the raised outline on `bus-memory` partly touches the curve where it is steepest, just after the wait; from about 3 minutes on the two read as a pair.
  - On `beta-sure`, 30 heads 10 tails, the area from 0 to 1/2 is too thin to see; only its two edges show, and the sentence gives it as ≈ 0.0007.
  - With `Read at` on 0 the ring's lower edge touches the axis's "0", and the ghost σ from No flips to 30 heads 10 tails runs 2.7% past 1, into the board's padding.
- [components.md](../design-system/components.md), [math-plots-code.md](../design-system/math-plots-code.md) and [accessibility.md](../design-system/accessibility.md) describe the new island, its stages and readings, the stairs, ramp and outlines, and the `stage` and `controls` covers.
- Until the browser pass, the drawing of the new setups is provisional, as 0018's and 0027's were.
- **What each new board added to every published page (amended 2026-12-29).** The boards share modules, and each new one makes the bundler cut the shared chunks differently, so a page can pay for a board it doesn't show. Each cell is one production build: JavaScript requests and gzip bytes (level 9), without React's client script. Where the page total differs from the entry, it follows after "total".

  | Pages | Before 0034 | After [0034](0034-function-curve-sigmoid-logit.md) and this record | After [0029](0029-vector-board-numbers-and-speech.md) | After [0032](0032-regression-board-ui.md) | After [0036](0036-function-curve-honest-forecast.md) | After [0030](0030-vector-rank.md) | After [0037](0037-improvements-to-boards-and-pages.md) |
  |---|---|---|---|---|---|---|---|
  | home, normal distribution | 11, 39,877 | 11, 39,895 | the same | 12, 40,356 | 12, 40,373 | the same | 13, 41,064 |
  | z-scores | 11, 39,877; total 17, 50,646 | 11, 39,895; total 18, 50,877 | the same | 12, 40,356; total 18, 51,037 | 12, 40,373; total 19, 51,226 | the same | 13, 41,064; total 20, 52,186 |
  | chain rule | 16, 68,744 | 17, 69,529 | 17, 69,761 | 18, 70,039 | 19, 70,247 | 20, 70,454 | 20, 70,919 |
  | derivatives | 17, 68,763 | 18, 69,644 | 18, 69,871 | 19, 70,138 | 20, 70,356 | 21, 70,574 | 21, 71,097 |
  | integrals | 17, 70,719 | 18, 71,595 | 18, 71,826 | 19, 72,090 | 20, 72,310 | 21, 72,521 | 21, 72,986 |
  | logarithms and exponentials | 19, 75,492 | 20, 76,301 | 20, 76,529 | 21, 77,023 | 22, 77,243 | 23, 77,470 | 23, 77,969 |
  | activation functions | 19, 74,110 | 20, 74,996 | 20, 75,224 | 21, 75,494 | 22, 75,725 | 23, 75,942 | 23, 76,441 |
  | vectors, dot product, linear combinations and span | 16, 67,681 | 17, 67,898 | 17, 70,416 | 18, 70,675 | 19, 70,838 | 20, 71,948 | 20, 74,426 |
  | Bayes' theorem, base rate fallacy, law of total probability, naive Bayes | 9, 42,307 | 10, 42,522 | the same | the same | the same | the same | 10, 42,636 |
  | sample spaces, probability axioms, conditional probability, independence, independence vs mutual exclusivity, Monty Hall | 11, 22,170 | 12, 22,389 | the same | the same | 13, 22,563 | the same | 13, 22,750 |
  | random variables, expectation and variance, linearity of expectation | 19, 42,467 | 20, 42,822 | the same | 20, 42,860 | 21, 43,040 | 22, 43,140 | 22, 43,257 |
  | binomial distribution | 19, 42,467; total 22, 51,799 | 20, 42,822; total 24, 52,432 | the same | 20, 42,860; total 25, 52,649 | 21, 43,040; total 26, 52,846 | 22, 43,140; total 27, 52,940 | 22, 43,257; total 27, 53,052 |
  | density functions | 19, 42,467; total 21, 50,835 | 20, 42,822; total 23, 51,746 | the same | 20, 42,860; total 24, 51,961 | 21, 43,040; total 25, 52,140 | 22, 43,140; total 26, 52,237 | 22, 43,257; total 26, 52,350 |
  | Poisson distribution, waiting times | 19, 42,467; total 24, 62,891 | 20, 42,822; total 27, 64,109 | the same | 20, 42,860; total 29, 64,417 | 21, 43,040; total 30, 64,596 | 22, 43,140; total 31, 64,738 | 22, 43,257; total 31, 64,825 |
  | sums of random variables | 19, 42,467; total 25, 57,031 | 20, 42,822; total 27, 57,875 | the same | 20, 42,860; total 29, 58,193 | 21, 43,040; total 30, 58,377 | 22, 43,140; total 31, 58,516 | 22, 43,257; total 31, 58,637 |
  | descriptive statistics, mean vs median vs mode, variance and standard deviation, standardization, box plots, outlier detection | 13, 40,558 | 15, 40,891 | the same | 16, 41,047 | 17, 41,219 | the same | 17, 41,335 |

  - 0029 added 2,518 bytes to each vector page, past its limit of 1.5 KB, and 227 to 232 bytes to each FunctionCurve page. The growth was accepted (0029).
  - 0032's column holds the finger drags as well, which are what the bell and the z board pay for. It also holds small label fixes made between the two boards, 14 to 230 bytes on the FunctionCurve pages.
  - 0036 added at most 1 request and 231 bytes, on activation functions, within its limits.
  - 0030 added 1 request and 1,110 bytes to each vector page, past its limit of 459 bytes, because two islands now share the plane, the step buttons and the label search. The growth was accepted: the route inside VectorBoard2D cost more, and the third route needed an import that only the bundler uses (0030).
  - 0037 added 2,427 bytes to each vector page, 465 to 523 bytes to each FunctionCurve page, and 1 request and 691 bytes to the home, normal distribution and z-scores pages. Every other page got at most 148 bytes more.
  - The limits of item 9 held this record's own growth, and were met. Later boards have since taken the entry (22 requests, 43,257 bytes) and every page total past them. Each later board is held by the limits in its own record, against the build before it. So `--release-line` now exits with 1 on all eight pages, by decision and not by accident.

## Alternatives considered
- **One island, with a pre-dispatch in `DistributionBoard.tsx`** that sends a separate id list to a lazy board before `boardModeOf`: pages would keep one board name, and the add-only tests allow it. Measured, it costs every published page more than a second island: +3 requests and +627 bytes on the entry with the id list in the new folder, +2 and +459 with it in `setupIds.ts`. It also edits the one file every published island loads.
- **A new mode, or a second density, count or sums registry,** inside DistributionBoard: each is closed by a frozen assert (Context).
- **Extending `DensityBoard`:** rewrites the published sand board's copy layer (units, variable, ruler) and adds a gate to a board without the shared hook; the sand page's fixture would catch every slip, but there would be many.
- **Two new islands,** one for stairs and one for curves: the running total, `Read at`, the gate, the table and the presets are the same for both, so two islands would copy them.
- **Mafs for the curves:** no handle needs dragging, every control is in the tray, and the HTML board scales by rem (0025). Mafs would add a second plot model to the DistributionBoard family.
- **A "40" tick on the bus axis:** a centered "40" overlaps the end-aligned ">40" at every width (item 5).
- **A height column in the exponential tables:** a 2.5-minute stretch's height is its share ÷ 2.5, so the column repeats the share, and a third rounded column makes the widest row wider than the tray at a 16 px font. The tallest-point readout gives the curve's height. The sand and beta tables keep their height column, because there the height is the page's point.
- **Drawing the dashed outline exactly on the curve:** after Check on `bus-memory` the two coincide, and one would hide the other. Raised 0.125rem, as 0027's outline is, they read as a pair of lines.
- **Refusing, not hiding, answer controls before Check,** as the page drafts had them: a drawn control that is the question shows the way to the answer before the reader commits, against the board-wide rule (item 7).
- **0.5rem dots at every width:** at the narrowest scaled column area, a 0.5rem dot with its ring is wider than the pitch on First six, so neighboring dots and rings overlap.
- **Dropping First six** from `cdf-stairs`: it saves the axis exception in item 3, but it is the only place a reader sees a running total that never quite reaches 1. It is built.
- **An ink dot inside an ochre ring** as the reading on the stairs, and a pale dot in Bars: the ring thins to about 1 px at 320 px with larger text, and the reading was lost (item 2).
- **Raising the release line** to keep `GuessCheck`: eight published pages would load one more file each for no change a reader could see (item 7).
