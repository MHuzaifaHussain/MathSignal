# 0032: The regression board's UI: setup families, an HTML frame around the plane, and exact r and Huber lines

Status: accepted, 2026-12-25, in full since the browser, NVDA and high-contrast passes of 2026-12-30. Proposed 2026-12-24. Amends [0022](0022-regression-board-model.md): it adds the UI that record left for later, replaces its 2-place rounding of r and ρ, and reverses its rejected Huber line for one setup. Items 8 to 12 are built in week 4. Amended by [0037](0037-improvements-to-boards-and-pages.md) (units, the table and a press on the hidden plane).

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

   Each family has its own setups, reducer, strings and scene. The `line` family is imported directly; the others will load lazily. The old nine-point board is gone, and with it the R² = 1 it reported when every y is equal.
2. **`<Mafs>` stays in the island file,** which hands the plane to each family's board as a prop. A family describes what to draw as plain data, a `Scene`, so views, marks and snapping are tested without a browser.
3. **Axis numbers, axis names, the key and the labels of fixed marks are HTML,** placed by percent around and over the plane. Panning, zooming, padding and aspect correction are switched off in Mafs, or the numbers would stop matching the dots. A line the reader can move is named only in the key above the plane. "Your line" can take 3,136 positions, and a label on it would keep running into dots and handles. Marks that stay put, such as ages, teams and the mean point, are labeled on the plane (built in week 4; `arm-span-loss` has none).
4. **The verdict sits above the plane, and nothing comes between the plane, the live lines and the sliders.** The reader sees the line, its total and the control together. The published boards put the verdict last. On `arm-span-loss` the reader's own total is in the live lines, not in the verdict, because the reader goes on moving the line.
   - The live lines keep room for their longest text, so no control moves while a slider does. One shared component does this, `guided/LiveLines.tsx`, made to serve [0036](0036-function-curve-honest-forecast.md)'s board too.
   - The kept room comes from a hidden copy of the longest text that wraps like the visible line. It isn't read aloud, and before the commit it never holds a text the reader can't reach yet.
5. **The sliders are the keyboard path; the handles are a pointer shortcut** (0022 item 1). The plane is hidden from screen readers. The status line, live lines, verdict and table say what it shows.
6. **One ochre element at a time.** Before the commit it is what the reader moves; after it, what the page is about. On `arm-span-loss` that is the reader's line, then the least-squares line. Exceptions are named per setup.
7. **A verdict says only what stays true however the reader moves on.** When the data on screen is no longer the data a verdict speaks of, a scope line under it says so (built in week 4). On `arm-span-loss` the data never change and the verdict leaves the reader's line out, so it needs none.
8. **New readouts use 4 places** (built in week 4). This replaces 0022's 2-place `roundedAwayFromOne`. r and ρ are rounded from the exact r² with whole-number arithmetic, and take more places rather than read 0 or ±1: "r ≈ −0.99996".
9. **A Huber line on `outlier-pull`** (built in week 4). 0022 rejected one because it has no closed form. On this setup the threshold δ is fixed and one point moves, so the line can be found exactly: mark each miss as inside ±δ, above or below; solve the two linear equations those marks give; mark again until nothing changes. A result is accepted only if the misses, each capped at ±δ, add up to 0 and so do their products with height. That balance condition proves it is the best line.
10. **"Predict height" swaps the axes in place** on `arm-span-guess` (built in week 4).
11. **`anscombe` prints rounded values only** (built in week 4), a named exception to exact values printing exactly.
12. **On `runners`, two or more tied groups are listed by time and rank** (built in week 4), without the runners' numbers: "Ties: 42 s (rank 4.5) and 52 s (rank 7.5)." The table has the numbers, and the sentence stays short.
13. **Heights and chunk growth are measured and recorded here.** If a state of `arm-span-loss` passes 1,166 px at 375 px with the table folded, its chalk note is cut. Each published page may grow by at most 1 request and 0.5 KB gzip for its board's entry, and 3 requests and 1.0 KB for the page total. Past a limit the work stops for a decision.
14. **A finger drags a handle on every board that has one,** without scrolling the page. Both handles here move only up and down, the direction in which a phone scrolls. The plane has `touch-action: pan-y`, so that a swipe on it scrolls the page. Mafs sets `none` on a handle, but a handle is an SVG group and browsers ignore the property there, so the page took the drag over. The published boards had the same fault.
    - `letFingersDragHandles` (`planeLines.tsx`) listens to `touchmove` on the element around the plane and stops the scroll only for a single finger that started on a handle. `useSquarePlane` calls it; the bell and the z board, which size their plane another way, pass it as a `ref`.
    - It listens to the move and not to the start, because stopping `touchstart` also stops the tap that puts focus on a handle.
    - It lives in `planeLines.tsx` because in a file of its own it cost eight published pages a second extra request.
    - `npm run check:boards` follows each island's imports and fails on a board that draws a handle without it.

## Consequences
- Heights of `arm-span-loss` at 375 px with the table folded: 986 px before the reveal and 1,028 px after it, in every state (estimated at 890 and 1,000 px). The first version measured 961 and 981 px; keeping each number on one line with its unit made some lines wrap once more ([0037](0037-improvements-to-boards-and-pages.md)). Both are over the 480 px goal, as 0022 expected for every setup, and under the 1,166 px at which the chalk note would have been cut, so it stays.
- Widest table at 320 px, against the tray's inner width of 254, 238 and 222 px at 16, 20 and 24 px default fonts:

  | `arm-span-loss` | 16 px | 20 px | 24 px |
  |---|---|---|---|
  | Before the reveal | 390 px | 488 px | 586 px |
  | After it | 596 px | 745 px | 894 px |

  It scrolls in its own box, with the caption and the Child column in view, and never widens the page. In print it shows in full and never leaves its header alone at the foot of a sheet.
- The island's own chunk is 6,672 bytes; with every chunk it loads it is 19 requests and 50,588 bytes (gzip level 9, a production build with the lab page, at the time of [0037](0037-improvements-to-boards-and-pages.md)). Only pages with this board load it.
- Growth of the published pages, this board and the finger drags together, against the build before them (production build, gzip level 9, without React's client script). Entry and page total grow alike unless the row says otherwise:

  | Pages | Growth |
  |---|---|
  | home, normal distribution, z-scores | 1 request, 461 bytes; the z-scores page total 0 requests, 160 bytes |
  | the five pages with FunctionCurve boards | 1 request, 248 to 264 bytes |
  | the three vector pages | 1 request, 259 bytes |
  | the six pages with DescriptiveStats | 1 request, 156 bytes |
  | the eight pages with DistributionBoard | 0 requests, 38 bytes; page totals up to 2 requests and 318 bytes |
  | every other page with a board | nothing |

  Every page is within item 13's limits. The stylesheet, which every page loads, grows by about 370 bytes (gzip level 9). [0035](0035-distribution-curve.md)'s Consequences hold the account of every page, board by board.
- The new tests add little to `npm run check:boards`: their slowest block takes about 7 seconds.
- The kept room was measured on the built component in Microsoft Edge, with this board's lines and the forecast board's planned ones, at widths from 120 to 476 px and default fonts of 16, 20 and 24 px: in 160,920 layouts no text was taller than its room.
- Finger drags were tried in Edge's touch emulation at 375 px, up, down, right, left and slanted, on every handle of the 17 setups that then had one. Before, the page took over 69 of 115 drags; now none. A tap still focuses the handle, and a swipe on the empty plane still scrolls. Not yet tried on a phone or in Safari.
- Known limits:
  - A pinch that starts on a plane doesn't zoom the page, as before this change.
  - On `corner` and `exp-slope` the page can still shift by 20 to 74 px during a drag to the side. Text elsewhere on the board changes height, and the browser moves the page to keep its place.
  - A mouse click on a handle made Edge list the hidden plane's texts for screen readers, here and on the published boards. [0037](0037-improvements-to-boards-and-pages.md) fixed it in `Board`.
  - NVDA and Windows high contrast were tried on this board on 2026-12-30; VoiceOver is still to be tried.
- Week 4 adds its heights and chunk sizes as a dated amendment. Its first commit stores what `arm-span-loss` renders, so the later families are proven to leave it alone.
- The tests check setups one by one and never pin the list of setups or files as a whole, so week 4 can add to them.
- If week 4 runs late, "Predict height" is cut first, then the Huber line.
- [components.md](../design-system/components.md), [math-plots-code.md](../design-system/math-plots-code.md) and [accessibility.md](../design-system/accessibility.md) hold the rebuilt board and how to add to it, a marking table for scatter plots, `LiveLines`, the sliders as the keyboard path, and the finger drags. `math-plots-code.md` no longer names `LinearRegression` as a board that uses `handleLabels`.

## Alternatives considered
- **One reducer for all eight setups.** Its state would hold a line, nine points, a selected child and a stage, most of them meaningless in any one setup.
- **One island per family,** as FunctionCurve has. Each would need a `<Mafs>` of its own in a new file, which the pinned list forbids.
- **Shifted coordinates,** so that Mafs' own axis lines land on 110. The numbers would sit inside the plot, over the dots and the reader's line.
- **Labels on moving lines.** They would have to clear nine dots, two handles and the numbers at every size. A key in words works at any width.
- **A list of signed misses in the verdict.** Nine numbers with no child to hold them to. They are in the table.
- **Two tables after the reveal.** The reader compares two misses of the same child, so both lines share one table.
- **The Huber line shown before Check** on `outlier-pull`. The question is which line still moves, and a third line on the plane would help answer it.
