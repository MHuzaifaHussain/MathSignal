# 0037: Improvements to boards and pages: phones, large text, the keyboard and the ear

Status: accepted, 2026-12-29, in full since the browser, NVDA and high-contrast passes of 2026-12-30. Amends [0009](0009-single-sources-of-truth.md) (a source's places are shown page by page), [0014](0014-vector-board.md) and [0029](0029-vector-board-numbers-and-speech.md) (arrowheads, names, axis numbers, grab circles, and "minus" said in words), [0016](0016-bayes-board-presets-and-table.md) (a readout pair may break on the narrowest trays), [0019](0019-normal-distribution-z-mode.md) (the numbers on the rulers), [0020](0020-function-curve-board.md) and [0026](0026-function-curve-float-curves.md) (axis numbers, a press on the hidden plane, and what the live region keeps), [0030](0030-vector-rank.md) (names and axis numbers), [0032](0032-regression-board-ui.md) (units and the table), [0034](0034-function-curve-sigmoid-logit.md) (the point's coordinates), [0035](0035-distribution-curve.md) (one verdict's words) and [0036](0036-function-curve-honest-forecast.md) (room for the tangent's line).

## Context
While the week-3 boards were built and checked, faults turned up that also touch pages already published. Most of them show on a phone, in large text, from the keyboard or in a screen reader. Each is small. Together they decide whether a reader can trust what is on the board: a number that lost its minus, a name beside the wrong arrow, a button that moves away under a finger.

They are fixed in one go and recorded here once, instead of in every board's own record. The rule for what may change on a published page was strict: exactly the improvement, and nothing else. Every page or board state that a change can reach was compared before and after.

## Decision

### Boards: what is drawn
1. **An arrowhead takes at most 0.55 of its arrow,** and stays at least five line widths wide. Mafs draws every head eight line widths long, so on a phone a short arrow was all head and showed no direction. An arrow whose own head already fits keeps it, and at 1,280 px that was every arrow in a walk through the vector pages. A line drawn under an arrow ends where a shortened head begins.
2. **Two names never share a spot, and on the ranking boards no name stands behind another arrow.**
   - A name on another name can't be read; a name on a line or a number can. So where nothing is clear, a name lies over a line. On the span setups two names met in 3,921 of 191,598 layouts tried, and now in none.
   - On the other vector setups each name had one fixed place. On a 440 px plane that put two names on one spot in 1,345 of 8,281 states of `trips-add` with its numbers on, 259 of 363 of `cart-push` and 6,579 of 14,641 of `align`; now in none. Where two names would meet, each may move along its arrow or to its other side; where none meet, nothing moves. If a very small plane has no room for all of them, one is left out, since the readouts name everything.
   - On the ranking boards "shark" could stand behind lion's arrow and read as lion's name. A name now keeps to its own side of every other arrow, and off the tip of the average's arrow, the one without a name. In 25 of 600 states of `animal-map` on a 270 px plane a name stood behind another arrow, and in about 159 of 979 of `shared-offset`; now in one state in all ([0030](0030-vector-rank.md) item 5 has the order of the rules).
   - On `sigmoid-logit`, coordinates written across the y-axis seemed to belong to the empty corner of the ruler's dotted legs. When the ruler runs toward the axis, they now stand beside the point. A phone has no room for that, so there they stay past the axis.
3. **Axis numbers give way evenly when they would run together.** Large text turned them into "0.250.50.75" or "−5−4−3−2−1". Now every second number stays, or every third, counted from 0, on the function, vector, ranking, bell and z-score boards. Both rulers of the z-score board drop the same ticks, and the mean stays. The rule measures the numbers at the plot's own size, so a plot with room is unchanged. On the vector boards it also acts at 320 px with an ordinary font, where 2 px stood between the numbers.
   - 0 always stays, so the search for numbers with room always ends. An early version left it to the numbers' room alone, and on the narrowest planes the z-score page froze.
   - On the vector and ranking boards a negative number is left out when something covers its minus: an arrow, a handle, a name, the other route on `trips-add` or a shape on `city-walk`. "−2" without its minus reads as 2. A line across the digits alone leaves them readable, so such a number stays.
   - The forecast board's axis name "q" moves up where it stood against the number 1 and read "1q", and the "cm" on the z-score rulers moves in where the plot's edge cut it.

### Boards: what the reader presses
4. **Controls stay where they are between two presses.**
   - A sleeping board is as tall as the board that wakes. The server doesn't know the page's width and wrote every square plane 343 px tall, so 19 of the 22 boards tried jumped up by 18 px at 375 px, and by 73 px at 320 px, as they loaded. The square now holds from the start, and once awake it still grows with a handwritten note under it.
   - The forecast board keeps the room of the tangent's line ([0036](0036-function-curve-honest-forecast.md) item 7), and the ranking boards draw their switch, step buttons and presets right under the plane ([0030](0030-vector-rank.md) item 6).
   - Every other vector board draws its step buttons right under the plane too. Under the readouts, the first press after a preset moved them, because the preset's own lines went: by up to 151 px on `span-reach` and 200 px on `city-walk`, on a phone. Now they never move. The readouts take no focus, so the drawn order is still the order of Tab.
   - Reset stays beside Table view, and the table opens under both. An open table used to push Reset to the next line; closing it brought Reset under the pointer, where a double click wiped the board. When a table scrolls in its box, Tab reaches the table before Reset, although it is drawn after it.
5. **A press takes the dot under it.** On the vector boards two dots can stand one square apart, about 25 px on a phone, where the grab circle of one covered the other. The circles now end short of the next grid point.
6. **A slider's knob keeps clear of its label.** At the lowest stop it stood 1 px from the last letter of a long label, and its focus ring lay on that letter. The track now starts half a rem later, where the label shares its row.

### Boards: what the reader hears
7. **A mouse press on a hidden plane doesn't move focus into it.** The planes of the boards with sliders are hidden from screen readers, because sliders, readouts and announcements say the same in words. A press still put focus on a handle, and Edge then listed every loose number in the drawing. Dragging is unchanged. One thing goes: the arrow keys no longer move such a handle after a click on it. No board ever offered that, and the slider does the same from the keyboard. The vector boards' handles have names, take focus and move with the arrow keys as before.
8. **The live region is emptied when a board answers.** The boards on the calculus, activation functions and z-score pages kept the last "Not yet: …" there after the reader had passed Check, so someone browsing to the end of the board met a line that was no longer true. The verdict takes focus and is read there, as before.
9. **Lines that say what they mean.**
   - A message that comes twice is heard twice. A board empties its live region and refills it, and 50 ms between the two was too short: NVDA took the same text for unchanged, so a second refused press for the same reason was met with silence, on every board. Tried with six gaps, NVDA missed every repeat at 50, 100 and 150 ms and none at 200, 300 and 500 ms. The gap is now 300 ms.
   - On the vector boards a run of quick steps that ends at the edge first says where the arrow is, then, once, that it can't go further. Before, only the refusal was said.
   - A negative number standing alone in a table cell, a step row or a weight slider is said with "minus", because some screen reader settings skip the sign.
   - Several equal arrows are named in one sentence, the average with them if it is the same arrow. Five of them used to take ten sentences.
   - The average is "the arrow without a name", not "the ochre arrow", because in high contrast it has another color.
   - The scope line on `bus-wait` names the preset once: "That verdict is for the preset Every 10 minutes."

### Boards: tables, units and print
10. **Numbers stay whole.** On the regression board a number keeps its "cm" or "cm²" on the same line. The ranking boards' cells don't break inside "(−2, −1)" or after "≈", and the 1 in "Scale to length 1" stays with its word.
11. **A table that scrolls in its box keeps its caption in view,** and the regression table keeps every line between its rows. In print the ranking boards drop their step buttons, and the regression table no longer leaves its header alone at the foot of a sheet. A program longer than a sheet may break between sheets, with its file name beside its first lines.

### Pages
12. **Punctuation stays with its formula.** A browser may break a line on either side of a formula, so a full stop could start a line alone, or an opening parenthesis end one. On the 48 pages with formulas that happened 29 times at 1,280 px, 67 times at 375 px and 149 times at 320 px with a 24 px font; now never. A build step (`src/design/formula-marks.mjs`) puts the formula and the marks that touch it in one span that doesn't break. A long formula still breaks between its other pieces. The build reads every finished page and fails on a loose mark (`src/design/loose-marks.mjs`).
13. **Quotes beside a formula point the right way.** Astro's typographer can't see formulas, so six quotes on five pages were curled the wrong way. A step after it (`src/design/formula-quotes.mjs`) turns only the quotes that touch a formula, inline code, `Var` or `Cite`, and the build fails if one beside a formula or inline code still points the wrong way.
14. **Headings keep their words whole.** At 320 px with a 24 px font, 28 of 50 titles broke inside a word ("Embeddi / ngs"). Below the width where the longest word fits, a heading now follows the width of the page. It never gets smaller than the text under it. At 375 px and wider with an ordinary font nothing changes.
15. **References show what the page uses.** A page used to print every place the whole site takes from a book: up to 4,400 characters. Now each place names the pages that use it, and a list prints only its own. No place was dropped. `npm run check:content` refuses a shared note over 650 characters, and a page that cites such a source without a place of its own.
16. **Pages, bars and boards fit the narrowest pages.** At 188 px with a 24 px font, a phone at 200% zoom with enlarged text, 38 of 50 pages scrolled sideways, by up to 123 px, and at 320 px with that font 4 did. Now none does, whatever is open on it. At 320 px with an ordinary font, and on wider pages, nothing moves. A fold's label takes a line of its own under "Go deeper:", and the controls under a plane may get narrower than their usual minimum. Before, they were cut off or pushed the page sideways. BayesTheorem's readouts, cut off at 188 px with an ordinary font too, may break inside a pair. A long name beside the step buttons, such as "Your guess" or "goldfish", takes a line of its own on narrow boards with large text.
    - **The theme's bars.** "On this page" was wider than the page, and the menu button lay over the search. On pages up to 10.5rem wide their paddings shrink, the menu button is 44 px, and the current heading's name, which had no room for a letter, is left out. Below 320 px, or there with a larger font, the site's name was cut to "Math" or "M". The logo stands alone then, and a screen reader still hears the name.
    - **Tables, grids and cups scroll in their own box.** On half of the pages the board cut off the end of something at 320 px with a 24 px font: the last columns of a folded table, the die's 5 and 6 in the grid of outcomes, the buttons of the last cup. Below 320 px, or there with a larger font, the Table view fold scrolls ([0017](0017-table-view-fold.md)), with a tab stop and a name while it does ([0024](0024-focusable-scroll-boxes.md)). The grid and the cups scroll without one, since their buttons take focus, and an arrow key brings the whole cell into view.
    - **Steppers and the code runner.** A row of the candy steppers puts the count beside its face and the minus and plus under them. The runner's status goes under its button, where an empty one takes no room. Line numbers give the code its room back, and a long file name wraps.
    - The forecast board vanished from pages narrower still, because its axis name "average" was wider than the plane and that counted as an error. Now a label wider than its plane is left out on planes under 76 px. From 76 px on it still stops the board, on purpose: there it is a mistake in the setup.
    - The regression board's plane takes the whole frame when the frame is at most 6rem wide, without the numbers beside it. They had left it 18 px of 90.
17. **Every row of a text table has a header.** Markdown writes plain cells only, so a screen reader that moved down a column never said which row it was in. A build step (`src/design/row-headers.mjs`) makes the first cell of each row its header; on this site the first column always names the row. It looks as before. Considered: a mark in the page for tables that want it, which every new table could forget.
18. **On a phone each symbol of the notation table is a small block:** the symbol and how to say it on one line, the meaning under them at full width. Three columns had left the meaning about 126 px, so 20 symbols took 6,900 px. Over all pages the notation is 44% shorter at 375 px, and the same as before on wider pages.
19. **Focus stays in sight in the "On this page" panel.** Shift+Tab through a long list put the focused link under the fixed header.
20. **Long program output takes focus while it scrolls,** because Safari gives such a box no tab stop of its own.

## Consequences
- **What the pages pay,** all of this together (gzip level 9, without React's client script, against the build with the last week-3 board):

  | Pages | Growth |
  |---|---|
  | vectors, dot product, linear combinations and span | 0 requests, 2,478 bytes |
  | the five pages with FunctionCurve boards | 0 requests, 465 to 523 bytes |
  | home, normal distribution, z-scores | 1 request, 691 bytes; the z-scores page total 1 request, 960 bytes |
  | every other page with a board | 0 requests, 87 to 187 bytes |

  [0035](0035-distribution-curve.md)'s Consequences hold every page's account.
- The bell's extra request is the file with the axis-number rule, which it didn't load before.
- The stylesheet that every page loads grows by about 1,060 bytes, 470 of them for item 16's bars, tables and steppers. The punctuation step adds about 420 bytes of HTML to a page with formulas. The shorter reference lists make pages up to 9.9 KB of HTML smaller, before compression.
- A name on a vector or ranking board may lie over a line or an axis number more often than before.
- With a 24 px font at 320 px a title is 32 px, beside body text of 29 px. Every title shrinks there, also one without a long word, because CSS can't see the words. Its weight and the space around it still set it apart.
- Every slider track beside a label is 8 px shorter.
- A new citation of a source with places needs a place for its page.
- Known limits:
  - In Safari a mark can still part from a link or emphasis that ends in a formula.
  - At 188 px, and at 320 px with a 24 px font, a few marks hang up to 9.5 px into the page's empty margin, because the formula fills its line.
  - A title with a word longer than "memorylessness" would break again on pages narrower than 375 px. No check guards that. On the narrowest pages, where a heading has reached the size of the text, any long word may break, as in the text.
  - At 188 px with a 24 px font the board still cuts 1 to 3 px off two labels, on the descriptive statistics and linearity of expectation pages.
  - At 188 px with a 32 px font a page with a fold open may still scroll sideways, by up to 11 px, and boards may cut off the end of a label. At 320 px with a 48 px font no page scrolls sideways, but a board may cut off a label.
  - Where the outcome grid scrolls, its row names scroll away with it. Every cell says its own outcome.
  - The bars' rules name classes of Starlight's, which an upgrade may rename. `npm run check:boards` fails then.
  - In the states the tests try, one arrangement of the five animals has no room for a name on its own side of every arrow. At 320 px with a 24 px font some of their names lie on handles, and at 188 px on each other. The readouts say all of it.
  - NVDA walked the new boards and the six published vector boards on 2026-12-30, and Windows' own high contrast was looked at on the new ones. A real phone, Safari and VoiceOver are still to be tried.

## Alternatives considered
- **An arrowhead cap of exactly one half.** It would also change arrows on a full-size board, by a pixel or two and for nothing. **Heads scaled evenly** left the smallest arrows with no visible head.
- **Smaller axis numbers,** hard to read for the very reader who asked for large text. **Numbers at the ends only** take away the grid's count, and **a rule by page width** is wrong as soon as the font changes.
- **Leaving every crowded name out.** The readouts name every arrow, but the picture would no longer say which is which. **Writing "average" at its arrow's tip** made 278 of 601 states of `shared-offset` crowded on a 325 px plane, against 207. **Moving names off lines too** would have changed most states of the published boards for little.
- **Leaving out every number that a mark touches.** It took most of the small numbers off the animal map.
- **Taking focus away again after a press on a hidden plane.** The browser still lists the drawing for a moment.
- **Saying the verdict in the live region too.** It would be spoken twice.
- **Padding after a slider's label.** It wrapped a label on a crowded tray.
- **Trays that scroll sideways on the narrowest pages.** They hide controls and need a tab stop of their own.
- **For tables on the narrowest pages:** cells that break anywhere split numbers ("0.0/02001"), and smaller type is hard to read for the very reader who asked for large text.
- **For punctuation:** a word joiner character, or `nowrap` around the formula with wrapping inside, didn't hold in the browsers tried. `nowrap` around the whole formula stops long ones from breaking. Moving the marks into the formulas by hand means 2,800 places, and a screen reader would read them as math.
- **Curling quotes by hand.** The next page would bring the fault back. **A typographer of our own** is a new dependency, and could turn quotes that are right.
- **Hyphenated titles.** They depend on a dictionary the browser may not have. Soft hyphens would have to be typed into every new title.
- **No places in the reference lists at all.** A reader who wants to check a claim is served by the section and page.
