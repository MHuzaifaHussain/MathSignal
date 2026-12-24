# 0034: FunctionCurve: the sigmoid-logit setup, read by a probability

Status: proposed, 2026-12-22. Amends [0026](0026-function-curve-float-curves.md) items 1, 3, 7 and 8, and its Consequences line that a new setup in an existing family adds setup parameters, not reducer fields. Amended by [0036](0036-function-curve-honest-forecast.md) (proposed).

## Context
The sigmoid and logits page asks "how steep is the sigmoid at 0.75?" and then turns the same point three ways: the tangent there, the logit (p across, z up, the sigmoid's inverse), and the log loss for an outcome y. Its board, `sigmoid-logit`, reads sigmoid(z) at a probability the reader picks from a ladder of nine exact values (1/100, 1/10, 1/5, 1/4, 1/2, 3/4, 4/5, 9/10, 99/100), so the point sits at z = logit(p), a float everywhere except p = 1/2. The page was drafted for `<FunctionCurve setup="sigmoid-logit">` in the ruler family.

That family can't take it:
- **The point is off the ruler family's grid.** Its point is `xIndex / 2`, a Fraction, and `curveRuler(f, a, h)` takes a Fraction start. Carrying a float start through `state.ts`, `model.ts` and `FunctionCurve.tsx` would change the published island that runs `ruler-to-tangent`, `corner`, `exp-slope` and `activation-slopes`, whose wiring 0026 item 1 keeps as it is.
- **The state needs new fields:** an outcome y and four stages, two of them on other planes (Logit, with p across; Loss, a curve picked by y). 0026's Consequences say a new setup in an existing family adds setup parameters, not reducer fields. This one needs fields, so by that rule it is a family.
- **The frozen asserts point the same way.** The add-only tests in `scripts/check-boards.mjs` deep-equal `SETUP_FAMILIES`' keys, `ISLAND_OF`, the ten curves of `FLOAT_CATALOG`, and the files on disk in `functionCurve/` and `functionCurveJar/`. A new setup can't enter those registries or folders without breaking them.

The board-wide rules win over the page flow, as in 0020 and 0026: one ochre element per plane; controls that are the question not rendered before Check; commit before reveal, checked by a scan; a tray control as the keyboard path for every handle; the shared guided modules ([0013](0013-shared-board-modules.md)); Table view ([0017](0017-table-view-fold.md)); `useBoardScale` and base-size label layout ([0025](0025-large-screen-scaling.md)); no pink or blue; and the sigmoid is "sigmoid(z)", never σ.

The record takes number 0034 although 0029 to 0033 are free: those numbers are reserved for boards already planned (a NormBall board, VectorBoard2D cosine and distance, a sampling board, the LinearRegressionX UI, and the board API remainder), and pages already in planning cite 0029, 0030 and 0032, so taking one here would renumber live references.

## Decision
1. **A sixth island and family, `FunctionCurveLogit` / `logit`** (amends 0026 item 1 and its Consequences line). One setup, `sigmoid-logit`, with its modules in a new folder, `src/components/react/functionCurveLogit/`, as the jar's are: `logitSetups.ts`, `logitModel.ts`, `logitState.ts`, `logitDescribe.ts`, `logitMarks.ts`, and the island, which only wires them through `guided/useGuidedBoard.ts`.

   | Island | Family | Setups |
   |---|---|---|
   | `FunctionCurve`, `FunctionCurveChain`, `FunctionCurveArea`, `FunctionCurveLayers`, `FunctionCurveJar` | rulers, chain, area, layers, jar (0026, unchanged) | the nine published setups |
   | **`FunctionCurveLogit`** (new) | **logit** | **`sigmoid-logit`** |

   - It draws through the shared kit: `DrawnPlane`, `numbers.ts`, `curveTable.ts`, `CurveTables.tsx`, `rulerText.ts`'s sentence parts, and `marks.ts`'s `rulerShapeMarks` and `tangentShape`.
   - A second setup registry beside the frozen one: `LOGIT_SETUP_FAMILIES` and `LOGIT_ISLAND_OF` sit next to `SETUP_FAMILIES` and `ISLAND_OF`, which stay exactly as they are. Only `assertSetupFamily`'s `family` parameter widens; it looks in both registries, so `FunctionCurve` given `sigmoid-logit` says the setup "belongs to FunctionCurveLogit", and its existing messages are unchanged.
   - The island is its own `client:visible` entry, so the derivatives and batch-1 pages never load its code.
   - A point at a float z keyed by an exact p, an outcome and two more planes are why it is a family; the second registry and a second curve record (item 3) keep the frozen batch-1 registries as they are.

2. **Exactness keyed by a probability grid.** 0026's number rules hold unchanged, and this setup adds one. The grid position is p, an exact Fraction on the nine-value ladder, printed as a position and never rounded. z is a value derived from p: exact (0) only at p = 1/2, otherwise a float printed with "≈". The values the page teaches are exact functions of p, computed as Fractions from it and never read back from a float: the height p, the sigmoid's slope p(1 − p), the logit's slope 1/(p(1 − p)), the loss slope p − y, the odds a to b, and the factors in "0.75 × 0.25". Everything measured on the plane is a float: z, ruler ends, rises, ruler slopes, misses, logits and losses. So "slope 0.1875" is exact although its point is at z ≈ 1.0986, and "1.0000" can't stand in for an exact value.
   - `zOf(p)` is written `Math.log(a) − Math.log(b)` from the reduced odds a to b, so z(1 − p) is exactly −z(p) to the bit and a mirror pair always prints as one. The Logit line and table print the same number, asserted bitwise.
   - The tests assert the kind (exact or float) of every named number over every state.

3. **Three curves in the float catalog, as a second record** (amends 0026 items 3 and 8). `floatCurves.ts` gains `LOGIT_FAMILY_CURVES` beside `FLOAT_CATALOG`, which keeps its ten curves; `floatCurveOf(id)` looks in both. They take three of the ids 0026 item 8 reserved:

   | Id | Curve | Variable, domain | Name, visible / spoken |
   |---|---|---|---|
   | `logit` | log(p/(1 − p)); throws outside 0 < p < 1 | p, 0 < p < 1 | "logit(p)" / "logit of p" |
   | `bce-positive` | −log sigmoid(z) = softplus(−z), computed stably | z, all | "−log sigmoid(z)" / "minus log sigmoid of z" |
   | `bce-negative` | −log(1 − sigmoid(z)) = softplus(z), computed stably | z, all | "−log(1 − sigmoid(z))" / "minus log of 1 minus sigmoid of z" |

   - `FloatFunction` becomes generic over its id, so every existing use keeps the narrow `FloatCurveId` with no edit. `variable` becomes `'x' | 'p' | 'z'`, and `domain` gains an optional `below`, the interval 0026 item 8 deferred until the logit needed it, checked as `above` is.
   - `validateFloatFunction` takes an optional slope-check step (default 1e-5, today's). The logit needs 1e-7: at p = 0.01 its third derivative is about 2 × 10⁶, so the centered difference with step 1e-5 is off by 3.3e-5 and a correct slope would fail; with 1e-7 the worst error over the nine p is 4.7e-8. The tolerance can't become relative instead, because `pow2` at 20 must keep failing its absolute check, as a frozen test requires.
   - The domain-error message "has no value at x = " stays literal for the batch-1 curves, which a frozen test counts. The p and z curves get a separate `variableDomainError` that writes their variable, so "logit has no value at p = 1" is spelled once.
   - The setup's validator checks at every grid p that the catalog's sigmoid, logit and both losses agree with `logitModel.ts` within 1e-12, value and slope, so the drawing and the readouts never disagree while every printed number has one source.

4. **The four stages, their views, and the question.** Ruler, Tangent, Logit and Loss, opening on Ruler; the last three wait for Check.
   - Before Check the point is fixed at p = 0.75 (z ≈ 1.0986), h runs over ±1, ±0.5 and ±0.25, and the guess slider, "Your slope where sigmoid(z) = 0.75", runs from 0 to 0.5 in sixteenths. 0.25, the expected wrong answer, is a stop with its own miss line, and the answer 3/16 = 0.1875 is the only stop strictly between the slopes of the ±0.25 rulers (computed, not trusted). Check retries; after two misses the answer is shown and sets the guess to 0.1875.
   - Before Check, Probability p, Show as, Outcome and the shorter rulers are not rendered. A scan over every pre-Check state (324) checks every visible and spoken string, value text, table cell and announcement for words and numbers that would give the answer or the later stages away.
   - Views: Ruler and Tangent z [−6, 6] × [−0.25, 1.25], so every ruler end of every (p, h) is on the plane; Logit p [−0.2, 1.1] × [−5.25, 5.25]; Loss z [−6, 6] × [−0.5, 6.5]. Every plane is square in pixels, capped at 25rem.
   - h and the outcome survive every stage change and point move. After Check the point is dragged or set with the Probability p slider; the drag snaps to the nearest grid p.

5. **One ochre element per plane; no pink or blue; family-drawn axis numbers.** The ruler is ochre on Ruler, the tangent on Tangent, Logit and Loss; everything else is ink.
   - `PlaneView` gains an optional `numbered`, read by `labelLayout.gridNumbers`. The Logit plane sets it empty, so Mafs numbers nothing there, and the family draws its own: −4, −2 and 2 left of the y-axis, 0.25 above the p-axis, 0.75 and 1 below it. 0.5 stays unnumbered, because the logit crosses the p-axis through that spot at every size.
   - The family's numbers are 15 px labels marked with a new optional `MarkLabel.ownSideOnly`: each is placed on its own side, at 0, 10 or 20 px out, and left out only when no spot on its own side is clear; it is never moved to another side. A spot is blocked by whatever the label layout would collide with: the curve, the ochre tangent and its word, the legs, the point's dot or its 15 px handle ring, and labels placed before it. The logit curve itself blocks none of the numbers. Over every reachable Logit state at 270, 325 and 400 px:
     - left out: "−4" at p = 0.1 (270 and 400 px), at 0.75 (270 px) and at 0.8 (every size); "−2" at 0.5 (270 px);
     - placed one farther step out on their own side: "−4" at 0.01 (blocked by the point's ring, not the tangent) and at 0.1 (325 px); "−2" at 0.5 (325 and 400 px, at the 20 px step); "0.25" at 0.1; "0.75" at 0.9.
   - Every Logit state keeps at least two logit numbers (two in 7 of the 27 states, three in the other 20) and all three p numbers. At 270 px the farther step is 10 px; the 20 px step occurs only at 325 and 400 px. The tests assert these lists from the label layout's own output.
   - On the sigmoid plane the family numbers its 1, the asymptote the page teaches, as a required label left of the y-axis. At p = 0.99 and 270 px it takes the 10 px farther step to clear the tangent.
   - `tangentShape` takes an optional `step` and `side`, so the tangent's word stays on the Logit plane, which is 1.3 units wide; with both left out every expression is today's.

6. **The published FunctionCurve boards are proven unchanged.** Before any source change, a markup capture of the four batch-1 pages' seven islands (server-rendered and hydrated after a fixed action list per island) and a per-setup snapshot of their seven setups' drawings, label layouts and misses over every state are stored in `scripts/fixtures/`. They sit beside the derivatives fixtures of 0026 item 1 and are never regenerated. Every shared-file change is additive: new optional fields default off, new exports, new trailing optional parameters. With every default kept, every published state computes and renders as before. The changed shared files are `floatCurves.ts`, `planeModel.ts`, `labelLayout.ts`, `rulerText.ts` (`showsRise` takes only the two fields it reads), `curveTable.ts`, `CurveTables.tsx`, `marks.ts`, `model.ts` (the float branch of `curveMiss` exported as `floatMiss`) and `setups.ts`.

7. **Tables: an odds break and the scroll box** (amends 0026 item 7).
   - A cell marked to wrap may also break before "to" in an odds cell ("1" / "to 99"); no batch-1 marked cell holds " to ", which the tests check over the batch-1 sweeps.
   - At a 20 or 24 px default font the Tangent, Logit and Loss tables can't fit the tray at 320 px even with their breaks, so 0026 item 7's "every table fits the tray" no longer holds for this board. `CurveTable` gains an optional `fitBox?: true` in the table data, and `CurveTables` reads it, so its signature stays byte-identical. With it set, the table sits in a `<div className="ms-dist-table-fit">`, the box [0027](0027-distribution-board-counts-and-sums.md) item 18 made, which the existing footer script ([0024](0024-focusable-scroll-boxes.md)) makes focusable and names from the caption only while it overflows. No new CSS and no change to the site-wide script, which would touch every published page. Without `fitBox` the markup is today's.

8. **Heights and chunk sizes are measured and recorded here.**
   - If any after-Check state measures over 1,166 px at 375 px with the table folded, the Logit stage is cut, then the Loss table.
   - If the published FunctionCurve islands' shared chunks grow by more than 1 KB gzip, the alternative below (the curves in the new folder, drawn by a new mark kind) is weighed again before release.

## Consequences
- Heights at 375 px with the table folded (opening, after Check on Ruler and Tangent, Logit, Loss): measured in the browser pass.
- Table widths at 320 px with 16, 20 and 24 px default fonts: measured in the browser pass; a table that doesn't fit scrolls in its box, and the page never scrolls sideways.
- The new island's chunk, and the growth of every shared chunk the published FunctionCurve islands load (`floatCurves.ts` carries the three curves and `floatCurveOf` to all nine published islands): measured in the browser pass.
- The nine published FunctionCurve setups render and compute what they did before this change, checked by the derivatives and batch-1 snapshots on every `npm run check:boards` run and by the markup captures whenever a shared file changes and at release.
- The page writes `<FunctionCurveLogit client:visible setup="sigmoid-logit" />`, not `FunctionCurve`.
- A new family adds a registry beside the frozen ones, as this one does, rather than entering them.
- [components.md](../design-system/components.md), [math-plots-code.md](../design-system/math-plots-code.md) and [accessibility.md](../design-system/accessibility.md) describe the sixth island, the Logit and Loss planes, the rule "exactness keyed by a probability grid", and the spoken forms "sigmoid of z", "logit of p" and "minus log 0.75".
- Until the browser pass, the drawing is provisional, as 0020's and 0026's were. The family numbers beside Mafs' own "0.5" on the sigmoid plane are on that pass's list.

## Alternatives considered
- **Extending the ruler family** with a probability-grid point kind: one island fewer, but it edits `state.ts`, `model.ts`, `describe.ts` and the published island, adds Logit and Loss planes and an outcome field to a reducer whose other four setups never use them, and breaks four frozen asserts.
- **A board of its own, outside FunctionCurve:** touches no shared code, but needs a second ruler, tangent, label layout, formatter and table, where 0026 keeps one ruler engine.
- **The sigmoid re-plotted in p,** so the point sits on an exact grid: the ruler would then measure the logit, not the sigmoid, and the page's question is lost.
- **Amending 0026 in place:** the decisions README forbids rewriting an accepted record, and 0026 is accepted with measured Consequences.
- **The new curves in their own module, drawn by a new mark kind:** keeps the published chunks unchanged, but adds a mark kind to `marks.ts`, `CurvePlane.tsx` and `labelLayout.ts`, and loses `validateFloatFunction`. Kept as the fallback if the shared growth passes 1 KB gzip (item 8).
