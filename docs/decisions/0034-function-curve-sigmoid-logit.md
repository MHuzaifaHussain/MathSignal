# 0034: FunctionCurve: the sigmoid-logit setup, read by a probability

Status: accepted, 2026-12-25, except the drawing, which is provisional until its browser pass. Proposed 2026-12-22. Amends [0026](0026-function-curve-float-curves.md) items 1, 3, 7, 8 and 9, and its Consequences line that a new setup in an existing family adds setup parameters, not reducer fields. Amended by [0036](0036-function-curve-honest-forecast.md) (proposed).

## Context
The sigmoid and logits page asks "how steep is the sigmoid at 0.75?" and then turns the same point three ways: the tangent there, the logit (p across, z up, the sigmoid's inverse), and the log loss for an outcome y. Its board, `sigmoid-logit`, reads sigmoid(z) at a probability the reader picks from a ladder of nine exact values (1/100, 1/10, 1/5, 1/4, 1/2, 3/4, 4/5, 9/10, 99/100), so the point sits at z = logit(p), a float everywhere except p = 1/2. The page was drafted for `<FunctionCurve setup="sigmoid-logit">` in the ruler family.

That family can't take it:
- **The point is off the ruler family's grid.** Its point is `xIndex / 2`, a Fraction, and `curveRuler(f, a, h)` takes a Fraction start. Carrying a float start through `state.ts`, `model.ts` and `FunctionCurve.tsx` would change the published island that runs `ruler-to-tangent`, `corner`, `exp-slope` and `activation-slopes`, whose wiring 0026 item 1 keeps as it is.
- **The state needs new fields:** an outcome y and four stages, two of them on other planes (Logit, with p across; Loss, a curve picked by y). 0026's Consequences say a new setup in an existing family adds setup parameters, not reducer fields. This one needs fields, so by that rule it is a family.
- **The frozen asserts point the same way.** The add-only tests in `scripts/check-boards.mjs` deep-equal `SETUP_FAMILIES`' keys, `ISLAND_OF`, the ten curves of `FLOAT_CATALOG`, and the files on disk in `functionCurve/` and `functionCurveJar/`. A new setup can't enter those registries or folders without breaking them.

The board-wide rules win over the page flow, as in 0020 and 0026: one ochre element per plane; controls that are the question not rendered before Check; commit before reveal, checked by a scan; a tray control as the keyboard path for every handle; the shared guided modules ([0013](0013-shared-board-modules.md)); Table view ([0017](0017-table-view-fold.md)); `useBoardScale` and base-size label layout ([0025](0025-large-screen-scaling.md)); no pink or blue; and the sigmoid is "sigmoid(z)", never σ.

The record takes number 0034 although 0029 to 0033 are free: those numbers are reserved for boards already planned (a NormBall board, VectorBoard2D cosine and distance, a sampling board, the LinearRegressionX UI, and the board API remainder), and pages already in planning cite 0029, 0030 and 0032, so taking one here would renumber live references.

## Decision
1. **A sixth island and family, `FunctionCurveLogit` / `logit`** (amends 0026 item 1). One setup, `sigmoid-logit`, with its modules in a new folder, `src/components/react/functionCurveLogit/`, as the jar's are: `logitSetups.ts`, `logitModel.ts`, `logitState.ts`, `logitDescribe.ts`, `logitMarks.ts`, and the island, which only wires them through `guided/useGuidedBoard.ts`.

   | Island | Family | Setups |
   |---|---|---|
   | `FunctionCurve`, `FunctionCurveChain`, `FunctionCurveArea`, `FunctionCurveLayers`, `FunctionCurveJar` | rulers, chain, area, layers, jar (0026, unchanged) | the nine published setups |
   | **`FunctionCurveLogit`** (new) | **logit** | **`sigmoid-logit`** |

   - It draws through the shared kit: `DrawnPlane`, `numbers.ts`, `curveTable.ts`, `CurveTables.tsx`, `rulerText.ts`'s sentence parts, and `marks.ts`'s `rulerShapeMarks` and `tangentShape`.
   - A second setup registry beside the frozen one: `LOGIT_SETUP_FAMILIES` and `LOGIT_ISLAND_OF` sit next to `SETUP_FAMILIES` and `ISLAND_OF`, which stay exactly as they are. Only `assertSetupFamily`'s `family` parameter widens; it looks in both registries, so `FunctionCurve` given `sigmoid-logit` says the setup "belongs to FunctionCurveLogit", and its existing messages are unchanged.
   - The island is its own `client:visible` entry, so the published FunctionCurve pages never load its code. They do load the shared modules it grows (Consequences).
   - A point at a float z keyed by an exact p, an outcome and two more planes are why it is a family; the second registry and a second curve record (item 3) keep the published registries as they are.
   - The island passes `announceDelay: () => 0` to `useGuidedBoard`. There is no wait, but setting it empties the live region when focus moves to the verdict, so a "Not yet: …" from an earlier Check never stays behind to be found by browsing. The published islands don't pass it and are unchanged.

2. **Exactness keyed by a probability grid.** 0026's number rules hold unchanged, and this setup adds one. The grid position is p, an exact Fraction on the nine-value ladder, printed as a position and never rounded. z is a value derived from p: exact (0) only at p = 1/2, otherwise a float printed with "≈". The values the page teaches are exact functions of p, computed as Fractions from it and never read back from a float: the height p, the sigmoid's slope p(1 − p), the logit's slope 1/(p(1 − p)), the loss slope p − y, the odds a to b, and the factors in "0.75 × 0.25". Everything measured on the plane is a float: z, ruler ends, rises, ruler slopes, misses, logits and losses. So "slope 0.1875" is exact although its point is at z ≈ 1.0986, and "1.0000" can't stand in for an exact value.
   - `zOf(p)` is written `Math.log(a) − Math.log(b)` from the reduced odds a to b, so z(1 − p) is exactly −z(p) to the bit and a mirror pair always prints as one. The Logit line and table print the same number, asserted bitwise.
   - The slope of the logit throws outside 0 < p < 1, as its value does, so a wrong p fails loudly.
   - The tests assert the kind (exact or float) of every named number over every state.

3. **Three curves in the float catalog, as a second record** (amends 0026 items 3 and 8). `floatCurves.ts` gains `LOGIT_FAMILY_CURVES` beside `FLOAT_CATALOG`, which keeps its ten curves; `floatCurveOf(id)` looks in both. They take three of the ids 0026 item 8 reserved:

   | Id | Curve | Variable, domain | Name, visible / spoken |
   |---|---|---|---|
   | `logit` | log(p/(1 − p)); throws outside 0 < p < 1 | p, 0 < p < 1 | "logit(p)" / "logit of p" |
   | `bce-positive` | −log sigmoid(z) = softplus(−z), computed stably | z, all | "−log sigmoid(z)" / "minus log sigmoid of z" |
   | `bce-negative` | −log(1 − sigmoid(z)) = softplus(z), computed stably | z, all | "−log(1 − sigmoid(z))" / "minus log of 1 minus sigmoid of z" |

   - `FloatFunction` becomes generic over its id, so every existing use keeps the narrow `FloatCurveId` with no edit. `variable` becomes `'x' | 'p' | 'z'`, and `domain` gains an optional `below`, the interval 0026 item 8 deferred until the logit needed it, checked as `above` is.
   - `validateFloatFunction` takes an optional slope-check step (default 1e-5, as before). The logit needs 1e-7: at p = 0.01 its third derivative is about 2 × 10⁶, so the centered difference with step 1e-5 is off by 3.3e-5 and a correct slope would fail; with 1e-7 the worst error over the nine p is 4.7e-8. The tolerance can't become relative instead, because `pow2` at 20 must keep failing its absolute check, as a frozen test requires.
   - The domain-error message "has no value at x = " stays literal for the curves in x, which a frozen test counts. The p and z curves get a separate `variableDomainError` that writes their variable, so "logit has no value at p = 1" is spelled once.
   - The setup's validator (`logitSetups.ts`, at import) runs `validateFloatFunction` on the three curves and checks at every grid p that the catalog's sigmoid, logit and both losses agree with `logitModel.ts` within 1e-12, value and slope, so the drawing and the readouts never disagree while every printed number has one source. It runs there and not in `floatCurves.ts`, so no other island's page pays for it.

4. **The four stages, their views, and the question.** Ruler, Tangent, Logit and Loss, opening on Ruler; the last three wait for Check.
   - Before Check the point is fixed at p = 0.75 (z ≈ 1.0986), h runs over ±1, ±0.5 and ±0.25, and the guess slider, "Your slope where sigmoid(z) = 0.75", runs from 0 to 0.5 in sixteenths. 0.25, the expected wrong answer, is a stop with its own miss line, and the answer 3/16 = 0.1875 is the only stop strictly between the slopes of the ±0.25 rulers (computed, not trusted). Check retries; after two misses the answer is shown and sets the guess to 0.1875.
   - Before Check, Probability p, Show as, Outcome and the shorter rulers are not rendered. A scan over every state before Check (324 combinations of ruler, guess, misses and table, each with and without the miss on show) checks every visible and spoken string, value text, table cell, plane label and announcement for words and numbers that would give the answer or the later stages away.
   - A miss stays on show until a value changes. Setting a slider to the value it already has changes nothing, so the miss, which still describes the guess, stays.
   - Views: Ruler and Tangent z [−6, 6] × [−0.25, 1.25], so every ruler end of every (p, h) is on the plane; Logit p [−0.2, 1.1] × [−5.25, 5.25]; Loss z [−6, 6] × [−0.75, 6.5]. Every plane is square in pixels, capped at 25rem. The loss never goes below 0; its view starts at −0.75, not the −0.5 first planned, because at −0.5 the z numbers were cut off on a 270 px plane.
   - The logit is drawn between p = sigmoid(−6.25) and sigmoid(6.25), one unit past the bottom and top of its view, because it has no value at 0 or 1; it leaves both edges as a steep line.
   - h and the outcome survive every stage change and point move. After Check the point is dragged or set with the Probability p slider; the drag snaps to the nearest grid p, measured by p on Logit and by z on the other three planes, and to the lower one on a tie.
   - Under the verdict, a scope line says what the verdict was about once the board shows another point or another curve ("That verdict is for the slope of sigmoid(z) where it equals 0.75; this plane shows logit(p)."). It is shown, not announced.

5. **One ochre element per plane; no pink or blue; family-drawn axis numbers** (extends 0026 item 9). The ruler is ochre on Ruler, the tangent on Tangent, Logit and Loss; everything else is ink.
   - `PlaneView` gains an optional `numbered`, read by `labelLayout.gridNumbers`. The Logit plane sets it empty, so Mafs numbers nothing there, and the family draws its own: −4, −2 and 2 left of the y-axis, 0.25 above the p-axis, 0.75 and 1 below it. 0.5 stays unnumbered, because the logit crosses the p-axis through that spot at every size.
   - The family's numbers are 15 px labels marked with a new optional `MarkLabel.ownSideOnly`: each is placed on its own side, at 0, 10 or 20 px out, and left out only when no spot on its own side is clear; it is never moved to another side. A spot is blocked by whatever the label layout would collide with: the curve, the ochre tangent and its word, the legs, the point's dot or its 15 px handle ring, and labels placed before it. The logit curve itself blocks none of the numbers. Over every reachable Logit state at 270, 325 and 400 px:
     - left out: "−4" at p = 0.1 (270 and 400 px), at 0.75 (270 px) and at 0.8 (every size); "−2" at 0.5 (270 px);
     - placed one farther step out on their own side: "−4" at 0.01 (blocked by the point's ring, not the tangent) and at 0.1 (325 px, at the 20 px step); "−2" at 0.5 (325 and 400 px, at the 20 px step); "0.25" at 0.1; "0.75" at 0.9.
   - Every Logit state keeps at least two logit numbers (two in 7 of the 27 states, three in the other 20) and all three p numbers. At 270 px the farther step is 10 px; the 20 px step occurs only at 325 and 400 px. The tests assert these lists from the label layout's own output.
   - On the sigmoid plane the family numbers its 1, the asymptote the page teaches, as a required label left of the y-axis. At p = 0.99 and 270 px it takes the 10 px farther step to clear the tangent.
   - `tangentShape` takes an optional `step` and `side`, so the tangent's word stays on the Logit plane, which is 1.3 units wide; with both left out every expression is as before. The word sits toward the middle of the plane: right of the point for p up to 0.5, left of it above.
   - **The point's label.** On Ruler and Tangent it is the pair "(≈ 1.0986, 0.75)". Where z is within 1.5 of the y-axis (p from 0.2 to 0.8, except 0.5, which is on it) the pair sits just past the axis, level with the point, because beside the point it took the room of the ruler's words. On Logit it is "(0.75, ≈ 1.0986)". **On Loss it is the loss alone ("≈ 0.2877"),** 0.2 above the point: the pair first planned is about 164 px wide and gave way at ordinary phone sizes, and the first readout line gives z. The upright axis is named "loss", so the number can't be read as z.
   - The rise label may also sit past the ruler's end, and "z" sits under its axis on Ruler and Tangent, where a nearly flat tangent runs just above the axis.
   - In the states the page walks through, nothing but the Logit numbers listed above gives way at 325 or 400 px. At 270 px the drops are the rise at p = 0.75 (h = 1 and 0.5), the point's pair on Tangent at p = 0.9 and 0.99, and the word "tangent" on Loss at p = 0.99 with y = 1; a readout line says each.
   - **An optional label wider than its plane is left out.** On a 188 px wide page, a phone at 200% zoom, a plane is 138 px and "(≈ −4.5951, 0.01)" is wider than it. The layout used to throw there, which removed the whole board. Four published boards had the same fault after Check: `doubling-jar`, `exp-slope`, `activation-slopes` and `chain-of-rulers`. The two boards on the derivatives page, `ruler-to-tangent` and `corner`, had it too, on the label path they keep from [0020](0020-function-curve-board.md): larger text makes a plane narrower at the base size, 111 px on a 320 px page with a 32 px default font, and there "slope −0.5 line" is wider than the plane. The change is in the shared `labelLayout.ts` and `model.ts`, and touches only calls that threw before: over every state of the ten setups at 31 plane sizes, no layout that worked has changed. A readout says every number of a label left out.
     - A required label still throws, except on `doubling-jar`, whose readouts repeat its axis names: there one wider than the plane is left out too (`wordsRepeatLabels` on the drawing). Before that, "doublings" removed the board on a 76 px plane (a 188 px page with a 24 px default font), and "night" removed it as it opened on a 45 px one (a 32 px font). Where a Log scale gridline label is left out, a readout line names it: "The board is too narrow to number the gridlines for 1,024 and 4,096."
     - The tests lay out every state of the seven week-3 setups on a 138 px plane, of all ten setups on 111 px, 92 px and 76 px, and of the jar on 60 px and 45 px as well.

6. **The published FunctionCurve boards are proven unchanged.** Before any source change, a markup capture of the seven islands on the four pages 0026 added (server-rendered and hydrated after a fixed action list per island) and a per-setup snapshot of their seven setups' drawings, label layouts, tables and misses over every state (18,805 records) were stored in `scripts/fixtures/`: 1.75 MB gzipped for the seven snapshots, 2.3 MB for the markup. They sit beside the derivatives fixtures of 0026 item 1 and are never regenerated. The snapshots run on every `npm run check:boards`; the markup compare runs at release and whenever a shared file changes.
   - Shared behavior changes only by addition: new optional fields default off, new exports, new trailing optional parameters, and the label rule at the end of item 5. The changed shared files are `floatCurves.ts`, `planeModel.ts`, `labelLayout.ts`, `rulerText.ts` (`showsRise` takes only the two fields it reads), `curveTable.ts`, `CurveTables.tsx`, `marks.ts`, `model.ts` (the float branch of `curveMiss` exported as `floatMiss`, and `labelFitsAcross`) and `setups.ts`.
   - **One edit goes further.** The families each wrote the same few sentence parts, row headers and axis-name marks. These now live once, in `rulerText.ts` and `planeModel.ts`, so `describe.ts`, `areaDescribe.ts`, `chainDescribe.ts`, `layersDescribe.ts`, `jarDescribe.ts`, `chainMarks.ts` and `jarMarks.ts` import them. The tests don't cover every string of those files, so every string of all nine published setups was compared before and after: 26,671 states, 8.27 million strings, 398,405 announcements among them, 0 differences.
   - The tests also compare the nine published setups' tables, as they open, with the captured server markup, because the table box of item 7 is drawn by the component they share.

7. **Tables: an odds break and the scroll box** (amends 0026 item 7).
   - A cell marked to wrap may also break before "to" in an odds cell ("1" / "to 99"); no marked cell of a published table holds " to ", which the tests check over their sweeps.
   - At 320 px the Ruler, Tangent and Loss tables at a 20 px default font, and all four at 24 px, can't fit the tray even with their breaks, so 0026 item 7's "every table fits the tray" no longer holds for this board. `CurveTable` gains an optional `fitBox?: true` in the table data, and `CurveTables` reads it, so the component takes no new prop and the test that pins its signature stands. With it set, as on all four of this board's tables, the table sits in a `<div className="ms-dist-table-fit">`, the box [0027](0027-distribution-board-counts-and-sums.md) item 18 made, which the existing footer script ([0024](0024-focusable-scroll-boxes.md)) makes focusable and names from the caption only while it overflows. No new CSS and no change to the site-wide script, which would touch every published page. Without `fitBox` the markup is as before.

8. **Heights and chunk sizes are measured and recorded here.**
   - The limits set before building: if any state after Check measures over 1,166 px at 375 px with the table folded, the Logit stage is cut, then the Loss table; if the published FunctionCurve islands' shared chunks grow by more than 1 KB gzip, the alternative below (the curves in the new folder, drawn by a new mark kind) is weighed again before release. Neither limit was reached, so all four stages and tables are built.

## Consequences
- Heights at 375 px with the table folded, measured on a production build of the lab page (Microsoft Edge, plane 325 px) over 493 states: every point, ruler, stage and outcome after Check, once after a pass and once after "Show the answer", whose verdict is a line longer.

  | State | After a pass | After "Show the answer" |
  |---|---|---|
  | Opening | 806 px | |
  | One miss, two misses | 885 px, 964 px | |
  | Right after Check (Ruler, p = 0.75) | 920 px | 942 px |
  | Ruler | 920 to 1,001 px | 942 to 1,024 px |
  | Tangent | 1,053 to 1,135 px | 1,076 to 1,157 px |
  | Logit | 844 to 893 px | 866 to 916 px |
  | Loss, it rained | 957 to 982 px | 980 to 1,004 px |
  | Loss, it stayed dry | 957 to 1,007 px | 980 to 1,029 px |

  The tallest is 1,157.3 px: Tangent at p = 0.01, after "Show the answer". That is 8.7 px under the limit of item 8, less than one more line of text, so the heights are measured again after any change of wording. All are over the 480 px target, as every FunctionCurve board is.
- Table widths at 320 px, against the tray's inner width of 254, 238 and 222 px at 16, 20 and 24 px default fonts:

  | Table | 16 px | 20 px | 24 px |
  |---|---|---|---|
  | Ruler | fits | 252 px | 302 px |
  | Tangent | fits | 273 px | 328 px |
  | Logit | fits | fits | 262 px |
  | Loss | fits | 277 px | 332 px |

  A table that doesn't fit scrolls in its box, which is a tab stop named from its caption exactly while it overflows. The page never scrolled sideways. Measured on the built lab page, with the table open in every state after Check.
- At 320 px with a 24 px default font the Loss plane's bottom row of numbers is slightly cut: the plane is then about 150 px at the base size, under the 270 px the layout is checked at. The readouts give every value.
- **The published pages pay for it.** Each FunctionCurve page loads one request and 0.7 to 0.9 KB gzip more, about twice the 0.25 to 0.4 KB estimated before building. Every page loads the grown `rulerText` chunk, which carries the shared modules (+691 bytes; `floatCurves.ts` brings the three curves and `floatCurveOf`), and `PresetButtons.tsx` becomes a chunk of its own, because the new island has no presets. Measured on production builds before this change and with [0035](0035-distribution-curve.md)'s board in as well (gzip level 9), without React's own client script, one more request on every page with a board:

  | Page | Before | After |
  |---|---|---|
  | derivatives | 17 requests, 68,763 bytes | 18, 69,644 (+881) |
  | logarithms and exponentials | 19, 75,492 | 20, 76,301 (+809) |
  | chain rule | 16, 68,744 | 17, 69,529 (+785) |
  | integrals for probability | 17, 70,719 | 18, 71,595 (+876) |
  | activation functions | 19, 74,110 | 20, 74,996 (+886) |
  | all five together | 22, 94,832 | 23, 95,524 (+692) |

  It stays under the 1 KB limit of item 8. Letting the jar's required labels give way (item 5) came later and added 230 bytes to the logarithms page, 212 of them in the jar's own chunk, and 14 to 21 bytes to each of the other four.
- The new island's own chunk is 7,813 bytes. With every chunk it loads it is 17 requests and 70,459 bytes, about what the published FunctionCurve pages load (the same method, on a production build with the lab page included).
- The nine published FunctionCurve setups render and compute what they did before this change, checked by the derivatives and week-3 snapshots on every `npm run check:boards` run and by the markup captures whenever a shared file changes and at release. The one difference is that six of them no longer disappear on a narrow plane (item 5).
- The page writes `<FunctionCurveLogit client:visible setup="sigmoid-logit" />`, not `FunctionCurve`.
- A new family adds a registry beside the frozen ones, as this one does, rather than entering them.
- [components.md](../design-system/components.md), [math-plots-code.md](../design-system/math-plots-code.md) and [accessibility.md](../design-system/accessibility.md) describe the sixth island, the Logit and Loss planes, the rule "exactness keyed by a probability grid", and the spoken forms "sigmoid of z", "logit of p" and "minus log 0.75".
- Until the browser pass, the drawing is provisional, as 0020's and 0026's were. The family's "1" beside Mafs' own "0.5" on the sigmoid plane, print and Windows high contrast are on that pass's list; the screen reader pass listens for "sigmoid of z", "logit of p" and "minus log 0.75".

## Alternatives considered
- **Extending the ruler family** with a probability-grid point kind: one island fewer, but it edits `state.ts`, `model.ts`, `describe.ts` and the published island, adds Logit and Loss planes and an outcome field to a reducer whose other four setups never use them, and breaks four frozen asserts.
- **A board of its own, outside FunctionCurve:** touches no shared code, but needs a second ruler, tangent, label layout, formatter and table, where 0026 keeps one ruler engine.
- **The sigmoid re-plotted in p,** so the point sits on an exact grid: the ruler would then measure the logit, not the sigmoid, and the page's question is lost.
- **Checking the logit's slope in `floatCurves.ts`:** every FunctionCurve page would run the check for a curve it never draws.
- **Amending 0026 in place:** the decisions README forbids rewriting an accepted record, and 0026 is accepted with measured Consequences.
- **The new curves in their own module, drawn by a new mark kind:** keeps the published chunks unchanged, but adds a mark kind to `marks.ts`, `CurvePlane.tsx` and `labelLayout.ts`, and loses `validateFloatFunction`. It was the fallback if the shared growth passed 1 KB gzip (item 8), which it didn't.
