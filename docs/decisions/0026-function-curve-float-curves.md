# 0026: FunctionCurve week 3: one number formatter, float curves, and the composition, area and layer setups

Status: proposed, 2026-11-28. Amends [0020](0020-function-curve-board.md) items 1, 3, 4 and 7.

## Context
Four week-3 pages reuse FunctionCurve: logarithms and exponentials, the chain rule, integrals for probability, and activation functions. They need curves that aren't polynomials (2ˣ, 10ˣ, eˣ, 3ˣ, three logs, sigmoid, tanh, GELU), two linked functions and their composition, strips and the area under a curve, a two-unit network whose output a weight rebuilds, and a doubling jar read forward, backward and on a log scale. [0020](0020-function-curve-board.md) item 3 printed every number exactly and banned "≈" on the board, and said floats would arrive in week 3 with their own formatter. The derivatives page is published on FunctionCurve, so none of this may change a byte of what it renders. The board-wide rules win over every page flow, as in 0020: one ochre element per plane, controls that are the question not rendered before Check, commit before reveal, a tray control as the keyboard path for every handle, the shared guided modules ([0013](0013-shared-board-modules.md)), Table view ([0017](0017-table-view-fold.md)), and the board scale and base-size label layout ([0025](0025-large-screen-scaling.md)).

## Decision
1. **One board kit, five islands by setup family** (amends 0020 item 1). FunctionCurve keeps one catalog, one number formatter, one plane, slope strip, label layout and table component. Its setups fall into five families with different state shapes, each with its own pure state, copy and marks modules and a thin island that only wires them:

   | Island | Family | Setups |
   |---|---|---|
   | `FunctionCurve` | rulers | `ruler-to-tangent`, `corner` (published, unchanged), `exp-slope`, `activation-slopes` |
   | `FunctionCurveChain` | chain | `chain-of-rulers` |
   | `FunctionCurveArea` | area | `strips-to-area`, `area-so-far` |
   | `FunctionCurveLayers` | layers | `stack-layers` |
   | `FunctionCurveJar` | jar | `doubling-jar` |

   - One reducer for all nine setups would be a union of every family's fields, half of them meaningless in any state. The two float ruler setups join the ruler family because it already has rulers, a guess, stages, presets and the tangent.
   - Separate islands keep the new families out of the derivatives page's bundle, and the derivatives island keeps its import path, props and markup. Each new island throws on a setup id outside its family.
   - `src/components/react/functionCurve/` stays flat: family modules are files such as `chainState.ts`, `areaDescribe.ts` and `layersMarks.ts`. The jar's modules live in `src/components/react/functionCurveJar/`.
   - **The derivatives board is frozen and proven so.** Before any source change, a golden snapshot of every reachable state of `ruler-to-tangent` and `corner` (every string, spoken form, value text, announcement, table cell, mark, axis number and label placement at 270, 325 and 400 px) is stored gzipped as `scripts/fixtures/function-curve-week2.json.gz`, and the markup of both islands on the derivatives page, server-rendered and hydrated, is stored beside it with only the hashed asset-URL attributes removed. `npm run check:boards` deep-equals the snapshot; the release check compares the markup. The week-2 asserts change only by addition, the week-2 exports keep their names, contents and signatures, and new behavior (`curveValue`, `curveSlope`, `curveRuler`, `curveMiss` for any curve) sits beside the exact-only `ruler` and `miss`. The fixtures are never regenerated: changing one is a change to the published page and needs its own decision.

2. **Two kinds of number, one formatter** (amends 0020 item 3). A curve is exact (a piecewise polynomial over Fractions, as in 0020) or float (a float64 function with its own slope function). Every printed number goes through `functionCurve/numbers.ts`, built on `boardText` (with a new BigInt round-half-up `roundedDecimalText`); no describe file formats a number any other way.
   - Exact and terminating within 9 places: the full decimal, as in 0020 ("13.125", "−0.006754501"), with the integer part grouped from 1,000 on ("1,024"). Never "≈".
   - Exact but not terminating within 9 places: the reduced fraction, then "≈" and 4 places rounded from the fraction by integer arithmetic ("273/1024 ≈ 0.2666", "8/3 ≈ 2.6667"), spoken "273 over 1024, about 0.2666". A denominator over 1,000,000 throws.
   - A grid position (a slider stop or preset point) is never rounded; the one non-terminating stop is To = 4/3, printed "4/3", and `validateSetup` allows bare fractions only up to denominator 12.
   - Float: "≈" and 4 places, trailing zeros kept ("≈ 9.9658", "≈ 0.2500", "≈ 1,096.6332"). A size under 0.00005 reads "under 0.0001"; a signed float that would round to 0 throws, so "≈ 0.0000", "≈ −0.0000" and "−0" can't print. Lists say "about" once ("about 1.7183, 1.2974 and 1.1361"), and "= ≈" never appears.
   - **Exactness comes from the inputs, never from the digits.** A number is exact when every input is exact (grid Fractions and the catalog's declared exact points) and it is computed with Fraction arithmetic: 2ˣ at 0 with h = 1 has rise 1 and slope 1; with h = 0.5 the slope is "≈ 0.8284". So "1.0000" never stands in for an exact 1.
   - 0020 item 3's "no board string uses '≈'" becomes: **"≈" precedes every rounded number and no exact one.** Every week-2 value is an exact decimal below 1,000, so every week-2 string is unchanged, which the snapshot proves.
   - **Agreement with Python.** JavaScript's `toFixed(4)` and Python's 4-place format both round the exact binary value correctly, and the two languages' doubles differ by a few ulps at most. So the formatter throws on any float within 1e-12 of a 4-place rounding boundary, and every setup's test renders every reachable state; measured over every float the batch-1 setups can print, the closest to a boundary is 2.1e-11 away (a ruler end that is never printed). Every number a page quotes was computed in CPython and is pinned word for word. There is no second copy of the state enumeration in Python.

3. **The float catalog** (`functionCurve/floatCurves.ts`): 2ˣ, 10ˣ, eˣ, 3ˣ, log₂ x, log₁₀ x, log x, sigmoid(x), tanh(x) and GELU(x) = x Φ(x) with the exact erf (not the tanh approximation). Each has its own slope function and declares the grid points where its value or slope is exact (eˣ at 0, sigmoid's 1/2 and 1/4 at 0, log x's slope 1/x everywhere). `validateFloatFunction` checks at import that the declared exact values and slopes match the float ones within 1e-12 and that each slope agrees with a centered difference.
   - **erf** is a port of fdlibm's `s_erf.c` (accurate to under 1 ulp) in `functionCurve/erf.ts`, because JavaScript has no `Math.erf` and agreement at 4 places needs about 1e-11. `check-boards` compares it with Python's `math.erf` at x = k/100 for k from −600 to 600, a table of 1,201 values generated once with CPython and stored in `scripts/fixtures/erf-table.json`, within 1e-15.
   - **fdlibm's notice, checked against the repo's license.** fdlibm's notice grants permission to use, copy, modify and distribute the code, provided the notice is kept. The repo's `LICENSE` is MIT, which likewise asks only that its own notice be kept, so the two sit together: the fdlibm notice stays intact as the first comment of `erf.ts`, and the port is distributed under it.
   - **The log curves are never drawn or stated at x ≤ 0.** The Log preset's points run from 0.5 to 4 in halves; where a ruler would reach x ≤ 0 those h values are left out of the slider (at 0.5: −1 and −0.5; at 1: −1), the h note says why, and a point move that strands the current h moves it to the longest allowed ruler on the same side with a notice said once. The model throws if asked anyway ("log has no value at x = 0"). A float curve is plotted from where it leaves the view, so the log asymptote leaves the bottom edge as a steep line, never a jump.
   - Names: function style for named functions ("sigmoid(x)", "ReLU(x)") and "y = …" for formula curves. The natural log is "log x", never "ln", on the board. The sigmoid is never σ. No string states a slope formula.
   - New exact curves: `compose` for single-piece polynomials (the chain, gears and loss-chain links), `integralCoefficients` and `areaBetween`, the hill y = ¾x²(2 − x) on [0, 2] (corner only at 2), and the layer curves x + v(x − 1) and ReLU(x) + v ReLU(x − 1), each run through `validateFunction`.

4. **The seven setups, per-preset views and the log scale** (amends 0020 item 4).
   - Views move from per-curve to per-preset; the five week-2 presets point at the five week-2 views unchanged. Every plane stays square in pixels and capped at 25rem; unequal scales are declared with numbered axes, as 0020 does. Every view holds every point its grid reaches, checked by `validateSetup` per link and per stage. Two views are wider than their pages first asked for, each for a board rule: the 3ˣ view's top rises to 10.5 so the slope strip and the axis number fit, and `activation-slopes` spans ±5.25 so no ruler end leaves the board, which removes every edge sentence there.
   - **The log scale** (the jar's Log scale stage, on Doubling and Tenfold only, where "each night climbs one gridline" is true): Mafs 0.21 has only linear coordinates, so the stage plots log_b(y) on a linear view and draws its own gridlines as marks, with their labels ("1,024", "4,096") placed by the label layout through the formatter. Choosing Base e while on Log scale moves to Jar with a notice said once.
   - Guess grids, ladders and Check modes are setup parameters, with the week-2 values as `ruler-to-tangent`'s and `corner`'s:

     | Setup | Before Check | After Check | Guess or question | Check |
     |---|---|---|---|---|
     | `exp-slope` | h ±1, ±0.5, ±0.25 | h ±1 to ±0.001 | 0 to 2 in quarters; answer 1 | retry |
     | `activation-slopes` | h ±1, ±0.5, ±0.25 | h ±1 to ±0.001 | 0 to 1 in 0.05; answer 0.25 | retry |
     | `chain-of-rulers` | h ±1, ±0.5, ±0.25 | h ±1 to ±0.01 | 0 to 12 in halves; answer 8 | retry |
     | `strips-to-area` | strips 1, 2, 4 | 1 to 64, doubling | 0 to 0.75 in sixteenths; answer 5/16 | retry |
     | `area-so-far` | To 0, 0.5, 1 | 0, 0.5, 1, 4/3, 1.5, 2 | where the area so far grows fastest | once |
     | `stack-layers` | v −3 to 1 in halves | same | which dot every line passes | once |
     | `doubling-jar` | nights 0 to 6 | halves 0 to 12 | first night with at least 1,000 candies, 7 to 20; answer 10 | retry |

   - Each answer lies on its grid and isn't the opening value. `chain-of-rulers` opens, and resets, on Chain at x = 1 with h = 1 on the Whole chain view, whose ruler end is off the board; the edge sentence is the expected first thing read. Its Tangent is a switch over the three link views, and its product reads inner × outer ("2 × 4 = 8") everywhere.
   - **Commit before reveal** extends to all seven setups over every pre-Check state, with each setup's banned words and values. The bans on values apply to named value fields (a ruler's slope, a total, a table's Slope cells) plus the fixed instruction strings, not to every rendered string, so "y = 1" as the point's height on eˣ at 0 is allowed while a slope of 1 is not. Exempt, as in 0020 item 5: the guess slider's own value text and the strings after a commit. A guess slider states only its own value, never a curve value, a count or an area. Controls that are the question (presets, Point x, later stages, the middle strip rule, Activation, Target, the Tangent switch) aren't rendered before Check.
   - **The verdict word on the one-shot boards is set per page:** `area-so-far` passes with "Yes." and `stack-layers` with "Right: (1, 1).". Both are deliberate; a later review should not harmonize them.
   - The jar's copy says "candy" and "candies" (American English, [0010](0010-american-english.md)).

5. **Ladders.** Every ruler setup shares the pre-Check lengths ±1, ±0.5, ±0.25.
   - The chain ladder stops at ±0.01: with ±0.001 the whole chain's other end and rise need 12 places and the table's row doesn't fit the tray at 320 px. Stopping there, every chain value on every preset, x and h terminates within 9 places.
   - **Float rulers shorter than 0.25 state the slope only** ("Ruler to x = 0.01: slope ≈ 1.0050."). At 4 places a rise under 0.01 keeps fewer than three significant digits, and one reachable rise sits on a rounding boundary. The rule follows h, not the value, so a left and a right ruler of one length read alike. Exact rulers keep rise and run at every h, as in 0020.

6. **Color** (amends 0020 item 7). One ochre element per plane in every reachable state of every setup, asserted by enumeration; no pink or blue, since none of these curves is a statistic (the hill is a density, but no mean is marked).

   | Setup | Ochre | Everything else |
   |---|---|---|
   | `exp-slope`, `activation-slopes` | the tangent when drawn, else the ruler (0020) | curve and point ink, legs muted dotted |
   | `chain-of-rulers` | the link's ruler; its tangent with the switch on; the point on the Outer view when the inner link didn't move (no ruler is drawn there) | curves ink |
   | `strips-to-area` | the strips (outlines, one group) on Strips; the shaded area on Area | hill ink |
   | `area-so-far` | the shaded area from 0 to To | hill, "top" tick and lower panel ink, ink value dot |
   | `stack-layers` | the output curve | target dots hollow ink rings, units muted dotted |
   | `doubling-jar` | the point (a reading line has no length at night 0 or at a target of 1) | curve ink, reading lines muted dotted, gridlines grid color |

   The area fill is `--ms-attention` at a fill opacity under the ink curve; `check-boards` computes the blend against the board color in both themes and asserts the curve keeps at least 3:1 over it (WCAG 1.4.11). Under forced colors the area is a hatch, the strips dashed outlines, the reading lines and units dotted, and ochre maps to `Highlight`. No new tokens; CSS in rem.

7. **Table view and spoken names.** One table per board inside the shared `TableFold`, with `CurveTables.tsx` still its only child; column headers become spoken pairs ("a₁", spoken "a 1"), cells holding "p/q ≈ d" may wrap after the fraction, and every float table's body sentence says "Values with ≈ are rounded to 4 decimal places." Each table must fit the tray's 255 px at 320 px. The strip table puts each strip's edges in the row header and drops a per-strip area column, which would need 10 places from 4 strips on; the chain table swaps Inner and Outer for Miss when the Tangent switch is on, as 0020's table swaps Rise for Miss.
   - Spoken forms go through `SpokenText` pairs: "≈" is "about", "p/q" is "p over q", "×" and "·" are "times", "log₂ x" is "log base 2 of x", "tanh(x)" is "tanch of x", "GELU(x)" is "gelu of x". `check-boards` asserts that no spoken line of the seven new setups holds "≈", "÷", "×", "·", a superscript, a subscript, "¾" or a slash between digits.
   - Control names holding "=" use `TraySlider`'s existing `spokenLabel`, which keeps the visible label at the start of the accessible name (WCAG 2.5.3). The one shared change: `TrayChoice` option labels take `string | SpokenLine`, as `PresetButtons` labels already do; with plain strings the markup is unchanged.
   - **A `SpokenLine` on a control replaces its accessible name** (`SpokenText` hides the visible text from screen readers), so its spoken form must contain the visible words. The "Tanh" preset therefore has no spoken override and is named "Tanh"; "tanch of x" stays in readouts, board labels and captions. The layer choices "(0, 0)", "(1, 1)" and "(2, 0)" are named "the dot at 0, 0", "the dot at 1, 1" and "the dot at 2, 0". `check-boards` asserts for every new control that the spoken name holds the visible words in order.

8. **Heights, and room for later setups.** Heights are measured on the lab page in the batch-1 browser pass and recorded here. "Show the units" on `stack-layers` is built and is the first thing cut if the board runs too tall. Later pages (sigmoid and logits, loss functions) are expected to need a logit curve, cross-entropy curves and exact loss curves; the catalog keeps `domain: { above } | null` until logit needs an interval, and the ids `logit`, `bce-positive`, `bce-negative`, `squared-error`, `absolute-error` and `huber` are reserved.

## Consequences
- Heights: measured in the browser pass.
- The derivatives page renders byte for byte what it did before this change, checked by the snapshot on every `npm run check:boards` run and by the markup fixtures at release.
- A new number on any FunctionCurve setup goes through `numbers.ts`; a readout that needs another format changes the formatter and its asserts, not one describe file.
- Each new family adds one island and its own flat modules; a new setup in an existing family adds setup parameters, not reducer fields.
- Table widths at 320 px, the log-scale gridline labels at 270 px, the area hatch under forced colors and print are checked in the batch-1 browser pass; print and Windows high contrast, owed by 0020, are closed there too. The NVDA pass checks "about", "log base 2 of", "273 over 1024", "tanch of x" (fallback "tan h of x") and "gelu of x" (fallback "G E L U of x"); a fallback changes once, in `floatCurves.ts`.
- Until the browser pass, the drawing of the new setups is provisional, as 0020's was.

## Alternatives considered
- **One island and one reducer for all nine setups:** the simplest page API, but the state becomes a bag of optional fields, every family's code ships on the derivatives page, and each new family edits the reducer the published page runs.
- **A separate float board, FunctionCurve left exact:** the strongest guarantee for the published page, but a second ruler engine, tangent, slope strip, label layout and table, and two formatters.
- **Floats printed without "≈":** a bare "0.2311" states a rounded number as if it were exact, and two pages on one board would disagree.
- **Fractions alone for long exact values:** "20865/65536" can't be compared with 5/16 at a glance; the 4-place companion makes it readable and "≈" keeps it honest.
- **12 decimal places instead of 9:** doesn't rescue the strip totals, which reach 17 places.
- **A rise rule based on the value rather than on h:** asymmetric, so eˣ's ±0.01 rulers would read differently from each other.
