# 0035: DistributionBoard batch 3: a second island for running totals, the exponential wait and beta curves

Status: proposed, 2026-12-22. Amends [0018](0018-distribution-families-and-density.md) items 2 and 4, and [0027](0027-distribution-board-counts-and-sums.md) items 2 and 4 and its Consequences note on the room left for the next DistributionBoard pages.

## Context
Three batch-3 probability pages need DistributionBoard's charts: PMF vs PDF vs CDF, the exponential distribution and memorylessness, and the beta distribution for unknown chances. They need a running total (the CDF) drawn as stairs for a discrete variable and as a ramp for a density, read at a value or back from a chance; a wait for a bus over 40 minutes with a column for "more than 40 minutes"; a view of minutes already waited; and beta curves whose shape follows the heads and tails seen. Fifteen setups are published on DistributionBoard across eight pages, so none of this may change a byte of what they render.

0027 expected the next pages to join DistributionBoard itself: its Consequences say "the count and sums id lists take new ids without touching published registries". (Its other expectation, that "the cover rule takes new kinds", still holds; item 7 uses it.) The add-only asserts in `scripts/check-boards.mjs`, 0027's own among them, close every route through DistributionBoard's registry and its folder:

| Route | Closed by |
|---|---|
| A new mode (for example `curve`) | the run of modes over every setup id is pinned to outcomes, family, density, outcomes, count, sums, so any new mode adds a run |
| A second density registry | the same run, unless it sits right after the density run; and the first nine ids are pinned to end at `hats-balance`, so nothing can sit there |
| A new setup in the count or sums list | `COUNT_SETUP_IDS` and `SUM_SETUP_IDS` are deep-equal to the batch-2 ids |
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
   | `DistributionBoard` (unchanged) | the 15 published setups | week 2 and batch 2 |
   | **`DistributionCurve`** (new) | **`cdf-stairs`**, **`cdf-sand`** | PMF vs PDF vs CDF |
   | | **`bus-wait`**, **`bus-memory`** | the exponential distribution |
   | | **`beta-flips`**, **`beta-sure`** | the beta distribution |

   - One board, `distributionCurve/CurveBoard.tsx`, draws a distribution over an axis of stops, as bars or a curve and as its running total. A setup's axis is `discrete` (`cdf-stairs`: whole values, bars and stairs) or `continuous` (the other five: a density curve and a ramp). Pages write `<DistributionCurve client:visible setup="…" />` inside `<div class="not-content">`. This follows FunctionCurve's precedent ([0026](0026-function-curve-float-curves.md) item 1): one island per family of setups, and the page names the island it uses.
   - `src/components/react/DistributionCurve.tsx` renders `CurveBoard` and nothing else; the board is a static import, since no published page loads this island. `curveSetupIds.ts` holds `CURVE_SETUP_IDS` and `assertCurveSetupId`, which throws on an unknown id and is `CurveBoard`'s first statement. The tests assert that the curve ids and every DistributionBoard id are disjoint, and that `boardModeOf` throws its "unknown setup" message for each curve id, so a page that writes the wrong island fails at build.
   - The new folder doesn't import `sharedState.ts`, which pulls in the outcome registry, its sources and EventSpace's scenarios for nothing. Its two small helpers (`withChanges`, `presetById`) are written again in `curveState.ts`, and `MAX_PRESETS` (4) again as a named constant that an assert ties to the original. This duplication is deliberate: moving them would need a new file in `distributionBoard/` or an edit to a module the batch-2 boards load.
   - The new folder imports the pure modules and components of `distributionBoard/` and `guided/` read-only: `chanceNumbers.ts`, `spokenParts.ts`, `guessGate.ts`, `supportAxis.ts`, `labelWidths.ts`, `columnAxis.ts`, `ColumnChart.tsx` (with its overlay slot and the clamped mark row), `ValueTable.tsx` (with `fit`), `ReadPair.tsx`, `families.ts`, `countFamilies.ts` and `density.ts`.
   - **The published boards are frozen and proven so.** `DistributionBoard.tsx` and `OutcomeBoard.tsx` are not edited, and no file in `distributionBoard/` changes except the two additive hooks in items 7 and 8. Both hooks load with the batch-2 boards, which no markup fixture covered, so before any source change a golden snapshot of every reachable state of the seven batch-2 setups and the markup of their islands are stored beside the week-2 fixtures (0027 item 1). The fixtures are never regenerated.
   - 0027's Consequences sentence that "the count and sums id lists take new ids without touching published registries" doesn't hold, because the tests deep-equal both lists. Read it as: new setups need a registry of their own outside these lists.

2. **The Running total stage.** On `cdf-stairs`, `cdf-sand` and `beta-sure`, "Show as" gains Running total after Check.
   - For a discrete variable it draws stairs: ink treads at each running total, spanning the full width at 0 and 1, dotted ink risers, a filled dot at the top of each jump and a hollow dot at the bottom. For a density it draws a ramp through the running total.
   - The dots are HTML, sized in rem and capped by the column pitch p = (100cqi − var(--ms-cols-gutter)) / columns, because the filled dot at k and the hollow dot at k + 1 sit at the same height one pitch apart. The dot is `min(0.5rem, p − 0.25rem)`, its border `max(0.0625rem, min(0.125rem, …))`, and the reading ring an outline on the dot of `max(0.0625rem, min(0.125rem, (p − 0.125rem − dot) / 2))`, leaving a 0.125rem gap. The floors are in rem because the tests hold `components.css` to a fixed list of px values. The narrowest case, First six at text scale 1.5 with the chrome scaled, has a 12.69 px pitch, a 6.69 px dot, a 1.50 px ring and a 3.00 px gap.
   - A step too short for both dots, with their rings and the gap, draws the filled dot only, the step's top, which "at most" includes, and the board label says "Very small steps show only the filled dot." The readouts still give both levels ("from 5/16 to 11/16").
   - There is one ochre reading: `Read at` (a vertical guide at x) or `Read back from a chance` (a horizontal guide at u), ending where it meets the stairs or the ramp. Only the last-used reading is drawn and read out. A ring marks a dot only where `Read at` sits on a whole value; everywhere else (mid-tread, the plot's ends, every Read back, the lump's edge) the guide's own end is the mark, and the dots draw above the guide.
   - On First six, the lump is the last riser: the "16 or more" slot filled from F(15) up to 1, so the climb visibly never reaches 1 inside the axis.

3. **A setup's axis is fixed, except where a preset changes the variable itself** (amends 0018 item 4). The 4- and 10-coin presets on `cdf-stairs` are compared, so they share `coins-binomial`'s 0 to 10 axis. First six counts rolls, not heads (1 to 15 and "16 or more", 0027's first-six axis), so no position on one axis means anything on the other. The y scales stay shared, which keeps what the scale rule protects: heights the reader compares. It is the one exception.

4. **Float densities from closed forms, and exact beta heights** (amends 0018 item 2). The float shapes 0018 item 2 left room for now exist, behind `ContinuousShape`, with `Exactness` per answer (`curveShapes.ts`).
   - The exponential is float, from closed forms only: height λe^(−λt), running total 1 − e^(−λt), and a stretch's share S(a) − S(b) with S(t) = e^(−λt). Its mean 1/λ, variance 1/λ² and peak λ are exact Fractions; the median log 2/λ is float.
   - Beta heights x^(α−1)(1 − x)^(β−1)/B(α, β) are exact for whole α, β ≥ 1 while α + β ≤ 12, built with `countFamilies.ts`'s BigInt helpers and converted to a Fraction once; the largest reduced numerator or denominator any `beta-flips` state reaches is 2⁴², under 2⁵³, and the tests convert every reachable value. Running totals are exact only where α + β ≤ 6 (two of `beta-sure`'s presets); `beta-flips` never draws one.
   - Beta(31, 11) is float: heights through logs of factorials, the running total as the float binomial tail, checked against the exact value to 1e-12. Its mean 31/42 and variance 341/75852 stay exact; σ is float on every preset.
   - `sandShape` adapts the published sand shapes read-only, exact as before.

5. **The density lump, "more than 40 minutes."** The exponential's unbounded tail is cut at 40 minutes, and the rest is one hatched column one slot (2.5 minutes) wide, labeled ">40", whose height is its share ÷ 2.5, so its area is its chance, as every bar on the density board is share ÷ width. Its chance is written P(T > 40), with its own relation, and it is named a share, never a density. There is no "40" tick: a centered "40" would overlap the end-aligned ">40" at every width, and the lump's left edge is the 40-minute line, which the readouts and table name.

6. **The waited view** (`waitedView.ts`), the continuous twin of 0027's missed view, on `bus-memory`. Before Check, "Minutes already waited" draws the minutes gone as a dotted line at their starting heights, and the rest of the curve keeps its starting heights, so nothing rescales and the answer isn't drawn. Only after Check do the chances given the wait appear, p(t)/S(r) = λe^(−λ(t − r)), with the starting curve moved r right as a dashed starting outline. The outline is 0027's: a dashed ink stroke on a board-color casing, raised 0.125rem, so where it coincides with the curve both lines stay visible. It is never called a ghost, which keeps 0018 item 7's meaning.

7. **Answer controls are not drawn before Check, and two new cover rules** (amends 0027 item 4). `CoverRule` gains `stage` (only the answer stage, the readouts it unlocks and their strings wait: `cdf-stairs`, `cdf-sand`) and `controls` (nothing drawn waits; only the controls that would answer the question, and their strings: `beta-flips`). `bus-wait` and `beta-sure` use `all`, `bus-memory` uses `conditional`. The change is type-only: `isCovered` is unchanged, and the compiled JavaScript of `guessGate.ts` is the same.
   - On every gated board the presets, Heads seen and Tails seen, and the Running total stage are not drawn before Check. On `beta-flips`, for example, the count sliders would let a reader set 3 heads and 1 tail and read the answer, so they are the question's controls. `controlsFor(state)` is the one source for what the tray draws.
   - Where a preset after Check changes what the verdict's numbers describe, a line under the verdict says which preset the verdict was about and what this one does (0027 item 19's pattern). It shows only after Check and only off the checked preset, sits outside the paragraph focus moves to, and is not announced.

8. **Named amounts past a denominator of 10,000** (amends 0027 item 2). `chanceNumbers.ts` gains two exports and nothing in it moves:
   - `namedAmountLine(value)`: after a name or an expression, "≈ 2.5500" / "about 2.5500" (a beta tallest point such as "Tallest at 2/7:"; "Variance: 31 × 11/(42² × 43) ≈ 0.0045"), and `amountLine`'s form when the denominator is small. `amountLine` keeps refusing such a value without a name;
   - `amountCell(value)`: a table cell for an amount ("1.25", "≈ 2.1094", "6"), for beta heights above 1, which `chanceTableCell` refuses as more than a chance.

   Float amounts that are not chances (the median, the exponential's height past 0, every Beta(31, 11) height) go through `sizeLine(floatChance(x))`, the route `sigmaLine` already takes: "Median: log 2/λ ≈ 6.9315 minutes", "≈ 0.0368 per minute", "≈ 5.9189". Every number on the new setups goes through `chanceNumbers.ts`; no module in `distributionCurve/` formats a number itself.

9. **The release line.** `scripts/fixtures/measure-distribution-entry.mjs` is extended to all eight published pages, stores the base and the measured cost of option A per page as literals, and exits non-zero past any limit below. It runs at release, after `npm run build`, beside the markup compares. Limits in JavaScript requests and gzip bytes (level 9):

   | Page | Base entry | Entry limit | Base page total | Option A total | Page total limit |
   |---|---|---|---|---|---|
   | random variables, expectation and variance, linearity (outcome mode only) | 19, 42,467 | 20, 42,967 | the entry | the entry | the entry limit |
   | binomial | 19, 42,467 | 20, 42,967 | 22, 51,799 | 24, 52,407 | 25, 52,907 |
   | probability density functions | 19, 42,467 | 20, 42,967 | 21, 50,835 | 23, 51,626 | 24, 52,126 |
   | Poisson, geometric | 19, 42,467 | 20, 42,967 | 24, 62,891 | 27, 63,756 | 28, 64,256 |
   | sums | 19, 42,467 | 20, 42,967 | 25, 57,031 | 27, 57,558 | 28, 58,058 |

   The entry limit is the base plus 1 request (option A's measured cost) and 500 bytes (330 measured, 170 of margin). Each page total is held at its own option A figure plus 1 request and 500 bytes: the real board imports more than the stub did, and the bundler may split one more shared chunk. Pages in the outcome mode only load no lazy board, so the entry limit holds them. Anything past a limit stops the release until it is explained, fixed or decided, and the figures are recorded here.

10. **New CSS is scoped under `.ms-dist-curve`.** Two new marked blocks in `components.css`, the main block after 0027's and a forced-colors block after 0027's forced-colors block, and every selector in both starts with the island's root class, so no new rule can reach a published board's `.ms-cols-*`, `.ms-curve-*`, `.is-lump` or `.is-look`. A test parses both blocks and fails on any unscoped selector; at release a diff script fails on any changed or removed line that existed before this change. No existing rule changes, and there are no new tokens.
    - In forced colors the stairs' reading ring is a Highlight outline of `max(0.0625rem, min(3px, (p − 0.125rem − dot) / 2))`, the same budget as the normal ring, so it keeps the gap to the neighboring hollow dot at every area and scale. A flat 3 px outline would breach that gap: on First six at a 20 px default font, with the chrome scaled, the pitch is about 13.91 px and the dot 8.91 px, so a 3 px ring leaves 2.0 px against the 0.125rem (2.5 px) gap. The tallest-point dot on `beta-flips` and a ring on a curve keep the 3 px Highlight outline, since no dot sits beside them.
    - The minutes gone and the starting outline are both CanvasText at the same width, with distinct dash patterns, so they stay apart in high contrast.

11. **Heights, tables at 320 px, and the entry and island chunks are measured and recorded here**, against the release line in item 9.

## Consequences
- Heights at 375 px with the table folded: measured in the browser pass.
- Table widths at 320 px with 16, 20 and 24 px default fonts: measured in the browser pass.
- Entry and page totals on the eight published DistributionBoard pages, against the release line: measured at release. The new island's chunk and the shared chunks it pulls load only on the three new pages; their sizes are measured in the browser pass.
- The published pages pay for sharing the formatter: about one request and 330 bytes on each entry, from `spokenParts.ts` and the guided modules moving into shared chunks. Nothing they run changes, the week-2 and batch-2 markup fixtures prove what they render, and the release line stops a larger growth.
- The 15 published setups render byte for byte what they did before this change, checked by the week-2 and batch-2 snapshots on every `npm run check:boards` run and by the markup fixtures whenever a shared board file changes and at release.
- Pages that use the new setups name a second island, `DistributionCurve`, instead of `DistributionBoard`.
- Running totals and the waited view are drawn by `CurveOverlay.tsx` (lines, in one SVG) and `CurveMarks.tsx` (dots, in HTML, so they stay round and forced colors can style them), both positioned from the same percent data.
- The dot sizes, the ring and the closed-dot-only steps are asserted at every area and scale 0027 checks; their look at 320 px with a 24 px default font (First six; 10 coins at 1 head; First six at roll 12), the forced-colors ring, and the reading switch on `cdf-stairs` are checked in the browser and screen reader passes.
- [components.md](../design-system/components.md), [math-plots-code.md](../design-system/math-plots-code.md) and [accessibility.md](../design-system/accessibility.md) describe the new island, its stages and readings, the stairs, ramp and outlines, and the `stage` and `controls` covers.
- Until the browser pass, the drawing of the new setups is provisional, as 0018's and 0027's were.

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
- **Dropping First six** from `cdf-stairs`: it saves about 0.6 board-day and the axis exception in item 3, but the page's lump as the last riser and a climb that never reaches 1 would stay prose. It is built, and it is the first thing cut if the batch runs late.
