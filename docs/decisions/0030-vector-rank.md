# 0030: VectorRank: a query and stored arrows, ranked by dot product, cosine and distance

Status: proposed, 2026-12-24. Amends [0014](0014-vector-board.md), whose Consequences expect later vector pages to add setups to VectorBoard2D.

## Context
Two pages compare one query arrow with several stored ones. "Dot product vs cosine vs Euclidean distance" asks which of three arrows each measure picks, and its opening gives three different answers. The embeddings page places animals on a map, asks which is most and least similar to cat, and then shows what happens to cosines when every arrow points roughly the same way.

VectorBoard2D holds exactly two vectors, a and b. A query with three or four stored arrows, one guess per question and a switch of view would add state that none of its other setups reads. Its tests also pin the list of its seven setups, their slider weights and their ochre elements, in asserts that aren't rewritten.

## Decision
1. **A second island, `VectorRank`, with its own setup registry in `vectorRank/`** (amends 0014). Pages write `<VectorRank client:visible setup="three-scores" />` inside `<div class="not-content">`.
   - It isn't a kind inside VectorBoard2D's registry: three pinned lists and the two-vector state rule that out.
   - VectorBoard2D could load a rank board when it is given a rank id, and no test forbids it. It is rejected on cost. When [0035](0035-distribution-curve.md) measured that route on DistributionBoard's pages, each published page paid 2 to 3 more requests and 459 to 627 bytes gzip, against 1 request and 330 bytes for a second island.
   - Those figures are another board's, so this board's own cost is measured, with a limit: at most 1 more request and 459 bytes gzip on each of the three published vector pages. Past 459 bytes, the cheapest price of the rejected route, the reason for a second island no longer holds. Every other page with a board may grow by at most 1 request and 0.5 KB for the entry, and 3 requests and 1.0 KB for the page total. Past a limit the work stops for a decision.
2. **An exact model.** Arrows are whole-number vectors, or fifths once centered. A cosine is exact when the product of the two squared lengths is a rational square; otherwise it is a float printed with "≈". Every comparison is made on Fractions, so a tie is a true tie, and ties are kept rather than broken.
3. **Three setups.**

   | Setup | Page | Arrows | Guess |
   |---|---|---|---|
   | `three-scores` | dot product vs cosine vs distance | q; x₁, x₂, x₃ | the winner of each measure |
   | `animal-map` | embeddings | cat; dog, lion, goldfish, shark | most and least similar to cat |
   | `shared-offset` | embeddings | the same animals, moved | the largest cosine with cat |

   Each setup declares its guess rows, with a measure and a direction for each. Check is one-shot (`once`). The verdict is cleared by any change to an arrow, preset or view, because it speaks of the arrows it judged.
4. **Two switches of view, after Check.**
   - **Subtract the average** (`shared-offset`) moves every arrow back by the average of all five. It is refused, with a reason, when that would push an arrow off the board, and the tips can't be moved while it is on.
   - **Scale to length 1** (`three-scores`) draws a length-1 copy of each arrow on the same plane, four grid units long, with the circle of radius 1 in ochre. It is the first cut if the board is too tall or the work runs late.
5. **Labels sit at the arrow tips, and marks along the query stay visible.**
   - A label tries 24 directions on four rings (10, 14, 20 and 26 px from the tip), nearest first. It may lie over its own shaft, never over another arrow's. An axis number that a label covers gives way.
   - The tests count the drags in which no clear layout is found, and that count may not grow.
   - A stored arrow lying on a query at least as long gets a casing in the plane's color, so its dashes stay visible. This is worked out from the arrows as drawn in the current view.
   - The ochre segment and the average arrow are drawn at the bottom, wider where they lie along the query, so ochre shows on both sides of the ink. The most similar arrow is drawn above the query.
   - An ochre segment one grid square long is drawn above the arrows and below the handles, at its normal width. On a small plane the arrowhead and the two handle dots would otherwise cover it.
6. **The drawing reuses VectorBoard2D's pieces.** The plane is `PlaneFrame` and `Arrow`, exported from `VectorPlane.tsx`; the tables are `ValueTable` with its `fit` box ([0027](0027-distribution-board-counts-and-sums.md) item 18); the step buttons are `AxisStepper`. So there is no new file with a `<Mafs>` element and no new kind of table under Table view. The verdict names each question the reader missed. The first readout is the winner line or the ranking, above the arithmetic.
7. **One ochre element per state; no pink or blue.** The named exceptions have nothing to draw: a tie, an arrow of length 0, and a distance of 0.
8. **Heights and chunk sizes are measured and recorded here.** If a `three-scores` state passes 1,320 px at 375 px with the table folded, the tallest VectorBoard2D measures, Scale to length 1 is cut.

## Consequences
- Heights at 375 px with the table folded, before and after Check on each setup and with each view switch on: measured in the browser pass. The estimates run from 700 to 1,230 px, over the 480 px goal, as every VectorBoard2D setup is.
- VectorRank's own chunk, and the growth of each published page: measured in the browser pass.
- Crowded drags at each plane size, counted on the built label layout: recorded when the board is built.
- The published VectorBoard2D setups render what they did before, checked byte for byte against the fixtures [0029](0029-vector-board-numbers-and-speech.md) leaves behind.
- Every number prints through 0029's `vectorNumbers.ts`. No rank setup prints an angle.
- Before Check the arrows have no handles and no step buttons, because they are the question. After it, one row of step buttons moves the arrow named by the Move choice, and the handles are a pointer shortcut.
- [components.md](../design-system/components.md), [math-plots-code.md](../design-system/math-plots-code.md) and [accessibility.md](../design-system/accessibility.md) gain the island, its setups and views, labels at tips, the casing, and the Move choice.

## Alternatives considered
- **A rank mode inside VectorBoard2D, loaded lazily.** One component name for pages to write, but every published vector page pays for the branch (item 1).
- **Extending VectorBoard2D's state with a list of vectors.** It breaks three pinned lists and rewrites the reducer that every published setup runs on.
- **Two presets of the `align` setup, one pair at a time.** No new board, but it can't show three measures picking three arrows at once, which is the page's question.
- **Labels named beside the arrows' shafts,** as on the span setups. Some of them, such as x₃ on the opening, where it lies on q, find no clear spot on a phone.
- **An inset plane for the length-1 view.** A second Mafs plane and a taller board.
- **Zooming the plane for the length-1 view.** Every label helper would need to know a second view.
