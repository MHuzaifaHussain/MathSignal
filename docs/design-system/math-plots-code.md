# Math, plots and code

The same three meaning colors run through formulas, plots and code. This file explains how to keep them consistent.

## Formulas (KaTeX)

Formulas are rendered at build time by `remark-math` and `rehype-katex` through Astro's `unified()` Markdown processor. No math JavaScript ships to the browser, and KaTeX's hidden MathML stays in place for screen readers.

### Colored variables

Use the macros, never `\color{}`:

| Write | Renders as |
|---|---|
| `\vmu` | μ in the μ color |
| `\vsigma` | σ in the σ color |

```mdx
$$
f(x) = \frac{1}{\vsigma\sqrt{2\pi}} \, e^{-\frac{(x-\vmu)^2}{2\vsigma^2}}
$$
```

The macros expand to `\htmlClass{ms-mu}{\mu}` and `\htmlClass{ms-sigma}{\sigma}`. KaTeX's `trust` option allows only `\htmlClass`, so `\href`, `\url` and the other trusted commands stay disabled.

A broken formula fails the build. rehype-katex on its own only logs a warning and ships red error text, so `rehypeKatexFailOnError` (in `src/design/katex.mjs`) turns those warnings into a build error that names the formula.

Write punctuation right after an inline formula, outside the dollars: `$x$.`, `($x$)`. The build keeps the formula and the marks that touch it on one line (`src/design/formula-marks.mjs`), and it fails when a finished page holds a mark that could wrap away ([decision 0037](../decisions/0037-improvements-to-boards-and-pages.md)). A long formula still breaks between its pieces.

Write straight quotes in prose; the build curls them. Astro's typographer can't see a formula, inline code, `<Var>` or `<Cite>` for what it is, so `remarkFormulaQuotes` (in `src/design/formula-quotes.mjs`) turns the quotes that touch one, and the build fails when a finished page still holds a quote beside a formula that points the wrong way ([decision 0037](../decisions/0037-improvements-to-boards-and-pages.md)). This check and the one for punctuation read the finished pages through one reader, `src/design/built-html.mjs`.

Color a variable only where the page is teaching it. In a long derivation, color the first and the key occurrences, not every one.

### Independence and perpendicular

Write independence with the `\indep` macro, which renders ⫫: `A \indep B`, or `A \indep B \mid C` for conditional independence. A single `\perp` (⊥) means perpendicular vectors only, as in `\mathbf{a} \perp \mathbf{b}`. Some books use ⊥ for independence; this site doesn't.

### Variables in prose

Use the `Var` component, so prose matches the formulas:

```mdx
import Var from '../../../components/Var.astro';

The mean <Var name="mu" /> sets where the bell sits.
```

## Plots (Mafs boards)

Every interactive plot sits inside a `Board` (see [components.md](components.md)). The board sets Mafs' CSS variables from the tokens, so Mafs components need no color logic.

In Mafs code, import colors from `src/components/react/plotColors.ts`:

```tsx
import { plotColors } from './plotColors';

<Plot.OfX y={pdf} color={plotColors.mu} />
<MovablePoint point={sigmaHandle} color={plotColors.sigma} />
```

| Constant | Meaning |
|---|---|
| `plotColors.mu` | Anything that is μ: the curve driven by μ, the μ handle, the μ guide line |
| `plotColors.sigma` | Anything that is σ: the σ handle, the σ span |
| `plotColors.attention` | The handle being dragged or focused, highlighted regions |
| `plotColors.ink` | Neutral strokes and labels on the board |
| `plotColors.inkMuted` | Secondary labels on the board |
| `plotColors.axis` | Secondary guides |

Never use `Theme.blue` or other Mafs defaults for meaning: they are not the design system's colors.

### Sizes on large screens

Boards grow with the page above 1920px ([decision 0025](../decisions/0025-large-screen-scaling.md)). Mafs takes px numbers, so every Mafs board calls `useBoardScale()` (1 up to 1920px, 1.5 at 3840px) and multiplies every px design constant by it: the plot `height`, `Text` `size`, line `weight` and any stroke width. Name the constant (`BOARD_HEIGHT`, `LABEL_SIZE`) and scale it where it is passed, `height={BOARD_HEIGHT * scale}`; values in grid units (positions, ring radii, label offsets) are never scaled. `npm run check:boards` fails on a Mafs `height`, `size` or `weight` that isn't scaled.

- What props can't reach (the point and handle radii, the hitbox, the text halo, dash patterns, the axis numbers' gap) is set in rem in `components.css` under `.ms-board .MafsView`.
- A label layout measured in px at the base size (FunctionCurve, VectorBoard2D) runs on `layoutPlaneSize(planeSize, scale)`, the plane's base size, and its text is drawn at its base size × scale, so the layout lands on the same grid positions at every scale.
- Plane caps and any other CSS sizes are in rem.

Never use Mafs `<LaTeX>` in a board. KaTeX is kept out of island bundles ([decision 0007](../decisions/0007-no-katex-in-islands.md)); use `<Text>` for labels and put formulas in the page's MDX.

### Axis numbers that need room

Large text on a small phone can make the numbers under an axis run together ("−5−4−3"). `xNumbersWithRoom` and `yNumbersWithRoom` (`boardScale.ts`) then keep every second number, or every third, counted from 0 ([decision 0037](../decisions/0037-improvements-to-boards-and-pages.md)). They measure the numbers at the plot's own size, so a plot with room keeps them all. 0 always stays, even where it has no room, so the search ends on any plane. Take a new board's axis numbers from them. The function, vector, ranking, bell and z-score boards do; the regression board draws its numbers in HTML and thins them with a container query.

### Known Mafs issue: `vec.lerp` and identical points

Mafs 0.21's `vec.lerp` (and `vec.midpoint`) return `[NaN, NaN]` when both points are the same ([mafs#188](https://github.com/stevenpetryk/mafs/pull/188), not merged). Current boards can't hit it: `Plot.OfX` and `Plot.Inequality` only interpolate between samples with different x values, and no project code calls `vec.lerp`. If a board starts using `Plot.Parametric` with a curve that can stand still, or calls `vec.lerp`/`vec.midpoint` directly, write the interpolation by hand (`[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]`) rather than patching Mafs.

### Board behavior

- Drags start only on a handle's hitbox (Mafs draws it at a 30px radius at the base size; `components.css` scales it with the page). The board sets `touch-action: pan-y` on the plot so touch scrolling still works on empty space; browsers ignore Mafs' `touch-action: none` on a handle, so every board with handles uses `letFingersDragHandles` (`planeLines.tsx`; `useSquarePlane` calls it), or an up-and-down drag would scroll the page.
- Every handle has a keyboard path. Either the tray has a slider for it (with `aria-valuetext` in words) and the handle is hidden from the tab order, or the board passes `handleLabels` so the handle itself is focusable, named and moved with the arrow keys (as `VectorBoard2D` does; its step buttons under the plane are a second path).
- A live region announces the new values when a drag, an arrow-key move or a slider change ends, never on every frame.
- Handwritten notes (`ChalkNote`) sit at the board's top-left, or its lower-left where the top-left holds labels (beside the grid, in normal flow, on an HTML board; above the plane, in normal flow, on FunctionCurve and LinearRegression) and switch to their `short` text when the board is under 560px wide.

### z-scores (NormalDistribution `mode="z"`)

The curve is the standard normal on a fixed z-unit view, so presets relabel the rulers and never change its shape ([decision 0019](../decisions/0019-normal-distribution-z-mode.md)):

| Marking | Meaning |
|---|---|
| Ink curve, 2.5px, no fill | The standard normal φ; it isn't driven by μ here |
| Pink dashed guide to the peak, "μ" above it | The mean |
| Blue solid span at the inflection height, "σ" beside its right end | One standard deviation |
| Ochre 3px line and handle | The value: the board's one ochre element |
| Ink fill at 0.2 | The share below the value, only while "Shade the share below" is on |
| Ink row under the axis, captioned "cm" | The ruler in the group's units |
| Muted ink row under it, captioned "z" | The z ruler, only after Check |

The μ and σ labels sit where no marker can reach (checked over every state), and the drawing holds no z until the reader commits: on a fixed z view the marker's position is the answer.

### Vectors (VectorBoard2D)

Several vectors share one plane ([decision 0014](../decisions/0014-vector-board.md)). They are told apart by label and line style, never by hue:

| Marking | Meaning |
|---|---|
| Ink solid 2.5px arrow, label "a" | Vector a, or the push |
| Ink dashed 2.5px arrow, label "b" (or "û, length 1") | Vector b, or the track direction; on the add setup, b drawn from a's tip |
| Muted ink dashed arrows | The other route, b then a ("Show b first too") |
| Muted dotted lines | Component legs of the table row the reader points at, the length-5 circle, "into the rails" |
| Muted arc labeled θ, or a muted square corner | The angle between a and b, or a right angle |
| Ochre, 3px | The one element being taught: the guess ring, then a + b; c a; the shadow after Check; the flag ring on `span-reach`; the span line, or a ring at the origin, after Check on `span-shape` |
| Ink ring labeled "zero vector" | A zero vector, never an arrowhead; "a and b: zero vectors" when both are |
| Muted 1.5px arrows "a" (solid) and "b" (dashed) | On `span-reach`, the vectors the ink arrows "c a" and "d b" scale |
| Ink line with no head, ending at the edge | An arrow cut where it leaves the board; a head there would claim the vector ends at the edge |
| Small ink dot, no label | c a + d b on `span-reach`, whenever it is on the board |
| Muted dotted line edge to edge, labeled "span" | The span on `span-reach` after Check, when a and b line up |

Pink and blue never appear on this board: a vector is not μ or σ. Ochre marks exactly one element at a time (`ochreElement` in `describe.ts`); the handles are ink dots, and Mafs' focus ring is the site's focus color beside it. Board strings follow the notation registry in plain Unicode: ‖a‖ for a vector's length, |c| only for a number, "a · b" for the dot product and "c a" or "2 × a" for a multiple, never "c·a". A negative factor gets parentheses ("4 × (−1)"), lengths are exact or "√13 ≈ 3.6056", and angles are "exactly 45°" or "about 94.4°". The plane stays square at Mafs' default aspect ratio; don't copy `preserveAspectRatio={false}` from the Normal board to a vector board.

**Short arrows and crowded names** ([decision 0037](../decisions/0037-improvements-to-boards-and-pages.md)). `VectorBoard2D` and `VectorRank` share these rules, mostly in `vectorBoard/labelLayout.ts`:

- An arrowhead takes at most 0.55 of its arrow, and stays at least five line widths wide. Mafs draws every head eight line widths long, so on a phone a short arrow was all head. An arrow long enough for Mafs' own head keeps it.
- Two names never share a spot. Each name keeps its usual place until two would meet. Then a name moves along its arrow or to the other side, and where nothing is clear it lies over a line or a number, which can still be read. On the smallest planes a name with no place at all is left out on `VectorBoard2D`; the readouts have it.
- An axis number never loses its minus. When an arrow, a handle, a name or a shape covers the minus, the whole number is left out, or "−2" would read as 2 (`numbersWithoutMinus` in `vectorBoard/axisNumbers.ts`). A new kind of mark on `VectorBoard2D` must be added to `drawnMarks`, or it isn't counted.

**Numbers** follow the rule under [Function curves](#function-curves-functioncurve) and print through the same formatter ([decision 0029](../decisions/0029-vector-board-numbers-and-speech.md)): an exact value prints in full, a float prints "≈" and 4 places, and "≈" marks every rounded number and no exact one.

- A length made of half steps is exact when it can be: (1.5, 2) has length "2.5", and (1, 0.5) has length "≈ 1.1180".
- Roots are never simplified: √8, not 2√2, so a root matches the arithmetic beside it.
- **Angles are the one exception.** They keep 1 place and the word "about": "about 94.4°". Nobody reads degrees any finer.
- `vectorBoard/vectorNumbers.ts` writes every rounded number. `numberText` (`model.ts`) writes only whole and half steps, such as coordinates, weights and dot products. The weights that reach the flag on `span-reach` are plain fractions ("7/8 × a"). `npm run check:boards` fails on any other file in `vectorBoard/` that formats a number.

### Ranked arrows (VectorRank)

A query and up to four stored arrows, all from the origin, on the vector boards' plane ([decision 0030](../decisions/0030-vector-rank.md)):

| Marking | Meaning |
|---|---|
| Solid arrow named "q" or "cat": ochre, 3px, before Check; ink, 2.5px, after | The query |
| Ink dashed 2.5px arrow, named at its tip | A stored arrow, or its length-1 copy |
| Ochre segment between two tips | From the nearest stored tip to q's (`three-scores`) |
| Ochre dashed arrow | The most similar animal, where no average is drawn |
| Ochre solid arrow, the only one without a name | The average of all five (`shared-offset`, until it is subtracted) |
| Ochre dotted circle | Radius 1, under the length-1 copies |

- **One ochre element at a time** (`ochreOf` in `rankDescribe.ts`). There is none when there is nothing to point at: the winner is a tie, the arrow or the average has length 0, or the nearest tip is on q's. Pink and blue never appear.
- **Names sit at the tips,** not beside the shafts as on VectorBoard2D, because stored arrows often share a line with the query, where a name beside the line would fit two arrows. `rankLayout.ts` tries 24 places on each of four rings around the tip, nearest ring first. It wants every name nearest its own tip, with no other arrow between the two, because a name behind an arrow reads as that arrow's ([decision 0037](../decisions/0037-improvements-to-boards-and-pages.md)). Where names are packed they lie over a line instead, and a name never covers another name. An axis number under a name is left out: the readouts and the table give every coordinate.
- **Arrows on one line stay visible.** A stored arrow that lies on a query at least as long gets a casing, a line in the plane's color under its dashes, so they don't vanish in the query's solid ink. An ochre segment or average that runs along the query is drawn 7px wide under it and shows on both sides. An ochre segment one square long is drawn over the arrows instead, since an arrowhead and two handle dots would hide it. `rankMarks.ts` holds this order, and `npm run check:boards` measures that the ochre mark shows in every state that has one. The readouts also say when one arrow lies on another.
- **The length-1 view** draws a length of 1 as four grid squares, so the copies fill the plane. The axes carry only 1 and −1, and those numbers are drawn over the circle that runs through them. This view has no chalk note.
- **Numbers** follow the rule under [Vectors](#vectors-vectorboard2d). A cosine is exact when it can be ("16 ÷ (4 × 5) = 0.8") and otherwise printed with "≈". Rankings and ties are worked out on fractions, never on the printed numbers. Coordinates are whole, or fifths once the average is subtracted. A rounded number never stands inside an equation: the length-1 readout says "2 − 2 × cosine ≈ 0.1026".

### Scatter and regression (LinearRegression)

Dots, lines and misses on one square plane ([decision 0032](../decisions/0032-regression-board-ui.md)):

| Marking | Meaning |
|---|---|
| Ink dot | One child: height across, arm span up |
| Dashed line with two ringed handles: ochre, 3px, before the least-squares line is shown; muted, 2px, after | The line the reader moves |
| Solid ochre line, 3px | The least-squares line, once the reader has asked for it |
| Muted dotted 1.5px segment, straight up or down from a dot | That child's miss from the reader's line. It is cut at the plane's edge when the line has left the plane |

- **One ochre element at a time:** first the line the reader moves, with its handles, then the least-squares line. Pink and blue never appear.
- **Paint order** is misses, lines, dots, handles. The least-squares line covers the reader's where the two are the same, and the handles still show whose line lies under it.
- **A line that moves is named in the key above the plane,** never on the plane, where its label would run into dots and handles.
- **Colors are roles** (`ink`, `muted`, `miss`, `ochre`) in the scene, and `ScatterMarks.tsx` alone maps them to `plotColors`. Misses have a variable of their own, `--ms-reg-miss`, because in forced colors the grid takes the muted color and a miss can lie on a grid line.
- **Equal scales.** Both axes run from 107 to 168 cm on a square plane, so a slope of 1 is drawn at 45°. `preserveAspectRatio={false}` distorts nothing here, because the plane and the ranges are both square.
- **Numbers** go through `functionCurve/numbers.ts`. Every total, average, prediction and miss on `arm-span-loss` is exact, so the board shows no "≈".
- **Equations** come from `equationText`: "arm span = height − 2 cm". A slope of 1 and an intercept of 0 are left out, and a negative intercept is subtracted. A number with no exact decimal throws, because a rounded one would make the equation false.

### Function curves (FunctionCurve)

A curve, a ruler and the slope at a point ([decision 0020](../decisions/0020-function-curve-board.md)), and on the week-3 setups chains, areas, layers and a jar ([decision 0026](../decisions/0026-function-curve-float-curves.md)). `sigmoid-logit` ([decision 0034](../decisions/0034-function-curve-sigmoid-logit.md)) adds the logit and the log loss, and `honest-forecast` ([decision 0036](../decisions/0036-function-curve-honest-forecast.md)) the average charge for a forecast:

| Marking | Meaning |
|---|---|
| Ink solid 2.5px, one plot per piece | The curve; a corner stays sharp. In Slide, the slide, with the ground muted left of 0 |
| Dashed 2.5px with an ink end dot | The ruler (the pencil in Slide); ochre while no tangent is drawn, ink once it is |
| Muted dotted legs, "run 0.5" and "rise 1.25" | Rise over run; labeled only when \|h\| is at least 0.5 |
| Ochre solid 3px, labeled "tangent" | The tangent at the point, in Tangent and Slope curve, and in Logit and Loss |
| Ochre solid 3px through (0, 0), labeled "slope 0.5 line" | A line under the corner, while its switch is on; the tangent is not drawn then |
| Ink dot labeled "you" or "(1, 1)" | The point |
| Ink curve in the strip, open dots at a jump | The slope curve; no value is drawn at a corner |
| Ochre dashed 2px outlines, one group | The strips under the curve (`strips-to-area`, Strips) |
| `--ms-attention` fill under the ink curve | The area (`strips-to-area` on Area; `area-so-far` from 0 to To); a hatch under forced colors |
| Ink "top" tick on the x-axis; a lower panel with an ink value dot | The hill's top, and the area so far as a curve with its dot at To (`area-so-far`) |
| Ochre solid 2.5px, straight in pieces | The network's output (`stack-layers`) |
| Muted dotted 1.5px curves | The two units, while "Show the units" is on |
| Hollow ink 2px rings | The target dots a preset asks the output to pass |
| Ochre dot, muted dotted 1.5px reading lines to both axes | The jar's point, and where to read it off |
| Ochre dot labeled "(0.6, 0.46)", ink while the tangent is on | The forecast being tried and its average charge (`honest-forecast`) |
| Muted dotted 1.5px line up from the x-axis to the curve, labeled "honest" | The true chance of rain (`honest-forecast`, after Check) |
| Ochre solid 3px, the whole curve, labeled "tangent" | A straight line as its own tangent (`honest-forecast` on Absolute) |

Ochre marks at most one element (`ochreElement` and the families' marks files): exactly one in every state but `area-so-far` at To = 0, where the area has no width. Pink and blue never appear; the sigmoid is "sigmoid(x)", never σ. Where steepness is judged (x², ReLU, |x|) the view has equal scales; x³ and Loss declare unequal scales with numbered axes and use `preserveAspectRatio={false}`, so the drawing matches the edge test.

**Numbers** all go through `functionCurve/numbers.ts`, one rule: an exact value prints in full when it ends within 9 places ("13.125", "1,024"), else as its fraction and 4 places ("273/1024 ≈ 0.2666"); a float prints "≈" and 4 places ("≈ 9.9658"); so "≈" precedes every rounded number and no exact one. Slider stops are never rounded ("4/3"). A size that would print as 0.0000 (under 0.00005) reads "under 0.0001", and so does a positive exact value that rounds to 0 ("p/q, under 0.0001"); a negative value that rounds to 0 throws.

**Float curves** (2ˣ, 10ˣ, eˣ, 3ˣ, the three logs, sigmoid, tanh, GELU, and for `sigmoid-logit` the logit and the two log losses; `floatCurves.ts`) are float64 functions with their own slope functions. A float curve is plotted from where it leaves the view, so log x leaves the bottom edge as a steep line, never a jump, and the logit leaves both; a log is never drawn or stated at x ≤ 0, and the rulers that would reach there are left out of the slider. Exactness comes from the inputs: 2ˣ at 0 with h = 1 has slope exactly 1, so "1.0000" never stands in for 1. Float rulers shorter than 0.25 state the slope only.

**Strips and area.** Each strip is an ochre outline (one group, so one ochre element); a strip of height 0 still counts in the total. The area is `--ms-attention` at a 0.28 fill opacity, drawn under the ink curve, which keeps at least 3:1 over the blend in both themes (checked by `npm run check:boards`). In forced colors the fill, which would be lost, gives way to a hatch.

**The log scale** (the jar's Log scale, on Doubling and Tenfold only): Mafs has only linear coordinates, so the plane draws log_b of the candies on a linear view, with a gridline at every whole power. Mafs numbers nothing on that y axis; the gridline labels ("1", "1,024") are placed by the label layout like any other label, and always kept.

**A sigmoid read by a probability** (`sigmoid-logit`, [decision 0034](../decisions/0034-function-curve-sigmoid-logit.md)). Four stages on three planes:

| Stage | Across, up | Curve | Ochre |
|---|---|---|---|
| Ruler | z, p | sigmoid(z) | The ruler |
| Tangent | z, p | sigmoid(z) | The tangent, slope p(1 − p) |
| Logit | p, z | logit(p), the same point with the axes swapped | The tangent, slope 1 ÷ (p(1 − p)) |
| Loss | z, loss | −log sigmoid(z) when y = 1, −log(1 − sigmoid(z)) when y = 0 | The tangent, slope p − y |

- **Exactness keyed by a probability grid.** The reader picks p from nine exact values, so what the page teaches is computed from p and printed exactly: the height, the three slopes, the odds. z = logit(p) is a float, exact only at p = 0.5, and so is everything measured on the plane: ruler ends, rises, ruler slopes, logits and losses. So "slope 0.1875" stands beside "z ≈ 1.0986".
- The axis names are drawn on every plane, because no axis is x or y, and the swap from "z, p" to "p, z" is the point of the Logit stage.
- On the Logit plane the board writes its own axis numbers, each on the side of its axis the curve leaves free. A number keeps to its side: it moves farther out there, or is left out. 0.5 has none, because the curve crosses the axis through its spot.
- On Loss the point's label is its loss alone ("≈ 0.2877"); the readout above gives z.

**A curve that is the answer** (`honest-forecast`, [decision 0036](../decisions/0036-function-curve-honest-forecast.md)). The board draws the average charge against the forecast q, for three rules.

- **The curve is hidden until Check.** Its lowest end answers the question, so before Check the plane holds only the axes and one ochre dot. Nothing in the board's markup, its name or the kept room of its live lines hints at the curve either; `npm run check:boards` scans every state before Check.
- **A straight line is its own tangent.** On Absolute the Tangent switch turns the curve itself ochre and heavier and gives it the word "tangent". A tangent drawn as usual would cover the curve and run past a forecast of 1. The other rules draw the usual tangent, with its word on the higher side of the dot where there is room.
- **The "honest" line** marks the true chance, because the picture alone can't: on Log, at forecasts of 0.6, 0.7 and 0.8 the averages are only about 2px apart on a phone. The sentence above the plane says the same in words, so the label may give way.
- **Two planes.** Absolute and Squared share one with equal scales, so a slope of −0.4 looks like −0.4. Log has its own, with unequal scales, and its curve runs off the top at both ends. Both reach below the x-axis far enough for its numbers in large text.
- **Exact and rounded.** Every charge and average under Absolute and Squared is exact. Log charges and averages are floats with "≈", so its average line gives only the result: a reader who multiplied the rounded charges could get another fourth place. Its slopes are exact fractions, "−260/19 ≈ −13.6842".

**Axis numbers give way to the lines that cross them.** A number is left out where a dot or the ochre straight line passes through its box (decision 0020). On the week-3 setups a strip outline, the ochre output line and every muted dotted line strike numbers too: the units, and the ruler's rise and run legs on every preset of every week-3 board, ReLU and the chain board included. The plotted curve and the reading lines never do: the curve is the subject, and a reading line points at its number on purpose. A page's goal or answer number is never left out. The derivatives board's numbers don't change.

## Discrete boards (EventSpace)

Discrete sample spaces are HTML tables, not Mafs plots (decision 0011). They follow the same color rules with these conventions:

| Marking | Meaning |
|---|---|
| `--ms-highlight` fill, 3px solid `--ms-attention` border, "A" tag | In event A, the event of interest |
| 2px dashed `--ms-board-ink` outline inset 3px, "B" tag | In event B, the world you condition on |
| Muted ink text and a thin diagonal strike | Outside the set "Look at" focuses on, or ruled out by "Shrink the world to B" (never opacity on text) |
| Dotted ink outline and the word "missed" | An outcome the reader left out, after Check |

Pink and blue never appear: an event is not μ or σ. Tags and words double every marking, so nothing depends on color. Probabilities are shown as an unreduced count, then the reduced fraction, then two decimals ("3 of 4 outcomes. P(A) = 3/4 = 0.75"), in plain Unicode, never KaTeX.

Compare mode follows these wording rules:

- The verdict is words alone: "Independent: yes." or "Independent: no.", never green and red, an icon, or pink and blue. An event of probability 0 gets "Independent: yes, but only because B can't happen." (or A, or neither).
- Exclusivity is its own line, decided from the sets: "Mutually exclusive: no, A and B share 3 outcomes, {H2, H4, H6}."
- The product line prints decimals only when the two sides differ, so the reader sees by how much: "P(A and B) = 1/12 (≈ 0.08), but P(A) × P(B) = 1/12 × 1/2 = 1/24 (≈ 0.04): not equal." An equal line has none: "P(A and B) = 1/4, and P(A) × P(B) = 1/2 × 1/2 = 1/4: equal." Whole numbers never get decimals. The conditional line follows the same rule.
- A weighted face's note ("2/12") is board ink, like every other number. It writes units out of the jug the way the die-pour board does; cell names say "2 of 12 units".

### Discrete distributions (DistributionBoard)

DistributionBoard draws a random variable as stacked tiles, one tile per outcome, in columns by value ([decision 0012](../decisions/0012-distribution-board.md)). It is HTML like EventSpace and follows the same color rules with these conventions:

| Marking | Meaning |
|---|---|
| Ink tiles, ink plank, ink axis | The outcomes, grouped by the number each one gets. Bars carry no color of their own |
| Ochre wedge under the axis, labeled "your pencil" | The reader's guess for the mean. Ochre because it is "look here", never pink: a guess is not μ |
| `--ms-attention` border and `--ms-highlight` fill on a tile and its stepper row | The outcome the reader is pointing at, from stepper focus or hover |
| Pink triangle labeled "μ = …" and a dashed pink guide to the axis | The mean, drawn only once it is shown (after "Balance it", or from the start on a spread setup) |
| Blue span labeled "σ = …", with dotted ink arms labeled "1 away" | The standard deviation and each bar's distance from μ, only while "Show the spread" is on |
| Dashed ink span labeled "Before: σ …" | The previous preset's σ, for comparison |

Pink and blue appear only on the setups that are teaching μ and σ. `candy-build` and `coins-heads` use neither, because they come before μ and σ are taught. Every marking has a label or a word beside it, and the plank's tilt is always stated in a sentence ("The plank tips down on the right"). Tilt is a fixed 6 degrees toward the heavy side; the pencil never tips the plank until "Balance it". Tiles are die pips or coin faces in the Pictures view and the outcome's label otherwise, and the chart itself is `aria-hidden`.

Number format, one rule per kind of number (all in `describe.ts`, plain Unicode, never KaTeX):

| Kind | Format | Example |
|---|---|---|
| A chance in a readout or the table | Count, reduced fraction, two decimals | "3/6 = 1/2 = 0.50" |
| A chance in a Check or goal sentence | Count and reduced fraction; the decimal only when nothing reduces | "3/6 = 1/2", "1/6 ≈ 0.17" |
| An amount computed from the bars (μ, variance, σ, distances) | Reduced fraction, then the decimal with trailing zeros dropped | "μ = 7/2 = 3.5 candies", "σ = 2 candies" |
| The pencil, and anything measured from it | Two decimals, the same as the slider's readout | "your pencil at 3.50", "1 − 1.50 = −0.50" |

"≈" appears only when the decimal is rounded. A whole number has no fraction chain ("6/6 = 1").

**Family and density modes** ([decision 0018](../decisions/0018-distribution-families-and-density.md)) draw plain ink columns instead of tiles, on a fixed scale per setup with gridlines labeled in a gutter (dotted; a solid one where a setup asks). A scale never follows the bars, so two presets compare on one scale. The one ochre element is the read column (`--ms-highlight` fill, `--ms-attention` border) or, on `sand-interval`, the shaded stretch with ochre edges. Pink μ and blue σ appear only on `binomial-spread` and on `sand-interval` after its switch; `coins-binomial` and `sand-pour` use neither. Any nonzero chance draws at least a 2px stub. The density curve is an inline SVG stretched over the column area, so it holds no text; every label is HTML. Bins, curve, ticks, shaded edges and marks share one mapping along the ruler.

| Kind | Format | Example |
|---|---|---|
| A fair-coin chance | Count, reduced fraction, two decimals | "210/1024 = 105/512 ≈ 0.21" |
| Any other binomial chance | Two decimals in sentences, four in the table | "≈ 0.39", "0.3874" |
| A nonzero chance too small to show | "under 0.01", or "under 0.0001" in four-place tables; never "≈ 0.00" | "1/1024, under 0.01" |
| An amount (μ, variance, p) | `amountText`: whole, else up to 3 decimals, else the fraction and two decimals | "2.5", "19/400 ≈ 0.05" |
| σ | "√" and the variance as `amountText` writes it, parenthesized when a fraction | "√2.5 ≈ 1.58", "√(9/16) = 0.75" |
| Sand shares and heights | Fractions; positions and widths in cm | "7/32 of the sand", "7/16 per cm", "0.25 cm" |
| Counts and powers | Grouped counts, never grouped fractions; superscript powers, spoken "to the power" | "1,024 sequences", "1024/1024", "2¹⁰" |

**Count and sums modes** ([decision 0027](../decisions/0027-distribution-board-counts-and-sums.md)) keep the family mode's columns, gutter and fixed scale (0 to 1/2 on every count setup, 0 to 0.2 on `two-dice-sum`, 0 to 1 on `dice-pairings`) and add these markings:

| Marking | Meaning |
|---|---|
| Ink 45° hatch with an ink outline, labeled "12+" or "16+" | The lump: the "K or more" column, holding the whole rest of the tail. Its label is always kept, end-aligned to the column area's right edge |
| Dashed ink outline over the columns | On `stars-slices` after Check, the Poisson chances with λ = 3; on `geometric-memory` after Check, the chart from the start, shifted along by the misses. Neither is a ghost: the ghost is still the previous preset's σ |
| Dotted ink outline, no fill | A column that can't happen now: on `geometric-memory`, a roll already missed |
| Dotted `--ms-attention` box at the baseline, no fill | The dotted ochre stub: the read column when its chance is exactly 0, so the read stays visible |
| `--ms-attention` ring and `--ms-highlight` fill on grid squares | The squares of the read total, one ochre group with its column |
| Faint inset `--ms-board-axis` outline on a square | A pair that can happen; a dotted, empty square can't happen on Copy or Mirror |

Each chart has exactly one ochre element in every state (the read column, the read lump, the stub, or the read total's group), except a chart the gate still covers, which draws nothing. Pink μ appears only on `poisson-rate`, `geometric-memory`, `first-six` and `dice-pairings` (the last two after Check), and blue σ only on `poisson-rate`, `geometric-memory` and `dice-pairings`; λ and p are ink. Nothing animates on these charts.

**Running totals and curves** (`DistributionCurve`, [decision 0035](../decisions/0035-distribution-curve.md)) keep the columns, gutter and fixed scales and add these markings. A running total always has the scale 0 to 1:

| Marking | Meaning |
|---|---|
| Ink treads joined by dotted ink risers | The running total of a count, as stairs. It holds level between values and jumps at one; the dotted riser isn't part of it |
| Filled ink dot at a step's top, hollow dot at its bottom | "At most k" includes k, so the filled dot is the total at k. A very small step shows only the filled dot |
| Ink curve from 0 to 1 | The running total of a density, a smooth ramp |
| Hatched block at the top right, from the last bar's total up to 1 | The lump as the last riser (First six): the climb never reaches 1 at a bar |
| Ochre guide, with an ochre ringed dot on the stairs or a bar, or a hollow ochre ring on a curve or ramp | The reading. The guide is drawn under the ink, so it never hides a tread or a riser. Between values, and when reading back from a chance, its own end is the mark |
| Hatched ink column labeled ">40" | The share of waits past 40 minutes, one slot wide, its height the share ÷ 2.5, so its area is its chance |
| Dotted ink line in place of the curve | The minutes already waited: they can't happen now |
| Dashed ink outline raised 0.125rem over the curve | On `bus-memory` after Check, the starting curve moved along by the wait. Raised, so both lines show where they coincide |
| Ochre shaded stretch with two ochre edges | The stretch whose area is the chance |
| Filled ochre dot, 0.75rem | On `beta-flips`, the tallest point; the flat curve has none |

Each state has one ochre element, except a covered chart and the flat curve on `beta-flips`, which have none. Pink μ and blue σ appear only on `bus-wait` and `beta-sure`, while "Show the mean and spread" is on. Dots are HTML, sized in rem and capped by the column's width, so neighbors never touch; lines are one SVG stretched over the column area, which holds no text and no dot. Nothing animates.

**The chance rule,** in one line: an exact chance prints exactly and a rounded one prints "≈" and 4 places, so "≈" marks every rounded number and only those. All of it lives in `chanceNumbers.ts`, built on `boardText`:

| Kind | Format | Example |
|---|---|---|
| An exact chance with a denominator up to 10,000 | The fraction, then "=" and the decimal when it ends within 4 places, else "≈" and 4 places | "5/16 = 0.3125", "1/6 ≈ 0.1667" |
| An exact chance with a larger denominator | The expression it came from, then "≈" and 4 places; the fraction never prints | "(5/6)¹⁵ ≈ 0.0649" |
| A float chance (every Poisson chance) | "≈" and 4 places | "≈ 0.0498" |
| A chance too small to show | "under 0.0001"; an exact zero is "0" and the sentence says why | "under 0.0001", "can't happen with 4 slices" |
| A float chance that rounds to 1 (DistributionCurve) | "above 0.9999", never "1.0000" | "is above 0.9999" |
| A height or variance with a denominator over 10,000 (DistributionCurve) | "≈" and 4 places, only after its name or expression | "Tallest at 2/7: ≈ 2.5500" |
| A sums chance | Squares counted out of 36 (or 6), reduced, no decimal | "6/36 = 1/6", "6/6 = 1" |
| e's exponent | A caret and parentheses, since λ = 5.5 has no superscript form | "e^(−3)" |
| Other whole powers | Superscript digits | "(5/6)¹⁵", "3ᵏ" |
| A running total | F(x) and the chance rule; a step's two levels are both fractions or both powers | "F(2.5) = 11/16 = 0.6875", "from 1 − (5/6)⁵ to 1 − (5/6)⁶" |
| The lump's chance | Its own relation, P(X ≥ K), never P(X = K); a tail sum or the closed form, never 1 minus the rest | "P(T ≥ 16) = (5/6)¹⁵ ≈ 0.0649" |

"≈ 0.0000", "−0", "1.0000", "e-" notation and more than 4 places can't print: the formatter throws, and the tests sweep every reachable value. Mark labels in the chart keep the published marks' 2 places ("σ ≈ 1.73"); the readouts beside them carry 4.

**Spoken powers** are built from their parts as visible and spoken pairs, never by rewriting the visible text: "e^(−3)" is "e to the minus 3", "(5/6)¹⁵" is "the quantity 5 over 6, all to the power 15", "3!" is "3 factorial", "F(2.5)" is "F of 2.5", "Beta(4, 2)" is "Beta of 4 and 2", and "≈" is "about". `spokenMath.ts` is not involved, so the published boards' spoken lines don't move.

### Data summaries (DescriptiveStats)

DescriptiveStats draws a short list of numbers as dots on a value-positioned axis ([decision 0015](../decisions/0015-descriptive-stats-board.md)). It is HTML like EventSpace and DistributionBoard and follows the same color rules with these conventions:

| Marking | Meaning |
|---|---|
| Ink dots, stacked when values tie or sit closer than a dot | The values. Dots carry no color of their own |
| `--ms-highlight` fill in an `--ms-attention` ring | Look here: the reader's pick, the child being moved, or Ana's marks. Never text |
| Pink triangle labeled "mean …" or "μ = …", with a dashed pink guide | The mean, only once it is shown (after Check on `class-lineup`) |
| Ink diamond and the word "median" | The median, an order statistic, so ink |
| Blue capped span labeled "σ = …"; a blue double line labeled "s …" | σ (÷ n) and, beside it, the sample s (÷ n − 1) |
| Dashed ink span labeled "Before: σ …" | The previous preset's σ |
| 2px ink box, 1px muted whiskers, dashed ink fences | The box plot: Q1 to Q3, the median line, Tukey fences at 1.5 × IQR |
| Solid ink ring with "IQR"; dashed ink ring with "z" | Flagged by the IQR rule; flagged by the z-score rule |
| Pink "mean" stub at 0, blue "σ" stubs at ±1 | The z-score row's reference marks |
| An arrow with its number at the right edge ("1,000 →") | A value past the axis, in the off-chart lane |

Definitions are the same on every statistics page: NumPy's linear quantiles, σ dividing by n (np.std) and s by n − 1 (pandas' .std()), "no mode" when two or more different values all appear equally often (a list whose values are all the same has that value as its mode), and a strict test against the fences. Pages say where readers' tools differ.

Number format (all in `describe.ts`, plain Unicode, never KaTeX):

| Kind | Format | Example |
|---|---|---|
| Whole numbers of 1,000 or more | Grouped with commas | "1,206 / 9 = 134 cm" |
| An exact amount | Trailing zeros dropped | "103.6", "4.5" |
| A rounded amount | "≈" and two decimals | "σ ≈ 7.68 kg" |
| A square root | Exact when the variance is a square, otherwise rounded | "√64 = 8 cm", "√72 ≈ 8.49 cm" |
| A min–max score | Unreduced, reduced, decimal | "15/18 = 5/6 ≈ 0.83" |

## Code (Expressive Code)

Code uses the **tuned full** palette: familiar editor-style highlighting with every color chosen so it can't be mistaken for μ, σ or "look here", even with color blindness.

| Token role | Light | Dark | Style |
|---|---|---|---|
| Keywords, built-ins, f-string braces, decorators | `#461f62` | `#b182ff` | Regular; decorators italic |
| Strings | `#0d4a22` | `#81a567` | Regular |
| Numbers, `True`, `None`, CONSTANTS | `#6c1f03` | `#f6781e` | Regular |
| Comments and docstrings | `#464236` | `#ac9879` | Italic |
| Names, calls, operators, parameters | `#1e2725` | `#f2f0ea` | Regular |
| Background | `#f6f8f7` | `#1f2423` | |
| Line numbers | `#5f6d69` | `#8b9692` | |
| Highlighted lines (`{4-5}` in a fence) | Band `#f5ebc1` with an ochre `#8a5a00` edge | Yellow `#f3d36b` edge only | |

In dark mode highlighted lines have no visible band, because any band pushes the dark token colors under 5.5:1. Diff markers (`ins`/`del`) still use Expressive Code's defaults; avoid them in teaching code until they get palette colors.

Rules:
- **Code wraps, never scrolls sideways.** Wrapped lines keep their indentation (`defaultProps: { wrap: true, preserveIndent: true }` in `ec.config.mjs`).
- **Nothing in a code theme is bold.** Bold is reserved for the μ/σ markers.
- **No blue and no pink in code themes.** Those hues belong to σ and μ.
- **Every token color is at least 5.5:1** against the code background, so Expressive Code's automatic contrast fix never changes it. `npm run check:design` enforces this.
- **Line numbers keep the palette colors.** `ec.config.mjs` sets `gutterForeground` and `gutterHighlightForeground` itself, because Expressive Code otherwise fades line numbers with alpha to about 3.6:1. `npm run check:design` asserts both.
- Dark-mode code ink (`#f2f0ea`) is deliberately brighter than body ink: the body ink sits too close to μ for color-blind readers.

### μ and σ in code

A small Expressive Code plugin (`src/design/ec-meaning-markers.mjs`) wraps identifiers named `mu`, `sigma` and their variants (`mu_hat`, `sigma_hat`, `TRUE_MU`) in `.ms-mu` / `.ms-sigma` spans. They are bold, in the meaning color, with a 1px inset ring and a faint fill. Occurrences inside strings and comments are left alone.

Name variables `mu` and `sigma` in teaching code so the markers apply.

### Runnable code

Use `PyRunner` for code the reader should run (see [components.md](components.md)). Keep PyTorch examples display-only and pair them with a runnable NumPy version: the browser runtime can't load PyTorch.
