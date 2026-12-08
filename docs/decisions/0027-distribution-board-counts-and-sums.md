# 0027: DistributionBoard week 3: long-tailed counts, sums of two dice and the hats balance

Status: accepted, 2026-12-08; the drawing is provisional until its browser pass. Proposed 2026-12-01. Amends [0018](0018-distribution-families-and-density.md) items 1, 4, 6 and 7, [0012](0012-distribution-board.md), [0017](0017-table-view-fold.md) (a table box that scrolls inside the tray, item 18) and [0024](0024-focusable-scroll-boxes.md) (its script also makes that box focusable and named).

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
   - Every neutral square gets a faint inset outline in `--ms-board-axis`, the same on all 36, so the grid reads as squares before anything is marked. It is an outline, not a border, so it takes no width; the read ring and the can't-happen mark replace it.
   - A pair never breaks inside: "(2, 5)" holds a no-break space in readouts and verdicts as well as in table cells, because "(2," at the end of one line and "5)" at the start of the next reads as two things.
   - The grid sits to the left of the chart when the board is wide enough, the two top-aligned. On a narrower board the chart, or the covered panel before Check, wraps above the grid (`flex-wrap: wrap-reverse` on `.ms-pairs-body`), so the readouts and "Read the total" come right after the squares they mark: at 375 px after Check, the gap from the grid's bottom to the "Lower total" button fell from 521 to 243 px on `two-dice-sum` and from 755 to 475 px on `dice-pairings`. Only the drawing moves: the grid stays first in reading order, the chart is `aria-hidden`, and the grid holds no control, so focus order is unchanged.

7. **Table view per setup** through `ValueTable` inside the shared fold (0017), off at the start and after Reset and absent while the gate covers the chart. A cell breaks only at a named point (before "or" in "16 or more", after "under", after "can't", between pairs, before "=" in a count chain); every other space in a cell is a no-break space. Row headers are held to the same rule. Column headers are the one exception: they are short words (at most 14 characters, as row headers are) and may wrap between words, but never next to "=", "≈", a parenthesis or "|", so notation in a header can't split. Holding column headers to the named points too was weighed and dropped: "From the start" and "Given 5 missed" side by side made the `geometric-memory` table 311 px wide at a 16 px default font. The "add up to 1" sentence replaces a footer row, and rounded tables end with "Values with ≈ are rounded to 4 decimal places." A table that still can't fit scrolls inside its own box (item 18).

8. **Heights are measured and recorded here,** as in 0018, and the room left for the next DistributionBoard pages (the CDF view, the exponential and beta densities) is listed under Consequences.

9. **DistributionBoard may define a source not in EventSpace** (amends 0012). The `three-hats` source (the six ways to hand back three hats) is defined in `sources.ts`. `sources.ts` stays the only DistributionBoard module that imports EventSpace scenarios: the two-dice pairs reach the sums mode through its new `twoDiceOutcomes()`, so a pair is spelled the same on every board.

10. **Two optional outcome-mode `Setup` fields** for the hats board, both absent on every week-2 setup, so the published setups' state objects and markup are unchanged:
    - `steppers: false`: the hats board renders no stepper rows. Its values can't be edited, so the rows would be six refused controls; each outcome's X still shows on the tiles, in the mean line and in the table;
    - `wholePreset`, the preset whose balance the parts line adds up to ("Hats returned"), with the state flag `wholeBalanced`, set only when that preset is balanced and cleared by Reset.

    The hats lines keep the outcome mode's shipped rules ("1/3 ≈ 0.33", and the pencil line's "= 1.00 hats"), because they come from the unchanged `describe.ts`; the new parts line uses bare exact fractions ("1/3 + 1/3 + 1/3 = 1").

    On the hats board only, pressing a preset speaks that preset's note first (what X counts now), then the new game: otherwise a screen-reader user would never hear that X changed meaning. The published outcome setups speak exactly what they did.

11. **Mark labels at 2 places beside 4-place readouts.** The in-chart μ, σ and ghost labels keep the published marks' 2 places ("σ ≈ 1.73", "Before: σ ≈ 5.48") while every readout, table cell and announcement uses 4. The marks sit inside the chart's `aria-hidden` and only label a position; the readouts carry the value. Each reachable new mark label is checked to be no wider, by the width model, than the widest published one, "Before: σ ≈ 1.58". Whether mark labels move to 4 places is left open for the exponential page's decision.

12. **Mark labels are clamped inside their row on the new modes.** At a 320 px viewport with a 24 px default font, a centered label can run off the chart: the `geometric-memory` Die ghost "Before: σ ≈ 5.48" runs past the row's edge. Two ways were weighed: clamp the labels, or accept the overflow as a documented exception to the rule that every label stays readable at every reachable width. The clamp was chosen, because that rule admits no exception. On the count and sums modes each mark label is centered on its span and then clamped inside the row. The browser does the clamp, with a CSS `clamp()` on the label's width from the width model (`labelWidths.ts`, item 13), written in rem, because only CSS knows the row's width; a pure `markLabelBox(middlePercent, labelPx, rowPx)` in `supportAxis.ts` is the same rule in code, and the tests tie the two together through the CSS rule's text and run the pure one over every reachable label. `ChartMarks` (`chartTypes.ts`) gains an optional `placement` field, and `ColumnChart` renders a new `ClampedMarkRow.tsx` in place of the shared mark row only when it is set. The count and sums charts set it; the published charts never do. `chartMarks.tsx` and `chartMarkLayout.ts` are not edited: the published descriptive-statistics boards share them, and no fixture covers those boards. A label beside its mark serves the learner better than one cut off at the edge. The tests assert every reachable new mark label inside its row at column areas of 242, 297 and 372 px, at text scales 1, 1.25 and 1.5, and at the scaled-chrome areas below.

13. **The width model at 320 px with the rem chrome scaled.** A larger default font grows the rem chrome around the chart too (page and board padding and the 1.75rem gridline gutter, 78 px at scale 1), so the narrowest column area a reader can reach is (320 − 78s)/s px equivalent: 178.0 px at scale 1.25 and 135.3 px at 1.5. A label width model, `labelWidths.ts`, holds per-glyph upper bounds in em for tick, mark and pair-grid labels. It is a small file with no imports, kept apart from the rest of the support axis because `ColumnChart`, which the published family and density boards share, imports the clamped mark row, so their chunks carry whatever the row imports, and the row needs only the model. The tests assert that no two tick or gridline labels meet at those areas, at 242, 297 and 372 px, and at every width up to 700 px, past the last thinning query.
    - **The constants are measured glyph advances.** The first model was below the real fonts: axis digits measured 0.632 em against 0.60, and in mark labels a digit measured 0.656 em, a space 0.303 and "≈" 0.695. The constants were raised to 0.64 em for every tick glyph, and for mark glyphs to 0.66 (digit), 0.68 (letter), 0.31 (space), 0.70 (symbol) and 0.33 (punctuation). The pair grid has its own table (digit 0.64, comma 0.26), because its digits are the tabular 1 to 6.
    - Where labels would meet, the value labels nearest the lump give way through per-column-count container queries, in two ranks. With the measured constants they hide below these column areas and chart widths:

      | Axis | Rank | Column area | Chart query |
      |---|---|---|---|
      | `poisson-rate` (17 columns) | 1, the label next to the lump | 239.9 px | 16.75rem |
      | `stars-slices` (13 columns) | 1 | 183.5 px | 13.25rem |
      | geometric (16 columns) | 1 | 161.3 px | 12rem |
      | `poisson-rate` | 2, the next one in | 158.4 px | 11.75rem |

      Every hidden value stays readable through the read pair and the table.
    - **Two label boxes may leave the column area, by named amounts.** At the narrowest scaled width, `poisson-rate`'s "0" may start up to 0.18 px inside the 28 px gridline gutter; the tick row has nothing in the gutter, so nothing can meet it. On the sums axis the centered "12" may overhang the column area's right edge by up to 2.17 px below a 183.0 px area; the published 11-column family charts have the same geometry, and the overhang lands in the board's padding. Every other label box lies inside the area.
    - The 14 px column floor (`MIN_COLUMN_PX`) is checked at text scale 1, as for the published boards. At scale 1.5 with the chrome scaled, columns of about 11.9 px (17 columns) and 12.7 px (16 columns) are accepted: they stay distinct with their gaps, and every value is in the readout and the table. Dropping `poisson-rate` to 14 columns would keep the floor, but it would change the lump to "13 or more" and every string that names it.

14. **The pair grid's text is 0.75rem.** The grid sits in the board body, not the tray, and is at most 16rem wide. At a 320 px viewport the body is 270 px (the 242 px column area plus the 28 px gridline gutter), wider than the tray's 254 px (221 px at scale 1.5 with the chrome scaled), so the tests check the grid at the smaller of the tray's width and 16rem, a safe lower bound. At 0.8125rem, "2,5" overflowed its cell there; at 0.75rem, with an outline (not a border) for the read ring and the 8 border spacings counted, every cell clears its text by at least 2 px at every scale. The gridline labels are already 0.6875rem, so 0.75rem is inside the site's range.

15. **The dotted ochre stub for a zero-chance read.** `ColumnChart` hides a zero column, so a read column at an exact zero chance would show no ochre. Instead it is drawn as a dotted `--ms-attention` box at the baseline with no fill (`.is-look.is-impossible`): on `stars-slices` reading a star count that a few slices can't reach, and on `dice-pairings` reading a total that Copy or Mirror can't reach (that total has no grid cells, so the stub is the whole group). The read column stays visible on every board, and every reachable state has exactly one ochre element, except a chart the gate covers, which draws nothing.

16. **Color.** Pink μ and blue σ appear only where a board marks a mean or spread (`poisson-rate`, `geometric-memory`, `first-six` after Check, `dice-pairings` after Check, `hats-balance` after Balance it); `stars-slices` and `two-dice-sum` have none. λ, p and every other parameter stay ink. The σ ghost and the Poisson and starting outlines are dashed ink. The lump hatch and the read grid cell keep at least 3:1 against their backgrounds in both themes. No new tokens; CSS in rem, with px only for hairlines and the forced-colors `Highlight` outlines.

17. **Property tables for the Poisson and geometric pages** go through a second list, `WEEK3_DISTRIBUTIONS` in `src/data/distributions.mjs`, read by a new `propertiesFamily(id)`. `DISTRIBUTIONS` and `getDistribution` are unchanged, so their asserts keep passing ([0023](0023-page-footer-and-properties-table.md)).

18. **A count or sums table scrolls inside its own box when it can't fit** (amends 0017's "No sideways scrolling", and 0024 by extending its script). Two count tables can't fit the tray at 320 px with a 20 or 24 px default font, even with every named break taken: `stars-slices` after Check, with three columns of unbreakable "≈ 0.0461" cells, and `geometric-memory` after Check with misses. Before this, they made the whole page scroll sideways. The sums tables fit at a 16 and a 20 px font and need the box at 24 px, so they take it too (widths under Consequences).
    - `ValueTable` gains an optional `fit`, set only by the count and sums boards. It wraps the table in a box that takes the tray's width and never widens it (`contain: inline-size`), scrolls sideways inside itself, and is `position: relative` so the cells' screen-reader-only spans stay inside it. In print the box shows the whole table. Without `fit`, `ValueTable` renders exactly what it did, so the published tables are unchanged.
    - The box is focusable and named only while it overflows, by the script 0024 added for content tables, extended to these boxes. Its name comes from the table's caption. A box that fits gets no tab stop. `ValueTable` itself still holds no `tabIndex`, so 0017's rule that a fold holds no control keeps holding.
    - 0017 kept tables from scrolling because a scrolling region needs its own focus stop. This keeps that reason: the box gets one, and only while it needs one. The page itself never scrolls sideways.

19. **Readouts, in one order on every count and sums board:** the mean, the spread lines, the missed notice (below), the ghost, the tallest bar, the read line, then a closing line where the board has one. The closing line is the "More than" chance on `first-six`, the memory line on `geometric-memory` after Check (more than 5 more rolls given 5 missed, the same chance as more than 5 from the start), the gap from the Poisson chances and Le Cam's bound on `stars-slices` after Check, and the convolution line on `two-dice-sum` and `dice-pairings`. The lines that move with the read pairs sit last, nearest the tray, and the fixed tallest line sits above them.
    - The convolution line, which multiplies the two dice's chances, shows only on the Two dice pairing. On Copy and Mirror the dice are dependent, so the product of their chances is not a pair's chance, and the line would teach a false equation.
    - On `geometric-memory`, while any tries are missed, μ + σ would run past the last column, so the μ and σ marks, the spread line and the ghost are hidden, and the board says in a readout of its own that the marks show only with no misses, before and after Check. Without it the μ mark vanished with no word. It is announced when a run of moves on "Tries already missed" starts from 0 and ends above 0, so a walk along the slider doesn't repeat it, and when the spread switch is turned on with tries missed, which says why nothing appears. Check, which sets 5 missed, doesn't announce it: focus goes to the verdict ([0019](0019-normal-distribution-z-mode.md)), and the notice is on screen.
    - Where the 16-or-more column is drawn taller than the tallest single bar (on Rare, p = 1/8), the tallest-bar line adds a clause that names the hatched column as taller. Otherwise a learner sees the tallest drawn column contradict the line. Coin and Die keep their lines as they are.
    - The `dice-pairings` verdict stays about independent dice after Copy or Mirror: it answers the question the reader committed to and names its condition, and the spread lines below it give the contrast.

20. **The tray, in one order:** the dial, "Tries already missed", the guess, Check, the read pair, "More than", the spread switch, the presets, Table view. The question comes before the read pairs it unlocks. The sums boards use the same order with the controls they have.

21. **Announcements and motion.** `useGuidedBoard` gains an optional `announceDelay`, so a run of − or + presses on a read pair is said once, after its last press, as on the published boards; a refusal is said at once. Boards that don't set it behave as before. Nothing animates on the count and sums charts: a dial move, a preset or Check redraws the columns at once, without the height transition the family and density columns have when motion is allowed.

## Consequences
- Heights at 375 px with the table folded, measured on the lab page in a production build (Microsoft Edge), with the right guess picked. None meets the 480 px guideline, as no 0018 setup does; every row holds a control or readout the pages' flows use.

  | Setup | Opening | Right after Check (Balance it on `hats-balance`) | Tallest state measured |
  |---|---|---|---|
  | `stars-slices` | 902 px | 1,036 px | 1,085 px (the 4 slices preset after Check) |
  | `poisson-rate` | 901 px | no Check | 1,086 px (spread on, Two an hour with the ghost) |
  | `first-six` | 731 px (covered) | 824 px | 824 px (after Check) |
  | `geometric-memory` | 975 px | 1,169 px | 1,241 px (Rare, 5 missed) |
  | `hats-balance` | 1,105 px (pencil parked) | 1,430 px | 1,430 px (Hats returned after Balance it; Ana's hat after Balance it, with the parts line, is 1,351 px) |
  | `two-dice-sum` | 1,071 px (chart covered) | 1,082 px | 1,082 px (after Check) |
  | `dice-pairings` | 1,192 px | 1,476 px | 1,476 px (after Check, and Mirror with the ghost) |

  Each walk measured only these states: `stars-slices` opening, after Check and the three presets; `poisson-rate` opening, spread on, then Two an hour and Eight an hour with the spread on; `first-six` covered and after Check; `geometric-memory` opening, after Check and the three presets with 5 missed; `hats-balance` Hats returned and Ana's hat, each before and after Balance it; `two-dice-sum` covered and after Check; `dice-pairings` opening, after Check, Copy and Mirror. Ben's and Cy's hat and the 6, 12 and 600 slices were not measured.

  The levers, if wanted later: the convolution line on `two-dice-sum`, the "no 2" line on `hats-balance`, the memory line folded into the given line on `geometric-memory`, and the preset rows as one row.
- Tables at 320 px, the widest state each walk measured (the same states as the heights) against the tray's inner width: 254 px at a 16 px default font, 238 px at 20 px and 222 px at 24 px. A larger default font was set as `html { font-size: 125% }` and `150%`, which grows every rem as a reader's default font does.

  | Setup, widest state | Table width at 16 / 20 / 24 px | Result |
  |---|---|---|
  | `stars-slices`, after Check (60 slices at 16 px; 4, 60 and 3,600 slices alike at 20 and 24 px) | 254 / 276 / 331 px | Fits at 16 px; scrolls in its box at 20 and 24 px |
  | `poisson-rate`, opening, spread on, or Two an hour (Eight an hour is narrower: 166 / 207 px at 16 / 20 px) | 192 / 238 / 222 px | Fits |
  | `first-six`, after Check | 166 / 207 / 222 px | Fits |
  | `geometric-memory`, after Check with 5 missed | 254 / 276 / 331 px | Fits at 16 px; scrolls in its box at 20 and 24 px |
  | `hats-balance`, Hats returned or Ana's hat, before or after Balance it (all four alike) | 254 / 258 / 309 px | Fits at 16 px; at 20 px it runs past the tray's inner edge, and at 24 px, with Table view on, the page scrolls sideways (below) |
  | `two-dice-sum`, after Check | 254 / 238 / 272 px | Fits at 16 and 20 px; scrolls in its box at 24 px |
  | `dice-pairings`, opening, after Check, or Mirror (Copy is narrower: 181 / 227 px at 16 / 20 px) | 254 / 238 / 272 px | Fits at 16 and 20 px; scrolls in its box at 24 px |

  Every box that scrolled was a tab stop named from its caption ("Chances of each star count with 3,600 slices, scrolls sideways", "The 11 totals of two dice, scrolls sideways"), and the page stayed 320 px wide on every count and sums board.
- The `hats-balance` table is the outcome mode's table, which has no fitting box, and it is wider than `candy-balance`'s (309 px against 227 px at 24 px). At a 24 px default font with Table view on, the table runs past the tray and the page grows to 334 px, so it scrolls sideways; with the table folded the page stays 320 px wide, and `candy-balance` stays 320 px either way. Item 18's box covers only the count and sums tables, so until the browser pass settles a fix, this is the one new board state that makes the page scroll sideways.
- Chrome at 320 px with a larger default font, against the model's 78s px around the column area and 66s px around the tray (screen pixels, so 320 − 78s and 320 − 66s):

  | Default font | Column area, measured | Model | Tray inner width, measured | Model |
  |---|---|---|---|---|
  | 20 px (s = 1.25) | 223 px | 222.5 px | 238 px | 237.5 px |
  | 24 px (s = 1.5) | 204 px | 203 px | 222 px | 221 px |

  The model is at most 1 px narrower than the page, so the label asserts it drives stay on the safe side.
- The column floor at the scaled chrome: the 14 px floor holds at text scale 1 (242 px over 17 columns is 14.2 px on `poisson-rate`). At scale 1.5 with the chrome scaled the columns measure 12.0 px on `poisson-rate` (204 px over 17) and 12.75 px on the geometric setups (204 px over 16), each bar 6 and 6.75 px beside its 6 px gap, against the model's 11.9 and 12.7 px. Accepted under item 13.
- Entry-chunk growth on the four published DistributionBoard pages (random variables and distributions, expectation and variance, the binomial distribution, probability density functions), as the gzip size (level 9) of the island's chunk and every chunk it imports statically, from production builds before and after this change. Each page loads one island chunk, so the figure is the same on all four: 39,367 bytes before, 42,269 after, +2,902 bytes (2.8 KB), inside the 2 to 3 KB estimate. The hats record, the two `React.lazy` imports and the new id lists ride with the static `OutcomeBoard`. The lazy chunks grew too, because the chunk `ColumnChart` shares now holds the clamped mark row and its width model, and the read pair became a chunk of its own, shared with the new modes: the family chunk from 8,222 to 9,242 bytes (+1,020; it was 9,915 before the width model moved into `labelWidths.ts`) and the density chunk from 7,466 to 8,276 (+810). In all, the binomial page loads 51,511 bytes (+3,922) and the density page 50,545 (+3,712).
- The eight published setups render byte for byte what they did before this change, checked by the snapshot on every `npm run check:boards` run and by the markup fixtures whenever a shared board file changes and at release.
- A new number on a count or sums setup goes through `chanceNumbers.ts`; no new describe or chart file formats a number itself.
- The dashed outline is checked for steps at least as tall as their bar. Where a step is shorter than its bar (`stars-slices`, where the Poisson chance is below the binomial one), the browser pass checks it on a pinned state.
- The label width model was corrected once already, after the glyphs were measured in the browser (item 13). If a real glyph is ever found wider than its constant, the constant is raised and the thresholds, the container queries and every setup's spacing asserts move with it in one change.
- The pair grid at 1.5 with a 24 px default font, the lump hatch under forced colors, the clamped mark labels and print are checked in the browser pass. The NVDA pass checks "e to the minus 3" and "the quantity …, all to the power".
- A count or sums table box that scrolls is a tab stop only while it overflows; Safari, which doesn't make scroll boxes focusable on its own, gets it from the script, and without JavaScript the box still scrolls but isn't focusable, as with 0024's boxes.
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
- **Centered mark labels left to run off the row** at the narrowest scaled widths, as a documented exception: no code, but a learner at a large text size would see "Before: σ ≈ 5.48" cut at the chart's edge, and the rule that labels stay readable at every reachable width has no exceptions. The clamp (item 12) costs one small component.
- **Editing the shared mark row to clamp everywhere:** simpler, but it would move labels on the published descriptive-statistics boards, which no fixture here covers.
- **A table box that scrolls with no tab stop:** Chromium and Firefox make such a box focusable on their own, but Safari doesn't, and the box would still be unnamed. 0024 rejected the same for content tables.
- **Hiding the tallest line on Rare** instead of naming the taller hatched column: the line is right on Coin and Die, and on Rare the long tail is the point of the preset.
