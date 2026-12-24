# 0032: The regression board's UI: setup families, an HTML frame around the plane, and exact r and Huber lines

Status: proposed, 2026-12-24. Amends [0022](0022-regression-board-model.md): it adds the UI that record left for later, replaces its 2-place rounding of r and ρ, and reverses its rejected Huber line for one setup. Items 8 to 12 are built in week 4.

## Context
0022 built the regression board's exact model and data sets, and left the UI until its pages were specified. They now are: the loss functions page in week 3 and six pages in week 4 (correlation, simple linear regression, Pearson vs Spearman, correlation vs causation, Simpson's paradox, and MSE vs MAE vs Huber). They need eight setups. This record covers all eight, because the first one fixes the shared parts. `arm-span-loss`, for the loss functions page, is built first; the other seven follow in week 4.

Three facts shape the design:
- **`<Mafs>` can live only in `LinearRegression.tsx`.** `scripts/check-boards.mjs` pins the list of files that contain it.
- **Mafs numbers only the lines x = 0 and y = 0.** A view from 107 to 168 cm holds neither, so it would show no numbers.
- **No page uses the old board.** Replacing it changes nothing that is published.

## Decision
1. **`LinearRegression` is rebuilt in place, one island over four families** (0022 item 1). Pages write `<LinearRegression client:visible setup="…" />`. A family is a group of setups with the same shape of state:

   | Family | Setups | What the reader changes | Built |
   |---|---|---|---|
   | `line` | `arm-span-loss`, `arm-span-guess` | a line through two handles | the first now, the second in week 4 |
   | `move` | `arm-span`, `runners` | one point among nine | week 4 |
   | `groups` | `shoe-reading`, `team-practice`, `anscombe` | nothing moves; stages and presets | week 4 |
   | `pull` | `outlier-pull` | one child's arm span | week 4 |

   Each family has its own setups, reducer, strings and scene. The `line` family is imported directly; the others load lazily. The old nine-point board goes, and with it the R² = 1 it reported when every y is equal.
2. **`<Mafs>` stays in the island file,** which hands the plane to each family's board as a prop. A family describes what to draw as plain data, a `Scene`, so views, marks and snapping are tested without a browser.
3. **Axis numbers, axis names, the key and the labels of fixed marks are HTML,** placed by percent around and over the plane. Panning, zooming, padding and aspect correction are switched off in Mafs, or the numbers would stop matching the dots. A line the reader can move is named only in the key above the plane. "Your line" can take 3,136 positions, and a label on it would keep running into dots and handles. Marks that stay put, such as ages, teams and the mean point, are labeled on the plane.
4. **The verdict sits above the plane, and nothing comes between the plane, the live lines and the sliders.** The reader sees the line, its total and the control together. The published boards put the verdict last. On `arm-span-loss` the reader's own total is in the live lines, not in the verdict, because the reader goes on moving the line.
   - The live lines keep room for their longest text, so no control moves while a slider does. One shared component does this, `guided/LiveLines.tsx`, and [0036](0036-function-curve-honest-forecast.md)'s board uses it too.
   - The kept room comes from a hidden copy of the longest text that wraps like the visible line. It isn't read aloud, and before the commit it never holds a text the reader can't reach yet.
5. **The sliders are the keyboard path; the handles are a pointer shortcut** (0022 item 1). The plane is hidden from screen readers. The status line, live lines, verdict and table say what it shows.
6. **One ochre element at a time.** Before the commit it is what the reader moves; after it, what the page is about. On `arm-span-loss` that is the reader's line, then the least-squares line. Exceptions are named per setup.
7. **A verdict says only what stays true however the reader moves on.** When the data on screen is no longer the data a verdict speaks of, a scope line under it says so.
8. **New readouts use 4 places** (built in week 4). This replaces 0022's 2-place `roundedAwayFromOne`. r and ρ are rounded from the exact r² with whole-number arithmetic, and take more places rather than read 0 or ±1: "r ≈ −0.99996".
9. **A Huber line on `outlier-pull`** (built in week 4). 0022 rejected one because it has no closed form. On this setup the threshold δ is fixed and one point moves, so the line can be found exactly: mark each miss as inside ±δ, above or below; solve the two linear equations those marks give; mark again until nothing changes. A result is accepted only if the misses, each capped at ±δ, add up to 0 and so do their products with height. That balance condition proves it is the best line.
10. **"Predict height" swaps the axes in place** on `arm-span-guess` (built in week 4).
11. **`anscombe` prints rounded values only** (built in week 4), a named exception to exact values printing exactly.
12. **On `runners`, two or more tied groups are listed by time and rank** (built in week 4), without the runners' numbers: "Ties: 42 s (rank 4.5) and 52 s (rank 7.5)." The table has the numbers, and the sentence stays short.
13. **Heights and chunk growth are measured and recorded here.** If a state of `arm-span-loss` passes 1,166 px at 375 px with the table folded, its chalk note is cut. Each published page may grow by at most 1 request and 0.5 KB gzip for its board's entry, and 3 requests and 1.0 KB for the page total. Past a limit the work stops for a decision.

## Consequences
- Heights of `arm-span-loss` at 375 px with the table folded, before and after the reveal: measured in the browser pass. The estimates are 890 and 1,000 px, over the 480 px goal, as 0022 expected for every setup.
- The island's own chunk, the growth of each published page, and the CSS every page gains: measured in the browser pass.
- The time the new tests add to `npm run check:boards`: measured when they are built.
- Week 4 adds its heights and chunk sizes as a dated amendment. Its first commit stores what `arm-span-loss` renders, so the later families are proven to leave it alone.
- The tests check setups one by one and never pin the list of setups or files as a whole, so week 4 can add to them.
- If week 4 runs late, "Predict height" is cut first, then the Huber line.
- [components.md](../design-system/components.md), [math-plots-code.md](../design-system/math-plots-code.md) and [accessibility.md](../design-system/accessibility.md) gain the rebuilt board, a marking table for scatter plots, `LiveLines`, and the sliders as the keyboard path. `math-plots-code.md` stops naming `LinearRegression` as a board that uses `handleLabels`.

## Alternatives considered
- **One reducer for all eight setups.** Its state would hold a line, nine points, a selected child and a stage, most of them meaningless in any one setup.
- **One island per family,** as FunctionCurve has. Each would need a `<Mafs>` of its own in a new file, which the pinned list forbids.
- **Shifted coordinates,** so that Mafs' own axis lines land on 110. The numbers would sit inside the plot, over the dots and the reader's line.
- **Labels on moving lines.** They would have to clear nine dots, two handles and the numbers at every size. A key in words works at any width.
- **A list of signed misses in the verdict.** Nine numbers with no child to hold them to. They are in the table.
- **Two tables after the reveal.** The reader compares two misses of the same child, so both lines share one table.
- **The Huber line shown before Check** on `outlier-pull`. The question is which line still moves, and a third line on the plane would help answer it.
