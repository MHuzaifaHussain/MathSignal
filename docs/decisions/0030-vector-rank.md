# 0030: VectorRank: a query and stored arrows, ranked by dot product, cosine and distance

Status: accepted, 2026-12-27, in full since the browser, NVDA and high-contrast passes of 2026-12-30. Proposed 2026-12-24. Amends [0014](0014-vector-board.md), whose Consequences expect later vector pages to add setups to VectorBoard2D. Amended by [0037](0037-improvements-to-boards-and-pages.md) (where names may stand, short arrowheads, and axis numbers that give way).

## Context
Two pages compare one query arrow with several stored ones. "Dot product vs cosine vs Euclidean distance" asks which of three arrows each measure picks, and its opening gives three different answers. The embeddings page places animals on a map, asks which is most and least similar to cat, and then shows what happens to cosines when every arrow points roughly the same way.

VectorBoard2D holds exactly two vectors, a and b. A query with three or four stored arrows, one guess per question and a switch of view would add state that none of its other setups reads. Its tests also pin the list of its seven setups, their slider weights and their ochre elements, in asserts that aren't rewritten.

## Decision
1. **A second island, `VectorRank`, with its own setup registry in `vectorRank/`** (amends 0014). Pages write `<VectorRank client:visible setup="three-scores" />` inside `<div class="not-content">`.
   - It isn't a kind inside VectorBoard2D's registry: three pinned lists and the two-vector state rule that out.
   - VectorBoard2D could load a rank board when it is given a rank id, and no test forbids it. It is rejected on cost. When [0035](0035-distribution-curve.md) measured that route on DistributionBoard's pages, each published page paid 2 to 3 more requests and 459 to 627 bytes gzip, against 1 request and 330 bytes for a second island.
   - Those figures are another board's, so this board's own cost is measured, with a limit: at most 1 more request and 459 bytes gzip on each of the three published vector pages. Past 459 bytes, the cheapest price of the rejected route, the reason for a second island no longer holds. Every other page with a board may grow by at most 1 request and 0.5 KB for the entry, and 3 requests and 1.0 KB for the page total. Past a limit the work stops for a decision. The three vector pages passed theirs, and the growth was accepted on 2026-12-25 (Consequences).
2. **An exact model.** Arrows are whole-number vectors, or fifths once centered. A cosine is exact when the product of the two squared lengths is a rational square; otherwise it is a float printed with "≈". Every comparison is made on Fractions, so a tie is a true tie, and ties are kept rather than broken.
3. **Three setups.**

   | Setup | Page | Arrows | Guess |
   |---|---|---|---|
   | `three-scores` | dot product vs cosine vs distance | q; x₁, x₂, x₃ | the winner of each measure |
   | `animal-map` | embeddings | cat; dog, lion, goldfish, shark | most and least similar to cat |
   | `shared-offset` | embeddings | the same animals, moved | the largest cosine with cat |

   Each setup declares its guess rows, with a measure and a direction for each. Check is one-shot (`once`). The verdict is cleared by any change to an arrow, preset or view, because it speaks of the arrows it judged. A preset stays pressed through a change of view, since no arrow has moved. What a preset teaches is told against Start ("Compared with Start, every arrow moved 3 west."), never against "before", because presets can be pressed in any order.
4. **Two switches of view, after Check.**
   - **Subtract the average** (`shared-offset`) moves every arrow back by the average of all five. It is refused, with a reason, when that would push an arrow off the board, and the tips can't be moved while it is on.
   - **Scale to length 1** (`three-scores`) draws a length-1 copy in each arrow's place, four grid units long, with the circle of radius 1 dotted in ochre. The axes carry only 1 and −1, drawn over the circle that runs through them. The tips can't be moved while it is on. It is refused, with a reason, while q is the zero vector, and a stored zero vector has no copy. It was to be the first cut if the board was too tall or the work ran late; it was built (item 8).
5. **Labels sit at the arrow tips, and marks along the query stay visible.**
   - A label tries 24 places on each of four rings (10, 14, 20 and 26 px from the tip), nearest ring first, and on each ring the arrow's own direction first. The rings are boxes, not ovals, because a name is a box: an oval put a slanted name as little as 4 px from its tip, on the handle.
   - It may lie over its own arrow, though the layout first tries to keep it off the arrowhead. It lies over another arrow's line only when no clear layout is found, and never on another label. An axis number that a label covers gives way.
   - A name reads as the nearest tip's, and as the name of the arrow it stands behind. So the layout first looks for places where every name is nearest its own tip and no other arrow runs between the two ([0037](0037-improvements-to-boards-and-pages.md)). If there are none, it tries more places, a little farther out, and then lets another tip be up to 4 px nearer. Where names are packed they lie over a line instead, where they can still be read. The average's arrow has no name, so other names keep off its tip, and the readouts call it "the arrow without a name".
   - The tests count the drags in which no clear layout is found, and that count may not grow.
   - A stored arrow lying on a query at least as long gets a casing in the plane's color, so its dashes stay visible. This is worked out from the arrows as drawn in the current view.
   - The ochre segment and the average arrow are drawn at the bottom, wider where they lie along the query, so ochre shows on both sides of the ink. The most similar arrow is drawn above the query.
   - An ochre segment one grid square long is drawn above the arrows and below the handles, at its normal width. On a small plane the arrowhead and the two handle dots would otherwise cover it.
6. **The drawing reuses VectorBoard2D's pieces.** The plane is `PlaneFrame` and `Arrow`, exported from `VectorPlane.tsx`; the tables are `ValueTable` with its `fit` box ([0027](0027-distribution-board-counts-and-sums.md) item 18); the step buttons are `AxisStepper`. So there is no new file with a `<Mafs>` element and no new kind of table under Table view. The verdict names each question the reader missed. The first readout is the winner line or the ranking, above the arithmetic.
   - Everything the reader presses again and again is drawn right under the plane: the switch, the Move choice with its step buttons, then the presets. The verdict and the readouts come below them. The first move clears the verdict, and moves, presets and switches change the readouts' length. With both above the controls, a second press at the same spot landed on something else.
   - In the page the verdict and the readouts come first, and only the styles draw the controls above them. Check moves focus to the verdict, so the next Tab reaches the controls that Check has just opened. With the controls first in the page, a keyboard reader was put past them.
   - Two more rooms are kept so that no control moves. The status line keeps room for its wording in the other view. After Check the handwritten note keeps its room while it has nothing to say, because on a board up to 15rem wide it stands between the plane and the buttons.
   - The grab circle around a tip ends short of the next grid point, on every vector board and at any size. A square is 24.5 px on a 320 px page and 29.5 px on a 375 px one, so with a circle of 30 px on every side a finger on dog moved cat, one square away. The published span board had the same fault on its "Nearly lined up" preset.
   - A run of step presses is said once, after its last press. When the run ends at the edge, the board first says where the arrow is, and then that it can't go further. VectorBoard2D does the same.
7. **One ochre element per state; no pink or blue.** The named exceptions have nothing to draw: a tie, an arrow of length 0, and a distance of 0.
8. **Heights and chunk sizes are measured and recorded here.** If a `three-scores` state passes 1,320 px at 375 px with the table folded, the tallest any published VectorBoard2D setup measured, Scale to length 1 is cut. None does, so it stays.

## Consequences
- Heights at 375 px with the table folded, over the opening, the verdicts, the presets and the refusals:

  | Setup | Before Check | After Check, tallest | With its switch on, tallest |
  |---|---|---|---|
  | `three-scores` | 856 px | 1,309 px, all three missed | 1,042 px, a tie |
  | `animal-map` | 833 px | 1,144 px, cat moved to (−5, 5) | no switch |
  | `shared-offset` | 722 px | 1,357 px, the switch refused; 1,347 px after a wrong guess | 1,045 px, cat moved to (2, 1) |

  The estimates ran from 700 to 1,230 px. All are over the 480 px goal, as every VectorBoard2D setup is.
- Widest tables at 320 px, against the tray's inner width of 254, 238 and 222 px at 16, 20 and 24 px default fonts:

  | Setup, after Check | 16 px | 20 px | 24 px |
  |---|---|---|---|
  | `three-scores` | 441 px | 551 px | 661 px |
  | `animal-map` | 374 px | 467 px | 561 px |
  | `shared-offset` | 406 px, the average subtracted | 508 px | 610 px |

  A table that doesn't fit scrolls in its own box, and the page never scrolls sideways.
- The island's own chunk is 14,098 bytes, and with every chunk it loads it is 22 requests and 75,421 bytes (gzip level 9, a production build with the lab page, at the time of [0037](0037-improvements-to-boards-and-pages.md)). Only pages with this board load it.
- **The published pages pay for it,** each on its entry and its page total alike unless the row says otherwise (production build, gzip level 9, without React's client script, against the build before this board):

  | Pages | Growth |
  |---|---|
  | vectors, dot product, linear combinations and span | 1 request, 1,110 bytes |
  | the five pages with FunctionCurve boards | 1 request, 207 to 227 bytes |
  | the eight pages with DistributionBoard | 1 request, 100 bytes; page totals 1 request, 94 to 142 bytes |
  | every other page with a board | nothing |

  - The vector pages pass item 1's 459 bytes. Two islands now share the plane, the step buttons, the label search and the setups, so these leave VectorBoard2D's chunk for one of their own.
  - A trial build before the board was written showed 1 more request and 1,091 bytes, and the owner accepted that. The finished board adds 19 bytes more. The second island was still the cheaper route: loading the rank board from inside VectorBoard2D cost the same pages 2 more requests and 2,343 bytes in a trial build. A third route, in which VectorRank imports the `VectorBoard2D` module itself, was estimated at 1 request and 444 bytes. It wasn't built: it needs an import line that is there only for the bundler, and every rank page would load about 2.5 KB of VectorBoard2D that it doesn't use.
  - [0035](0035-distribution-curve.md)'s Consequences hold the account of every page, board by board.
- Crowded drags: the states in which no clear layout is found when one arrow is moved to each place on the board, starting from the opening and from each preset, by the plane's size:

  | Setup | States | 270 px | 325 px | 400 px | 440 px |
  |---|---|---|---|---|---|
  | `three-scores`, from Start | 482 | 17 | 7 | 5 | 3 |
  | `three-scores`, from All three agree | 481 | 5 | 3 | 1 | 0 |
  | `three-scores`, from Move the origin | 481 | 4 | 0 | 0 | 0 |
  | `three-scores`, from Double x₃ | 482 | 11 | 3 | 2 | 1 |
  | `animal-map` | 600 | 18 | 15 | 9 | 6 |
  | `shared-offset` | 601 | 206 | 164 | 84 | 60 |
  | `shared-offset`, the average subtracted | 378 | 1 | 1 | 0 | 0 |

  In the first version only `shared-offset` had any: 27, 11, 7 and 3. The rest came with [0037](0037-improvements-to-boards-and-pages.md)'s rule that no name may stand behind another arrow, where it could be read without effort but as the wrong arrow's name. "Crowded" is meant strictly: a name less than 8 px from another, touching a line or an arrowhead, or with another tip more than 4 px nearer already counts. At these sizes no name lies on another or leaves the plane in any state.
- The ochre mark shows at least 10 px² in every state that has one, at 270 and 325 px, with every arrow, head, handle and casing counted as covering it. `npm run check:boards` measures this without a browser.
- The published VectorBoard2D setups render what they did before, checked byte for byte against the fixtures [0029](0029-vector-board-numbers-and-speech.md) leaves behind. When the shared pieces were taken out of the vector board, it was compared with the version before in 580,350 states on all seven setups, and in 20,838 renders of the plane and the step buttons: nothing differed.
- Every number prints through the formatter [0029](0029-vector-board-numbers-and-speech.md) chose, `functionCurve/numbers.ts`. No rank setup prints an angle.
- Before Check the arrows have no handles and no step buttons, because they are the question. After it, one row of step buttons moves the arrow named by the Move choice. The handles take the pointer, and are named and move with the arrow keys as well.
- Known limits:
  - In the crowded states a name lies over another arrow's line.
  - On a 188 px wide page with a 24 px default font, an eight-letter name or the step buttons are wider than the board.
  - NVDA and Windows high contrast were tried on this board on 2026-12-30. A real phone is still to be tried; finger drags were emulated.
- [components.md](../design-system/components.md), [math-plots-code.md](../design-system/math-plots-code.md) and [accessibility.md](../design-system/accessibility.md) hold the island, its setups and views and how to add one, labels at tips, the casing, and the order of the controls.

## Alternatives considered
- **A rank mode inside VectorBoard2D, loaded lazily.** One component name for pages to write, but every published vector page pays for the branch (item 1).
- **Extending VectorBoard2D's state with a list of vectors.** It breaks three pinned lists and rewrites the reducer that every published setup runs on.
- **Two presets of the `align` setup, one pair at a time.** No new board, but it can't show three measures picking three arrows at once, which is the page's question.
- **Labels named beside the arrows' shafts,** as on the span setups. Some of them, such as x₃ on the opening, where it lies on q, find no clear spot on a phone.
- **An inset plane for the length-1 view.** A second Mafs plane and a taller board.
- **Zooming the plane for the length-1 view.** Every label helper would need to know a second view.
