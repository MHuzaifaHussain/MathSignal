# 0029: VectorBoard2D: 4-place numbers, spoken numbers and the city-walk re-pin

Status: accepted, 2026-12-25, in full since the browser, NVDA and high-contrast passes of 2026-12-30. Proposed 2026-12-24. Amends [0014](0014-vector-board.md) (how lengths and angles print, and how board lines are spoken), [0021](0021-norm-balls-and-normball-model.md) (the `city-walk` copy is no longer provisional) and [0024](0024-focusable-scroll-boxes.md) (its script also covers this board's tables). Amended by [0037](0037-improvements-to-boards-and-pages.md) (lone negative numbers and the weight sliders are said with "minus", and arrowheads, names and axis numbers give way on narrow planes).

## Context
The vector norms page uses VectorBoard2D's `city-walk` setup and prints lengths such as √8 ≈ 2.8284. The other boards print every rounded number to 4 places since [0026](0026-function-curve-float-curves.md), but VectorBoard2D still rounds to 2 (0014: "√13 ≈ 3.61"), through a formatter of its own. That formatter also marks an exact value as rounded: the vector (1.5, 2) has length 2.5, and the Table view on `span-reach` prints "≈ 2.50".

Speech has a similar gap. A screen reader says "≈" as "almost equal to", and may skip "√", "×", "=" or "−". The other boards say these in words; VectorBoard2D does so only for the bars, max, the dot product, fractions, û and θ.

Three published pages use this board: vectors, the dot product, and linear combinations and span. A change to its formatter changes what they show, and `scripts/check-boards.mjs` pins much of that output word for word, in a file whose asserts are otherwise only ever added to. So this record also says which published strings change, and how the rest is proven unchanged.

## Decision
1. **One formatter** (amends 0014). VectorBoard2D prints through FunctionCurve's `functionCurve/numbers.ts`, reached through a thin adapter, `vectorBoard/vectorNumbers.ts`.
   - Exact values print exactly. A decimal that ends within 9 places prints in full; any other exact value prints as a fraction and its rounding ("9/41 ≈ 0.2195"), a form that none of the seven setups needs. The weights that reach the flag on `span-reach` stay plain fractions, as before: "7/8 × a + 11/8 × b".
   - Floats print "≈" and 4 places: "√13 ≈ 3.6056". A float within 1e-12 of a rounding boundary throws, as in 0026 item 2.
   - "≈" marks every rounded number and nothing else. A length with half-step coordinates that is exact prints exact: "2.5", not "≈ 2.50".
   - Radicands stay as computed (√8, not 2√2), so they match the arithmetic on the page.
2. **Angles keep 1 place,** a recorded exception: "about 94.4°". Nobody reads degrees to 4 places. `angleText` is the only function that prints them, and it throws within 1e-9 of a 1-place boundary.
3. **Symbols are said in words.** On every line and in every rounded table cell "≈" is said "about". Every other symbol is said in words too, on `city-walk` and on the published setups: "equals", "plus", "minus", "times", "at most", "2 squared", "the square root of 8".
   - Three kinds of text stay as they are: the column names of the Lists stage ("a + b is the column 4, 5"), the slider values ("scale d, −0.5"), and a negative number that stands alone, as in a coordinate cell, a step row or a slider's readout ("−2"). Since [0037](0037-improvements-to-boards-and-pages.md) the last two are said with "minus" as well, because some screen reader settings skip the sign; only the column names are left as written.
   - The note under a refused step is said as the announcement of that step says it: "a can't go further east: a plus b would leave the board."
   - A few sentences garble when read symbol by symbol, so they are reworded for speech. On `city-walk`, "‖v‖₂ = √(2² + 2²) = √8 ≈ 2.8284" is said "The L2 norm of v equals the square root of the sum of 2 squared and 2 squared, which equals the square root of 8, about 2.8284". On `span-shape`, the verdict that uses two formulas as nouns gets one verb per clause: "b, which equals minus 2 times a, points exactly opposite a, so every c a plus d b, which equals c minus 2d, all times a, stays on the line through a."
4. **`city-walk` is re-pinned** against the vector norms page (amends 0021's status note). Its visible copy is unchanged but for the numbers, "L∞" is spoken "L infinity", and the note calling the copy provisional goes. NormBall's numbers stay provisional, and NormBall's UI gets a record of its own when its pages are specified.
5. **Both folded tables scroll in a focusable box while they overflow** ([0024](0024-focusable-scroll-boxes.md)). Four-place lengths widen the coordinate table and `NormTable`, so `.ms-vec-table-wrap` becomes a fit box: it scrolls inside the tray, takes a tab stop and its caption as a name only while it overflows, and shows in full in print.
6. **The published pages are proven unchanged but for the strings ruled here.**
   - Before any source change, the markup of the board's islands and a snapshot of all seven setups are stored in `scripts/fixtures/`. After it, every difference must belong to a named class of change, and old and new code are compared over the full sweep of states.
   - The asserts that pin the old strings are amended in three parts, one commit each, in this order, because each builds on the one before:

     | Part | What changes | Statements newly amended | Lines edited |
     |---|---|---|---|
     | (a) | 4-place numbers, and "≈" said "about" | 22 | 30 |
     | (b) | `city-walk`'s speech in words | 7 | 10 |
     | (c) | the same on the six published setups | 21 | 23 |

   - Each part has its list of edits and a proof: the old tests fail on the new code in exactly the statements the list touches, each edit is needed, and the old file plus the list is the new file.
   - The comparison's own rules changed once more after review, when the notes under refused steps and the `span-shape` verdict got their words: its classes, and three lines of its samples, one of them a comment. No other line that existed before was edited for this change.
   - A second set of fixtures is then stored, and [0030](0030-vector-rank.md) must match it byte for byte.
   - The markup capture can't see CSS. The fit box's `contain: inline-size` is proven only in the browser, at 320 and 375 px on the three published pages.
7. **Chunk growth on the published pages is measured, with a limit.** The three vector pages may grow by at most 1.5 KB gzip. Every other page with a board may grow by at most 1 request and 0.5 KB for the board's entry, and 3 requests and 1.0 KB for the page total. Past a limit the work stops for a decision. The three vector pages passed theirs, and the measured growth was accepted on 2026-12-25 (Consequences).

## Consequences
- The vectors, dot product and span pages show more digits, and their quotes of the board change in the same release.
- Growth of the published pages, entry and page total alike (production build, gzip level 9, without React's client script):

  | Pages | Before | After | Growth |
  |---|---|---|---|
  | vectors, dot product, linear combinations and span | 17 requests, 67,898 bytes | 17, 70,416 | 0 requests, 2,518 bytes (3.7%) |
  | the five pages with FunctionCurve boards | 17 to 20 requests | the same | 0 requests, 227 to 232 bytes |
  | every other page with a board | | the same | nothing |

  The vector pages were expected to grow by 0.8 to 1.3 KB, with a limit of 1.5 KB. The measured growth is past both, without a new request, and the owner accepted it. [0035](0035-distribution-curve.md)'s Consequences hold the account of every page, board by board.
- Heights of `city-walk` at 375 px with the table folded (0021 estimated 800 and 1,120 px)): 933 px before Check, on the pin (−5, −5), and 1,426 px after it, on Nested shapes with Blocks.
- Widest tables at 320 px, against the tray's inner width of 254, 238 and 222 px at 16, 20 and 24 px default fonts:

  | Setup | 16 px | 20 px | 24 px |
  |---|---|---|---|
  | `trips-add` | fits | 307 px | 369 px |
  | `trips-scale` | fits | 307 px | 369 px |
  | `cart-push` | fits | 307 px | 369 px |
  | `align` | fits | 307 px | 369 px |
  | `span-reach` | 276 px | 345 px | 414 px |
  | `span-shape` | fits | 307 px | 369 px |
  | `city-walk` | 272 px | 340 px | 408 px |

  A table that doesn't fit scrolls in its box, and the page itself doesn't scroll sideways: checked with the widest table open at 320 px in all three font sizes, and at 375 px. On `span-reach` the widest was sought over every a and b, with c and d at five values each.
- No other module in `vectorBoard/` formats a rounded number; a file scan in `npm run check:boards` enforces it. `numberText` stays for whole and half steps, such as coordinates, weights and dot products.
- The "L∞" choice now has a spoken name, "L infinity", which 0021 left open. The screen reader pass still has to confirm how it sounds.
- FunctionCurve's formatter now serves a second board, so a change to it is checked against both.
- [math-plots-code.md](../design-system/math-plots-code.md) and [accessibility.md](../design-system/accessibility.md) hold the number rule, the angle exception, the spoken symbols and what is left as written, and the second focusable table box.

## Alternatives considered
- **A copy of the rounding rules in VectorBoard2D.** A second formatter to keep in step with the first, where the aim is to have one.
- **Moving `numbers.ts` to a shared folder now.** The better home for it, but it touches FunctionCurve files that other work is editing. It can move later without changing any output.
- **Angles at 4 places.** One rule without an exception, but "94.3987°" suggests a precision that no reader uses.
- **Leaving the published setups at 2 places, with 4 on `city-walk` only.** No published string would change, but one board would follow two rules.
