# Components

Every component reads colors from `--ms-*` tokens and works in both themes. Layout components are Astro (server-rendered, no JavaScript). Interactive pieces are React islands hydrated with `client:visible`.

In MDX, wrap React islands in `<div class="not-content">` so Starlight's prose styles don't leak in.

## Page structure

### `ConceptHeader` (Astro)
Opens every concept page, under the title Starlight renders. Prerequisites and objectives come from the page's frontmatter and `src/data/topics.mjs`, not from props.

| Prop | Type | Notes |
|---|---|---|
| `oneLiner` | `string` | One sentence that names the concept and says what it is |
| `difficulty` | `'beginner' \| 'intermediate' \| 'advanced'` | Shown as a plain word ("Level: beginner"), not a colored pill |

It renders, in order: the level, the one-liner, a "Before you start" list (each prerequisite from the topic registry with its one-line recap), "On this page you will" (the frontmatter `objectives`), and a skip line linking to the precise statement, formal definition, research frontier and references for readers who already know the basics.

### `WhyThisMatters` (Astro)
The ML relevance of the concept, after the everyday section. Paper surface set apart by its label "Why this matters in ML" and extra spacing, with no bar. Slot: one short paragraph.

### `FormalDefinition` (Astro)
A `<details>` panel (`id="formal-definition"`, summary "Formal definition, derivations and properties") on the sunk surface, holding `StepThrough` derivations and the properties table. A plain sunk band: no outline, no rounded corners, no inner rule. Closed by default; the precise statement stays outside it, always visible. Slot: KaTeX and prose.

### `PropertiesTable` (Astro)
A distribution family's properties from `src/data/distributions.mjs` ([decision 0023](../decisions/0023-page-footer-and-properties-table.md)), placed inside `FormalDefinition`, never before the page's board or prediction. The rows and their wording live in the registry; the page supplies only its own third column. A family page uses it instead of a hand-written table, and `npm run check:content` fails the family's owner page without it.

| Prop | Type | Notes |
|---|---|---|
| `family` | `string` | An id in `distributions.mjs` (`binomial`, `normal`, `uniform`) |
| `examples` | `Record<rowId, string>` | Optional. Third-column text for every shown row, or none |
| `examplesHeading` | `string` | Required with `examples`, e.g. "On the boards" |
| `rows` | `string[]` | Optional. A subset and its order; default every row |
| `rowLinks` | `Record<rowId, string>` | Optional. A site path that links a row's label |
| `id` | `string` | Default `properties`; a second table on a page passes its own |

Every label, statement and example is prose with `$…$` math, never `\text{}`, which can't wrap. In MDX double the backslashes inside the attribute strings: `needs: "Without replacement: $1/15$, not $0.09$"`, `mean: "Fair coin $\\vmu = 5$"`. It renders a focusable region named by the table's caption ("Properties of the binomial distribution"), with row headers, and looks like the markdown tables. Unknown ids, a partial example column or an odd number of `$` fail the build. `#properties` opens the `FormalDefinition` around it.

### `CommonMistakes` (Astro) and `Mistake` (Astro)
A list of misconceptions, each as a "Not quite" / "Instead" pair. The page puts a `## Common mistakes` heading above it, so it appears in the table of contents. The misconception is the `wrong` prop; the correction is the slot, so it can hold formulas and links.

```mdx
<CommonMistakes>
  <Mistake wrong="σ is the variance.">
    σ is the standard deviation; the variance is $\sigma^2$.
  </Mistake>
</CommonMistakes>
```

### `Takeaways`, `ConceptMap`, `References` (Astro)
The closing sections, each under its own `##` heading in the page. All three read the page's frontmatter, so they take no props.

- `Takeaways` lists the frontmatter `takeaways` (three to five sentences).
- `ConceptMap` lists "Builds on" and "Leads to" from `src/data/topics.mjs`. Topics without a page show as "coming soon" instead of a broken link. It is a `nav` landmark only when it holds at least one link.
- `References` lists the frontmatter `references` ids, resolved from `src/data/references.mjs`, each with an `id="ref-…"` anchor that `Cite` links to. After an entry come its `note` and the places in its `locators` that name this page.

## Teaching layers

The components behind the spine-and-folds template ([decision 0008](../decisions/0008-spine-and-folds-article-template.md)). Folds are plain `<details>`: closed by default, no headings inside, and opened automatically when the URL hash is their id or something inside them.

| Component | Props | Use |
|---|---|---|
| `Fold` | `kind` (`simpler` \| `deeper` \| `check` \| `answer`), `label`, `id?`, `open?` | The shared primitive. Pages use the wrappers below |
| `Simpler` | `label`, `id?` | A new picture, analogy or numbers for a beginner. Never a repeat of the spine |
| `GoDeeper` | `label`, `id?` | Derivations, edge cases, generalizations |
| `Analogy` | `breaks` (required) | The everyday section's text, followed by a bold "Where this picture breaks." paragraph from `breaks`. Plain prose, no box |
| `NotationKey` | `symbols` (ids from `src/data/notation.mjs`) | Symbol / Say it / Meaning table; on a phone each symbol is a small block, with the meaning at full width. Unknown ids fail the build |
| `PreciseStatement` | none | The always-visible exact definition with its conditions (`id="precise-statement"`) |
| `StepThrough` | `title`, `rigor?` (`sketch` \| `full`) | A numbered derivation, labeled "sketch" unless it is a full proof. Put an ordered list in the slot |
| `WorkedExample` | `number`, `title`, `faded?` | A worked example. With `faded`, the solution goes in `<div slot="solution">` and sits behind an "Answer" fold |
| `CheckYourself` | `question`, `level` (`intuition` \| `standard` \| `proof`) | A self-test question with its answer in a fold. The answer explains why |
| `Cite` | `id` | An inline citation linking to `#ref-id`. The id must also be in the frontmatter `references` |
| `ResearchFrontier` | `reviewed` (YYYY-MM-DD) | Open questions and recent work, with the date it was last checked (`id="research-frontier"`) |

`src/design/renderTex.mjs` renders TeX in Astro components (for example the notation table) with the same macros as page formulas, and throws on a broken formula.

## Inline

### `Var` (Astro)
A variable symbol in its meaning color, for prose. `name`: `'mu' | 'sigma'`. Renders an italic serif symbol with the matching class, so it matches the KaTeX macros.

### `SideNote` (Astro)
A short aside: a clarification, a historical note, a "you may have seen this written as". Smaller serif in muted ink, indented, with no bar, inline in the reading column. (It does not float into the page margin: Starlight's "On this page" column occupies that space.) Keep it under about 60 words. It renders `<div role="note">`, not `<aside>`: an unnamed aside is a complementary landmark that a screen reader lists next to Starlight's sidebar.

## Boards (React)

### `Board`
The frame every interactive board sits in. It sets Mafs' CSS variables from the tokens, draws the frame and the tray, and owns the keyboard and screen-reader alternatives. Its content is either a Mafs canvas or, for discrete spaces, an HTML table (decision 0011).

| Prop | Type | Notes |
|---|---|---|
| `label` | `string` | Accessible name of the figure, for example "Normal distribution with draggable mean and spread" |
| `children` | `ReactNode` | A Mafs canvas, or an HTML table for discrete content. HTML boards own their announcements: they don't pass `onInteractionEnd` or `handleLabels` |
| `tray` | `ReactNode` | Optional. Sliders, readouts and buttons shown under the canvas |
| `onReset` | `() => void` | Optional; adds a Reset button to the tray |
| `announcement` | `string` | Text for the polite live region; update it only when an interaction ends |
| `onInteractionEnd` | `(source: "pointer" \| "keyboard") => void` | Optional. Called once when a drag or an arrow-key move on the canvas ends; set `announcement` here. `source` tells a plain click (nothing moved) from an arrow press at an edge (nothing moved either, but the reader asked to move). Board listens in the capture phase because Mafs captures the pointer and stops `pointerup`/`keyup` from bubbling |
| `handleLabels` | `string[]` | Optional. Names for the canvas's draggable handles, in render order. Given: the handles stay keyboard-focusable and are announced as draggable points. Omitted: the tray sliders are the keyboard path, so the handles are removed from the tab order and the accessibility tree, and a mouse press on the hidden plane doesn't move focus into it ([decision 0037](../decisions/0037-improvements-to-boards-and-pages.md)) |

### `ChalkNote`
A short handwritten note on a board, in Kalam at 20px or larger. Qualitative only ("wider bell, lower peak"), never a number. It takes a `long` and a `short` text and shows the `short` one when the board is under 560px wide. On VectorBoard2D it goes under the plane on a board up to 15rem wide, and at every width on `align`, `span-shape` and `city-walk`, where it would cover numbers or marks. On a plot it sits at the top-left, or with `corner="bottom-left"` in the lower-left quadrant, kept left of the y-axis (VectorBoard2D's trips and cart setups, whose top-left holds the north label and the axis's top number); on VectorRank it keeps to the upper left quarter, off the y-axis and its numbers; on EventSpace (a setup's `chalkNote`) it sits beside the grid in normal flow, so it never covers a cell; on FunctionCurve it sits above the plane in normal flow, because every corner of that plane holds an axis number, a label or the curve on some preset, and on LinearRegression it does the same, because on the plane it would cover dots.

### `TraySlider`
A labeled slider for the tray, built on Base UI's Slider. Props: `label`, `value`, `min`, `max`, `step`, `largeStep` (optional; PageUp/PageDown and Shift+Arrow, defaults to about a tenth of the range), `onValueChange`, `onValueCommitted` (called once per drag, and once after a short pause for keyboard changes, so the board announces once), `format` (readout text, and `aria-valuetext` unless `describe` is given), `describe` (optional spoken value, e.g. "mean 1.50"), `meaning` (`'mu' | 'sigma' | undefined`, which colors the thumb and label). Where the label shares the slider's row, the track starts half a rem after it, so the knob at the lowest stop stays clear of the last letter.

### `TrayChoice`
A segmented choice for the tray: a fieldset of native radios styled as buttons, so arrow keys and screen readers work natively. Props: `legend`, `options` (`{ value, label }[]`; the legend and each label are plain text, or a visible and spoken pair when they hold a symbol, such as "L∞"), `value` (`null` while nothing is picked yet, for a guess the reader must make first), `onChange`. The selected option is shown by fill and weight, never by color alone.

### Guided pieces (`src/components/react/guided/`)
Small modules every guided board composes in its tray ([decision 0013](../decisions/0013-shared-board-modules.md)), so Check, stages, presets, refusals, announcements and the table fold behave the same on every board. `Board` itself knows nothing about them. Only `TableFold` holds wording, its switch name and two fixed sentences; every other label, legend and reason comes from each board's own copy.

| Piece | What it does |
|---|---|
| `guided.ts` | Pure rules, checked by `npm run check:boards`. `recordCheck(progress, passed, mode)` returns the new `{ checked, failedChecks }` to spread into the board's state: `'retry'` counts a miss and lets the reader try again, `'once'` reveals on any committed answer (a one-shot guess). It throws if Check has already passed. `canShowAnswer` is true after `CHECKS_BEFORE_ANSWER` (2) wrong Checks. `stageAllowed(stage, { stages, waitsForCheck, covered })` holds back stages that would give the answer away |
| `useAnnouncer()` | Returns `[announcement, announce]`: pass `announcement` to `Board`, and call `announce(text)` when an interaction ends, or `announce(text, KEYBOARD_COMMIT_DELAY_MS)` for a burst of key presses. The region empties and refills 300 ms later (`REANNOUNCE_GAP_MS`; NVDA misses a repeat under 200 ms), so a repeated message is spoken again, and a newer message replaces one still waiting. The timing lives in the pure `announcer.ts` |
| `CheckButtons` | Check until it passes, then nothing; "Show the answer" once `canShowAnswer` is true. Props: `progress`, `checkLabel`, `showAnswerLabel`, `onCheck`, `onShowAnswer`, and `checkRefusalId` while Check is refused (for example before a sign is picked). Move focus to the verdict sentence when they disappear |
| `GuessCheck` | The Check of a one-shot guess ([decision 0027](../decisions/0027-distribution-board-counts-and-sums.md)): any committed pick reveals, so there is no "Show the answer". Props: `label`, `reason` (why Check is refused, drawn as a `RefusalNote` under it), `picked`, `onCheck`. Before a pick it stays pressable and points at its reason through `aria-describedby`, so the board refuses with words. Pair it with `recordCheck(progress, passed, 'once')`. The DistributionBoard count and sums islands use it, and so does `LinearRegression`, where the commitment is moving the line once instead of picking an answer; `DistributionCurve` draws the same markup with `CheckButtons` ([decision 0035](../decisions/0035-distribution-curve.md)); a board whose reader may try again uses `CheckButtons` |
| `StageChoice` | A `TrayChoice` (usually legend "Show as") that offers only the stages `isAllowed` lets through, and draws nothing when fewer than two are left. Stages are left out, never shown disabled |
| `PresetButtons` | One labeled group of preset buttons: `label` (the group's name), `caption` (short visible text, hidden from screen readers), `presets` (each label plain text, or a spoken pair when it holds symbols such as "|x|"), `onPick`. Pass `activeId` when a preset stays selected (`aria-pressed`); pass `refusalId` while presets are refused |
| `TableFold` | The "Table view" switch and, directly under it, the region holding the board's one read-only table ([decision 0017](../decisions/0017-table-view-fold.md)). Props: `open`, `onToggle(open)`, `children`. Off at the start and after Reset (the board's reducer owns `tableOpen`), `display: none` when folded, always printed. The board announces `tableFoldAnnouncement(open, body)` from `tableFold.ts`: "Table shown under the switch." plus its own body, or "Table hidden.". The last tray item before Reset; never wrap a control, which `npm run check:boards` enforces. Every board with a table uses it |
| `useGuidedBoard(wiring, initialArg, init)` | A guided island's wiring in one hook: the reducer, sending an action, a slider's move and its commit (through `useCommittedSlider`), the announcement and the focus move after Check, picking a preset, and a state ref ahead of React's render for late commits. When Check or "Show the answer" answers, it empties the live region, so no old "Not yet" stays there for a reader who browses to it. The island passes module-level functions (`reducer`, `announcementFor`, `sliderAction`, `sliderHolds`, optional `checkRefusal`), so it only draws. An optional `announceDelay(state, action)` returns how long to wait before saying a non-slider action, so a run of − or + presses on a read pair is said once, after its last press; a board that sets it also drops a line still waiting when a later action has nothing to say. VectorRank, the FunctionCurve family's chain, area, layers, jar, logit and forecast islands, DistributionBoard's count and sums islands, DistributionCurve and LinearRegression use it |
| `refusedBy(reasonId)`, `RefusalNote` | A refused control stays focusable and pressable (`aria-disabled`, never `disabled`) and points at a `RefusalNote` with the visible reason through `aria-describedby`. The board's own handler decides what a refused press says. Notes are hidden in print with the controls they explain |
| `LiveLines` | Lines that change while a slider moves. Each keeps room for its longest wording, so the controls below it stay where they are ([decision 0032](../decisions/0032-regression-board-ui.md)). Props: `lines` and `type`, the type style: `readout` (the default, in the mono font), `status`, or `note` (a full row of the tray, not printed). A line has an `id`, a `line` (a visible and spoken pair, or `null` to keep its room while it says nothing) and `longest`, the visible texts whose room is kept: the longest of each form the line can take. CSS draws the hidden copies from a `data-longest` attribute, so they wrap like the line and are never read aloud. They are in the page source, though: leave a line that would give the answer away out of `lines` until the reader has committed. `LinearRegression` and `FunctionCurveForecast` use it |

### Chart marks and pointer scrub

`chartMarks.tsx` draws the meaning-colored marks on HTML charts, so μ and σ look the same on every board: `MeanMark` (a pink triangle under its label), `MeanGuide` (the dashed pink line down to the axis) and `SigmaSpan` (`kind` `sigma`: a solid blue capped span; `sample`: a blue double line for s; `ghost`: an earlier σ in dashed ink). Each takes positions in percent across its row and clamps them to the row. `usePointerScrub({ valueAt, onMove, onCommit })` turns pointer drag along a strip into a value; it mirrors a tray slider, which stays the keyboard path, so the strip is `aria-hidden`. DistributionBoard and DescriptiveStats use both.

### `NormalDistribution`, `BayesTheorem`
Concept boards. Each composes `Board`, Mafs, `plotColors`, and `TraySlider`s.

`NormalDistribution` with no props is the bell (drag μ and σ). `mode="z"` with a `setup` is the z mode ([decision 0019](../decisions/0019-normal-distribution-z-mode.md)): the standard normal on a fixed z-unit view over a ruler in the group's units, with a z ruler under it once the reader commits. Any other prop, mode or setup fails the build.

| Setup | Opens on | Before Check | After Check |
|---|---|---|---|
| `taller-for-age` | The nine-year-olds (mean 134 cm, σ 8 cm), 140 cm | The cm ruler, the marker, the Height slider and the question "Who is taller for their age: the 140 cm nine-year-old or the 150 cm eleven-year-old?"; no z anywhere | The z ruler and z text, presets for the eleven-year-old (150 cm, mean 144, σ 12) and the standard normal (z = 0.75), and "Shade the share below" with Φ |

The table behind Table view lists the mean, the standard deviation, the value and its distance from the mean, then the z-score and the share below after Check. The z board loads as its own chunk, so the bell pages don't carry it.

```mdx
<div class="not-content">
  <NormalDistribution client:visible mode="z" setup="taller-for-age" />
</div>
```

`BayesTheorem` also has "Example" preset buttons, defined with their math in `src/components/react/bayesTheorem/scenarios.ts` and checked by `npm run check:boards`. A line under the presets says what A and B stand for. When A's column is thinner than 0.15, its labels sit beside it. Two optional props pick a page's presets ([decision 0016](../decisions/0016-bayes-board-presets-and-table.md)):

| Prop | Type | Notes |
|---|---|---|
| `scenarios` | `BayesScenarioId[]` | 2 to 4 ids, in the order the buttons show. Default: `any-events`, `medical-test`, `wet-lawn` |
| `initialScenario` | `BayesScenarioId` | The opening scenario, which Reset returns to. Must be one of `scenarios`; defaults to the first. Open on a scenario that doesn't answer the page's prediction |

An unknown id, a list that is empty, repeated or longer than 4, or an opening outside the list fails the build.

| Id | Button | Values P(A), P(B \| A), P(B \| not A) | Readout P(A \| B), P(B) | Used by |
|---|---|---|---|---|
| `any-events` | Any two events | 0.30, 0.80, 0.10 | 0.774, 0.310 | Every page's opening view |
| `medical-test` | Medical test | 0.01, 0.90, 0.10 | 0.083, 0.108 | Bayes' theorem |
| `wet-lawn` | Wet lawn | 0.20, 0.90, 0.30 | 0.429, 0.420 | Bayes' theorem, naive Bayes |
| `late-bus` | Late bus | 0.25, 0.30, 0.10 | 0.500, 0.150 | Law of total probability |
| `same-chance` | Same chance either way | 0.25, 0.40, 0.40 | 0.250, 0.400 | Law of total probability |
| `fraud-flag` | Fraud flag | 0.04, 0.80, 0.03 | 0.526, 0.061 | Law of total probability |
| `screening-test` | Screening test | 0.02, 0.95, 0.10 | 0.162, 0.117 | Base rate fallacy |
| `screening-clinic` | Clinic | 0.30, 0.95, 0.10 | 0.803, 0.355 | Base rate fallacy |

```mdx
<div class="not-content">
  <BayesTheorem client:visible scenarios={["any-events", "late-bus", "same-chance", "fraud-flag"]} />
</div>
```

The shared "Table view" switch (TableFold, decision 0017) under the readout opens a native table of the square's four areas as whole counts (A and not A by B and not B, with totals), out of the smallest of 100, 1,000 or 10,000 that keeps every count whole, in the scenario's own noun ("people", "days", "transactions"). The counts come from integer arithmetic on the sliders' whole percents (`bayesTheorem/table.ts`), so they never round. Two lines under the table give P(A | B) and P(B) as "k of n" with the readout's own decimals. The B-and-A count and B's total are bold. The table is off at the start and after Reset, and always prints. Try every preset list at `/lab/bayes-theorem/`.

### `LinearRegression`
A scatter plot with lines on a square Mafs plane ([decisions 0022](../decisions/0022-regression-board-model.md) and [0032](../decisions/0032-regression-board-ui.md)). One prop: `setup`, an id from `src/components/react/linearRegression/setupIds.ts`. An unknown id, or a setup that breaks a rule below, fails the build.

| Setup | Opens on | Before "Show the least-squares line" | After it |
|---|---|---|---|
| `arm-span-loss` (loss functions) | Nine children's heights and arm spans, and a flat line at 132 cm | The reader moves the line by its two handles, at heights 125 and 145 cm, or by a slider for each, from 110 to 165 cm in steps of 1. One live line gives the line's total squared miss and the average per child. The button is refused, with a visible reason, until the line has moved once | The least-squares line, a verdict with its equation, total and misses, and a second live line that compares the two totals. The reader's line still moves |

```mdx
<div class="not-content">
  <LinearRegression client:visible setup="arm-span-loss" />
</div>
```

- **The commitment is the first move.** Any line will do, and there is no miss or retry. Moving the line back to where it opened keeps the button open; Reset closes it. Before the press the least-squares line, its total and the comparison aren't rendered, and no room is kept for the comparison.
- **Order:** verdict, status line, note, key, plane, live lines, sliders. The verdict sits above the plane, so nothing comes between the plane, the live lines and the sliders. It says nothing about the reader's own line, which goes on moving. A no-break space keeps each number on one line with its "cm" or "cm²" (`LineBoard.tsx`); strings and tests keep ordinary spaces.
- **Table view:** a row per child (height, arm span, what the line predicts, the miss and its square), then Total and Per child. After the button it adds the same three columns for the least-squares line. It is a `ValueTable` with `fit`, so it scrolls inside its own box; the caption, as on every table in such a box, and the Child column stay in view.
- **The plane is drawn from data.** The setup's family describes a `Scene` (`scene.ts`): view, grid, axis numbers and names, dots, lines, misses, handles and key. `ScatterMarks.tsx` draws its marks, and `PlaneFrame.tsx` sets the note, the key, the axis names and the axis numbers around the plane in HTML, because Mafs numbers only the lines x = 0 and y = 0. Every second number gives way on a plane under 10rem, and in a frame of at most 6rem the plane takes the whole width, without the numbers beside it. `<Mafs>` itself stays in `LinearRegression.tsx`, which hands the plane to the family's board: `npm run check:boards` pins the files that may hold one. Leave its padding, panning, zooming and aspect correction off, or the numbers no longer sit at their grid lines.
- **Modules,** all pure and checked by `npm run check:boards`: `model.ts` and `datasets.ts` (exact sums, least squares, residuals, r, R², ρ on average ranks, the least-absolute line and per-group fits, with data sets for later setups too), and for the `line` family `lineSetups.ts`, `lineState.ts`, `lineDescribe.ts` and `lineScene.ts`, with `equations.ts`, `regressionSpeech.ts` and `handleMoves.ts`. `LineBoard.tsx` wires them. The reducer sets `checked` itself, because importing `recordCheck` would give 14 published pages one more file to load. Island CSS lives under `.ms-reg` in `components.css`. Try the board at `/lab/linear-regression/` in the dev server.
- **Adding a setup with a line through two handles:** add its id to `LineSetupId` and `FAMILIES` (`setupIds.ts`), an entry in `LINE_SETUPS` (`lineSetups.ts`: data, view, axis numbers, grid step, the handles' heights, slider and opening), its longest live lines in `LONGEST_LINES` (`lineDescribe.ts`), a section on the lab page, and checks of its own in `scripts/check-boards.mjs`, since the sweeps there name `arm-span-loss`. The setup is checked at import: slider steps of 1, an opening inside the slider's range, two different handle heights, and every data point on the plane. "Height", "arm span" and "cm" are constants in `lineDescribe.ts`, so other data needs them moved into the setup first.
- **Adding a setup of another shape** (a point that moves, groups) means a new family: its name in `RegressionFamily`, its own setups, reducer, strings and scene, and a board that takes the `Plane` prop, picked in `LinearRegression.tsx`.

### `EventSpace`
A sample space as a table of outcomes (decision 0011). One prop: `setup`, the id of a configuration in `src/components/react/eventSpace/setups.ts` (`coins-build`, `dice-count`, `dice-operations`, `die-pour`, `dice-condition`, `kids-condition`, `coin-die-independence`, `dice-independence`, `weather-exclusive`, `die-compare`, `monty-condition`); an unknown id fails the build.

```mdx
<div class="not-content">
  <EventSpace client:visible setup="coins-build" />
</div>
```

- **Count mode:** readers tap outcomes to build event A (and B on two-event setups); readouts give exact counts and fractions, plus "not A", "A and B" and "A or B". An empty A ∩ B is worded, never drawn as "{}": "A and B: no shared outcome, 0 of 36". "Look at" mutes the outcomes outside a chosen set.
- **Goal setups** (`coins-build`): presets and readouts stay locked until the reader passes **Check**, which names the specific mistake (HT marked without TH). "Show the answer" appears after two wrong Checks.
- **Weights mode** (`die-pour`): six cups poured from a jug of 12 units, for the probability axioms. Impossible pours are refused with a visible reason.
- **Condition mode** (`dice-condition`, `kids-condition`): a "Shrink the world to B" switch rules out every outcome outside B (muted, struck through, "Ruled out" in its name), and the readout gives P(A | B) beside P(A). Before shrinking the readouts show P(A) and P(B) only: every condition setup holds the "A and B" line until the world is shrunk (`holdOverlap`), so the page's prediction isn't answered first. The switch is refused while B is empty, with the visible reason "Undefined: B can't happen (probability 0)." `kids-condition` is fixed data (a class of 12 children in a list layout without headers), so its cells can be read but not toggled.
  - `monty-condition`: the Monty Hall game as six equally likely cells, rows "Car behind" door 1 to 3 and columns "Host's coin" heads and tails, each labeled with the door the host opens ("opens 3"). Fixed data, read but not toggled. A: Car behind door 1 (the opening), Car behind door 2, Car behind door 3. B: Host opens door 3 (the opening), Host opens door 2. Before shrinking the readouts show P(A) and P(B) only: the "A and B" line is held until the world is shrunk (`holdOverlap`). Shrunk, the readout lists the shared cells by `setLabel`, e.g. "{(car 2, heads), (car 2, tails)}". A handwritten `chalkNote` beside the grid reads "the coin column is the host's tie-break" ("coin = tie-break" on narrow boards).
- **Compare mode** (`coin-die-independence`, `dice-independence`, `weather-exclusive`, `die-compare`), for independence and mutual exclusivity: the readouts show P(A) and P(B) only, and a "Compare A and B" switch, off at the start, reveals the A ∩ B line and a comparison block: whether A and B are independent, whether they are mutually exclusive (with the shared outcomes), P(A and B) against P(A) × P(B), and P(A | B) beside P(A). Independence is decided only by P(A ∩ B) = P(A) P(B) in exact fractions, so an event that can't happen is reported as independent of everything ("Independent: yes, but only because B can't happen.") while P(A | B) is undefined. Exclusivity comes from the sets alone. "Shrink the world to B", where a setup offers it, is refused until Compare is on, so nothing answers the page's question before the reader acts; turning Compare off also leaves the shrunk view.
  - `coin-die-independence`: a coin beside a die (H1 to T6). A: Die is 6 (the opening), Die is even, Heads and a six, Clear. B: Coin is heads (the opening), Coin is tails, Clear.
  - `dice-independence`: two dice. A: Sum is 7 (the opening), Sum is 8, Doubles, Sum is at least 10. B: First die is 6 (the opening), Second die is 6, Doubles, Clear. Three of the comparison page's pairs load with A and B swapped (first die 6 with sum 7, doubles with sum 7, first die 6 with sum at least 10), and Clear B gives its empty-event case; the swap changes no number or verdict. Its fourth pair, first die 6 with second die 6, can't be loaded from presets, because neither event is an A preset and each event allows at most four, so that page makes the "overlap, yet independent" point with sum 7 and first die 6 instead. A has no Clear here; an empty A is reached on `coin-die-independence` and `die-compare`.
  - `weather-exclusive`: 12 fixed days (rain all day, sun all day, or sun and showers), read but not toggled. A: Rain all day, Some rain. B: Sun all day, Some sun.
  - `die-compare`: one die in a list layout, with a "Die" choice between Fair die and Loaded toward six (1, 1, 1, 1, 1 and 7 of 12 units, the same fills as `die-pour`). A and B come from presets only. Each cell shows its share of the 12 units ("2/12"), and readouts count units ("4 of 12 units = 1/3"). It shows that a loaded die changes independence and never changes exclusivity.
  - `validateSetup` refuses a compare setup without B, or with a goal, tosses, "Look at", stages or a wrong model; weights on any space but one die; a fill that doesn't pour exactly 12 units or leaves a face empty; and weights combined with shrinking.
- Check, "Show the answer", the "Show as" choice, the presets, the refusal notes and the live region are the guided pieces above.
- All math and copy live in pure modules (`model.ts`, `describe.ts`, `state.ts`) checked by `npm run check:boards`. Try every setup at `/lab/event-space/` in the dev server.

### `DistributionBoard`
A random variable as a bar chart ([decisions 0012](../decisions/0012-distribution-board.md), [0018](../decisions/0018-distribution-families-and-density.md) and [0027](../decisions/0027-distribution-board-counts-and-sums.md)). Running totals, exponential waits and beta curves are a second island, [`DistributionCurve`](#distributioncurve). One prop: `setup`, the id of a configuration. The id picks one of five modes, each with its own setups file in `src/components/react/distributionBoard/`: outcomes (`setups.ts`: `candy-build`, `coins-heads`, `candy-balance`, `candy-spread`, and `hats-balance` in a second record), family (`familySetups.ts`: `coins-binomial`, `binomial-spread`), density (`densitySetups.ts`: `sand-pour`, `sand-interval`), count (`countSetups.ts`: `stars-slices`, `poisson-rate`, `first-six`, `geometric-memory`) and sums (`sumSetups.ts`: `two-dice-sum`, `dice-pairings`). The family, density, count and sums boards load as lazy chunks, so a page loads the outcome mode plus only the lazy mode it uses. An unknown id, or a setup whose values, presets, range or scale can't work, fails the build.

```mdx
<div class="not-content">
  <DistributionBoard client:visible setup="candy-build" />
</div>
```

The reader gives each outcome a number with a − / + pair. Outcomes that share a number stack into one bar, and their chances add. The bars, the readout sentences and a table (`Value`, `Faces` or `Outcomes`, `P(X = x)`) all say the same thing. The table folds behind Table view; while a goal setup is covered there is no table and no switch.

- **Goal setups** (`candy-build`, `coins-heads`): a die whose faces win candies, or two coins counted by heads. The chart, fractions and table start covered, and only the − / + steppers work. The reader sets a value for each outcome and presses **Check**, which names the wrong faces; "Show the answer" appears after two wrong Checks. Once Check passes, the chart appears and the bars merge live as values change. A "Show as" choice offers Pictures and Numbers from the start; Symbols, which writes X as a function, and the presets wait for the match. `candy-build` then sets a follow-up goal, "make P(X = 1) = 1/2", with a **Check goal** button.
- **Balance setup** (`candy-balance`): an ochre pencil under the chart, moved by dragging the strip under the axis or with the tray's "Pencil position" slider. The plank stays level while the pencil moves. **"Balance it"** locks in the guess, shows the pink μ and tips the plank a fixed 6 degrees toward the heavy side, and a sentence always says which way and why. The − / + steppers are refused until then. Presets start a new game: the pencil parks and μ hides again.
- **Hats balance** (`hats-balance`): the balance setup on the six ways three kids, Ana, Ben and Cy, can get their hats back. The presets Hats returned, Ana's hat, Ben's hat and Cy's hat change what X counts; each switch says what X counts now, then starts a new game. The board draws no − / + rows (the optional `steppers: false`), because the values are fixed. After Balance it, Hats returned says its balance point is the sum of three thirds, one per kid, and once it has been balanced (`wholePreset`, with the state flag `wholeBalanced`) each kid's preset adds how the three kids' balance points add up to it: "1/3 + 1/3 + 1/3 = 1". Every other line is the outcome mode's own.
- **Spread setup** (`candy-spread`): fixed values, with μ shown from the start. A "Show the spread" switch draws the distance arms and the blue σ. Switching presets while it is on keeps the previous σ as a dashed ghost for comparison.
- **Limits:** `validateSetup` allows at most 7 tile columns and 4 presets, so the board fits at 375px. On balance setups it also requires every preset's mean (and the opening values') to be a step the pencil can land on, and on spread setups that μ ± σ stays on the axis.
- **HTML board rules:** the board renders HTML inside the unchanged `Board`, never passes `onInteractionEnd` or `handleLabels`, and owns its live region through `useAnnouncer`. Check, stages, presets and refusals use the guided pieces above, as on EventSpace. Discrete pages never load Mafs. Island CSS lives under the `.ms-dist-*` section of `components.css`.
- **Family mode** (`FamilyBoard.tsx`): a binomial set by n and p, drawn as plain ink columns on a fixed 0..10 axis and a fixed scale. A "Read the bar for" − / + pair ("Fewer heads to read", "More heads to read") moves the one ochre column, and its sentence gives that bar's chance; at its ends a press is refused with a visible reason, and it clamps (and says so) when n drops.
  - `coins-binomial`: fair coins, "Number of coins" 1..10, opening at 3. Up to 3 coins every sequence is listed ("HHT: 2 heads"). From 4 coins on, the chart, readouts and table stay covered ("The chart for 4 or more coins appears once you lock in your guess.") until the reader picks a guess under "Your guess for 6 heads in 10 flips" and presses Check (one shot). Check sets 10 coins, reads 6 heads and moves focus to the verdict. Presets 1 coin, 3 coins and 10 coins are refused until Check.
  - `binomial-spread`: "Number of trials n" and "Chance of success p" (0.05 to 0.95), μ in pink from the start, "Show the spread" for the blue σ, and the presets Fair coin, Right 9 in 10, Rare: 1 in 10 and One flip; a change between presets with the spread on keeps the old σ as a dashed ghost.
- **Density mode** (`DensityBoard.tsx`): one bag of sand on a 4 cm ruler, as exact piecewise-linear shapes (Even sand, Sand heap, Narrow sand, Lopsided heap).
  - `sand-pour`: "Show as" Bars or Curve, "Bar width" 1, 0.5 or 0.25 cm, and the presets Even sand, Sand heap and Narrow sand. A bar's height is its share of the sand divided by its width.
  - `sand-interval`: the curve with an ochre shaded stretch set by the "From" and "To" sliders (0 to 4 cm in steps of 0.25; moving one past the other pushes it along), "Show the mean and spread", and the presets Even sand, Sand heap and Lopsided heap. The shaded area is the chance; a stretch of width 0 holds none.
- The family and density modes fold a `ValueTable` behind Table view and share `ColumnChart` (columns, gridlines in a gutter, μ and σ marks), `numberFormat.ts` and the slider guard (`guided/sliderGuard.ts`). `validateFamilySetup` and `validateDensitySetup` check every reachable state against the fixed scale, at most 4 presets, and columns at least 14px wide at 320px (up to 17 columns).
- **Count mode** (`CountBoard.tsx`): counts with a long tail, Poisson and geometric, on a fixed axis that ends in a hatched "K or more" column (the lump: "12+" or "16+" on the axis, "16 or more rolls" in sentences). The lump holds the whole rest of the tail, so the bars always add to 1. A "Read the bar for" − / + pair moves the one ochre column and its sentence gives that bar's chance; the lump is the last bar it reads.
  - `stars-slices` (Poisson page): an hour of shooting stars, 3 expected, cut into slices that each hold a star or not. "Slices in the hour" steps through 4, 6, 12, 60, 600 and 3,600 slices, opening at 4; the axis runs 0 to 11, then "12+". From 6 slices on, the chart waits for the guess "Your guess for no stars in an hour, as the slices get finer". Check sets 3,600 slices, reads 0 stars and adds a dashed outline of the Poisson chances with λ = 3 over the columns. Then the presets 4 slices, 60 slices and 3,600 slices. A star count a few slices can't reach reads "can't happen" and draws the dotted ochre stub. No μ or σ.
  - `poisson-rate` (Poisson page): "Average count λ" from 1 to 8 in halves, opening at 3, on 0 to 15 and "16+". μ in pink from the start, "Show the spread" for the blue σ, and the presets Two an hour, Shooting stars: 3 an hour, Two hours of stars and Eight an hour; a change between presets with the spread on keeps the old σ as a dashed ghost. No gate.
  - `first-six` (geometric page): rolls until the first six, on rolls 1 to 15 and "16+". The whole chart waits for "Your guess for the most likely roll" (Roll 1, Roll 3 or Roll 6) and Check. A "More than" − / + pair reads the chance of waiting longer than a number of rolls. Check reads roll 1 and More than 3, and shows μ. No presets.
  - `geometric-memory` (geometric page): the same wait with a "Tries already missed" slider, 0 to 5. Before Check the missed rolls turn into dotted outlines and the other bars keep their chances from the start; the guess is "Your guess: after 5 misses, a six on roll 6 is" More likely than, Exactly or Less likely than 1/6. Check sets the Die, 5 missed and reads roll 6. After it the bars show the chances given the misses, with the starting chart as a dashed outline shifted along, and the presets Coin, p = 1/2, Die, p = 1/6 and Rare, p = 1/8. μ, σ and the ghost show only with no misses, and a readout says so while any are missed.
- **Sums mode** (`SumBoard.tsx`): two dice drawn twice, as a 6 × 6 grid of pairs (`PairGrid.tsx`) and as a chart of their totals 2 to 12. The grid is EventSpace's two dice, first die down and second die across, each square labeled "2,5"; it is a native table with the caption "Two dice: first die down, second die across.", and its squares are not controls. A "Read the total" pair (Lower total, Higher total) moves the read total, which is one ochre group: its column and its squares, ringed.
  - `two-dice-sum` (sums page): the grid shows from the start, the chart waits for "Your guess for the totals" (every total equally likely; 6, 7 and 8 tied; or 7 alone, six times as likely as 12) and Check, which reads 7 and rings its six squares. No μ or σ.
  - `dice-pairings` (sums page): the grid and the chart show from the start; μ, σ and their lines wait for "Your guess for the standard deviation σ of the total" (About 1.7, About 2.4 or About 3.4). Check shows the spread, then the presets Two dice, Copy (the second die copies the first) and Mirror (the second die shows 7 minus the first) change how the dice are paired; the old σ stays as a dashed ghost. On Copy and Mirror the squares that can't happen are dotted and empty, and a total no pair reaches reads as the dotted ochre stub.
- The count and sums modes share `ColumnChart` with its clamped mark row (`ClampedMarkRow.tsx`), the read pair, the spread switch (`SpreadSwitch.tsx`), the guess gate (`guessGate.ts`), the state helpers (`sharedState.ts`: the preset limit, the preset lookup and the state change), one number formatter (`chanceNumbers.ts`, four places, [math-plots-code.md](math-plots-code.md#discrete-distributions-distributionboard)) and `ValueTable`, whose tables break only at named spaces and scroll inside their own box when they still can't fit the tray; while that box overflows it is focusable and named from the table's caption ([accessibility.md](accessibility.md)). Their charts redraw at once, with no height transition. Before Check, the controls that would answer the guess aren't rendered: the presets on every gated board, and the spread switch on `dice-pairings`. Every setup is validated over every reachable state: the fixed scale, at most 4 presets, μ ± σ over the value columns, and a gate whose answer is one of its guesses.
- All math and copy live in pure modules (`model.ts`, `describe.ts`, `state.ts`; `families.ts`, `familyState.ts`, `familyDescribe.ts`; `density.ts`, `densityState.ts`, `densityDescribe.ts`; `countFamilies.ts`, `countSetups.ts`, `countState.ts`, `countChart.ts`, `countDescribe.ts` with the shared count copy `countCopy.ts` and the setups' copy files `poissonCopy.ts`, `geometricCopy.ts` and `slicesCopy.ts`; `pairings.ts`, `sumSetups.ts`, `sumState.ts`, `sumChart.ts`, `sumDescribe.ts`; `hatsDescribe.ts`; and the shared `supportAxis.ts`, `labelWidths.ts` (the label width model, in a file of its own so the published family and density chunks carry only it), `missedView.ts`, `guessGate.ts`, `sharedState.ts`, `chanceNumbers.ts`, `spokenParts.ts` (sentences built as visible and spoken parts), `tableCell.ts` (a table cell that may be spoken differently), `chartClasses.ts` (what `ColumnChart` draws with) and `outlinePath.ts` (the path data of the dashed outlines `OutlinePath.tsx` draws)) checked by `npm run check:boards`. Try every setup at `/lab/distribution-board/` in the dev server.

### `DistributionCurve`
DistributionBoard's second island: running totals, the wait for a bus, and beta curves ([decision 0035](../decisions/0035-distribution-curve.md)). One prop: `setup`. An unknown id, a DistributionBoard id included, fails the build, and so does a setup whose stops, scale, presets or Check can't work. The published DistributionBoard pages never load it.

| Setup | Page | Draws | "Show as" after Check |
|---|---|---|---|
| `cdf-stairs` | PMF vs PDF vs CDF | Bars and stairs over whole values | Bars, Running total |
| `cdf-sand` | PMF vs PDF vs CDF | A pile of sand and its ramp | Curve, Running total |
| `bus-wait` | Exponential distribution | A falling curve with a "more than 40" column | none |
| `bus-memory` | Exponential distribution | The same curve with minutes already waited | none |
| `beta-flips` | Beta distribution | A coin's chance of heads after some flips | none |
| `beta-sure` | Beta distribution | The same curve as areas, and its ramp | Curve, Running total |

```mdx
<div class="not-content">
  <DistributionCurve client:visible setup="cdf-stairs" />
</div>
```

Every board asks one guess, once: any pick reveals, and Check is refused with "Pick a guess first." until one is picked. The controls that would answer the guess aren't drawn before Check: the presets, "Show as", and Heads seen and Tails seen. Check moves focus to the verdict. After it, a preset that changes what the verdict's numbers describe adds a scope line that says which preset the verdict was about.

What waits for Check is the setup's cover, a `CoverRule` in `guessGate.ts`:

| Cover | Holds back | Setups |
|---|---|---|
| `all` | The whole chart, its readouts and table. A panel says "The curve appears once you lock in your guess." | `bus-wait`, `beta-sure` |
| `stage` | Only the Running total stage and what it says; the bars or the pile show from the start | `cdf-stairs`, `cdf-sand` |
| `conditional` | Only the chances given the wait and the dashed outline | `bus-memory` |
| `controls` | Nothing drawn; only the controls that would answer the question | `beta-flips` |

- **`cdf-stairs`:** the number of heads in 4 coins. The guess is the running total at 2.5 heads. "Read at" reads a bar, or the stairs, at every half step from half a value before the first to half a value past the last. In Running total, "Read back from a chance" (Smaller chance, Larger chance) steps through 0.05, 0.25, 0.5, 0.75 and 0.95 and says where the total first reaches it. Its first press only puts it in use; until then it shows "u = 0.5, not in use yet." Presets: 4 coins and 10 coins, on one axis so they compare, and First six, rolls until a six, on an axis of its own whose last riser is the hatched "16 or more" block.
- **`cdf-sand`:** a bag of sand poured along the 4 cm ruler, opening on the Lopsided heap. The guess is where the running total climbs fastest. "Read at" steps by a quarter centimeter and gives the height of the pile, or the total and how fast it climbs there. Presets: Even sand, Sand heap, Lopsided heap.
- **`bus-wait`:** buses at random, every 10 minutes on average. The guess is the most likely stretch. "From" and "To" shade a stretch in steps of 2.5 minutes, one pushing the other along; To's last stop is "beyond 40 minutes", which adds the hatched column. "Show the mean and spread" adds μ, σ and the median, and presets Every 10, 5 and 20 minutes leave the old σ as a dashed ghost.
- **`bus-memory`:** "Minutes already waited" (0, 5, 10, 15 or 20) moves before Check too: the minutes gone turn into a dotted line and the rest keeps its starting heights. The guess is whether 10 minutes of waiting changes the chance of more than 10 more. After Check the curve shows the chances given the wait, with the starting curve moved along as a dashed outline. No presets, no μ or σ.
- **`beta-flips`:** a flat curve before any flips. The guess is where the curve is tallest after 3 heads and 1 tail. After Check, "Heads seen" and "Tails seen" run from 0 to 5 each, and an ochre dot marks the tallest point; the flat curve has none. No sentence here gives an area or a running total: that is the next board's question.
- **`beta-sure`:** the curve after 3 heads and 1 tail. The guess is the chance that X, the coin's chance of heads, is below 1/2. In Curve, From and To shade a stretch in sixteenths; in Running total, "Read at" reads the ramp. "Show the mean and spread" works in both. Presets: No flips, 3 heads 1 tail, 30 heads 10 tails.
- `distributionCurve/CurveBoard.tsx` is the one board behind all six, wired through `useGuidedBoard`. It draws through DistributionBoard's `ColumnChart`, with `CurveOverlay.tsx` for the lines (one stretched SVG) and `CurveMarks.tsx` for the dots (HTML, so they stay round). Tables go through `ValueTable` with its scroll box.
- Check is drawn with `CheckButtons` and a `RefusalNote`, not `GuessCheck`, with the same markup: with `GuessCheck` here, `guided.ts` would become a file of its own and most pages with a board would load one more ([decision 0035](../decisions/0035-distribution-curve.md)).
- All math and copy live in pure modules in `distributionCurve/` checked by `npm run check:boards`: the axes and shapes (`curveAxis.ts`, `curveShapes.ts`, `stairsModel.ts`, `waitedView.ts`), the setups and reducer (`curveSetupIds.ts`, `curveSetups.ts`, `curveState.ts`), the drawing data (`runningTotal.ts`, `curveChart.ts`), the runs of presses and slider moves that are said once (`pressRun.ts`, `sliderRun.ts`), and the copy (`curveDescribe.ts` with `stairsCopy.ts`, `stairsWords.ts`, `sandCopy.ts`, `busCopy.ts`, `betaCopy.ts` and `sharedCopy.ts`). Every number goes through `chanceNumbers.ts`. New CSS sits in its own block of `components.css`, with every selector under `.ms-dist-curve`. Try every setup at `/lab/distribution-curve/` in the dev server.
- **Adding a setup:** give it an id in `curveSetupIds.ts`, an entry in `CURVE_SETUPS` (`curveSetups.ts`: axis, scale, stages, controls, gate with its cover, at most 4 presets, opening), its sentences as a `CurveCopy` listed in `COPY` (`curveDescribe.ts`), and a section on the lab page. The setup is validated at import. `npm run check:boards` pins the six ids, the unknown-id message and the folder's files, and its asserts are only added to, so a seventh id needs a decision record first that says how the pinned list grows, as [0035](../decisions/0035-distribution-curve.md) does for DistributionBoard's.

### `VectorBoard2D`
Vectors on a whole-number grid, as a Mafs board ([decisions 0014](../decisions/0014-vector-board.md), [0021](../decisions/0021-norm-balls-and-normball-model.md) and [0029](../decisions/0029-vector-board-numbers-and-speech.md)). One prop: `setup`, the id of a configuration in `src/components/react/vectorBoard/setups.ts` (`trips-add`, `trips-scale`, `cart-push`, `align`, `span-reach`, `span-shape`, `city-walk`); an unknown id, or a setup that would draw off the board or can't be answered, fails the build.

```mdx
<div class="not-content">
  <VectorBoard2D client:visible setup="trips-add" />
</div>
```

Every setup holds its answer until the reader commits with Check. Handles snap to the grid, and every handle also moves with the step buttons under the plane: a strip with a row per movable vector and − / + buttons per axis. The read-only coordinate table (x, y, length) folds behind Table view. While it is wider than the tray, it scrolls in a focusable box of its own.

- **`trips-add`** (vectors): trip a = (3, 2), then trip b = (1, 3) drawn from a's tip. The only handle is an ochre "your guess" ring; a and b are locked and their steppers refused ("a and b are the question. Press Check first."). Check names the mistake (east and north swapped, stopped after trip a, and so on), and "Show the answer" appears after two misses. After Check the guess goes, a + b is drawn in ochre, the tips of a and of trip b become handles, a "Show b first too" switch draws the other route (the parallelogram), and four presets appear: Two trips, There and back, Same direction, Square corner. Stages: Trips (steps in words, no numbers on the axes), Arrows, and Lists (column vectors), which waits for Check.
- **`trips-scale`** (vectors): a = (2, 1), entries within ±2, and a "Scale c" slider from −2 to 2 in steps of 0.5. Goal: the c that turns a around without changing its length. Before Check the readout gives only "c = …. c a = (…)."; after Check it says what c did ("−1 × a = (−2, −1): opposite direction, same length."), and the presets Double, Half, Turn around and Zero appear. Stages: Arrows and Lists.
- **`cart-push`** (dot product): a push a = (5, 0) on a track û = (1, 0), with a dotted circle of length 5. Goal: keep the length at 5 and tilt the push until the cart gets exactly 3. After Check the ochre shadow ("moves the cart") and the dotted "into the rails" leg are drawn with a right-angle mark, and the presets Sideways, Backward, Longer track arrow (b = (2, 0): a · b is twice the part along the track) and Tilted track (b = (4, 3)) appear.
- **`align`** (dot product): a = (4, 1) and b = (−1, 3), locked, with no handles until the reader picks Positive, Zero or Negative for a · b and presses Check (one shot: any answer reveals). Check is refused, with a visible reason, until a sign is picked. After Check the ochre shadow of b along a, the angle arc θ (or a right-angle mark at exactly 90°) and the presets Perpendicular, Opposite, Short b and Long b appear; Long b after Short b adds a "Before:" comparison. b's entries stay within ±4, so its shadow never leaves the board.
- **`span-reach`** (linear combinations): muted a = (2, 1) and b = (1, 2), "Scale c" and "Scale d" sliders from −5 to 5 in steps of 0.5, and an ochre flag at (4, 5). The reader lands c a + d b (c a from the origin, then d b dashed from its tip, with a small ink dot at the sum) on the flag and presses Check; "Show the answer" appears after two misses. a and b are locked until Check. The sliders never limit each other: an arrow past ±5 is cut at the edge without its head, and the readout says what left the board. After Check: handles for a and b, the span sentence, the flag's weights (or why the slider can't set them), a muted dotted "span" line when a and b line up, and the presets East and north, Weights swapped, A step back and Same line. Stages: Arrows and Lists.
- **`span-shape`** (span): a = (2, 1) and b = (−4, −2), locked, with a one-shot guess "Your guess: the span of a and b is" Only the origin, A line or The whole plane; Check is refused, with a visible reason, until one is picked. After Check the span is ochre (a line edge to edge, or a ring at the origin; the whole plane only in words and a chalk note), and the presets Different lines, Nearly lined up, One zero vector and Both zero appear.
- **`city-walk`** (vector norms): a pin at (3, 4), v as an ink arrow from home, and the walking route as an ochre dotted staircase. Before Check the board says only the walk, and the reader picks what the corners 4 blocks' walk from home make: "Circle", "Diamond: tips on the streets" or "Square: sides along the streets" (one shot; Check is refused until a shape is picked). After Check: the ochre ball with its whole-number corners as muted dots, the stages Blocks and Numbers, "Shape for" (Walk, Bird, King, All three, or L1, L2, L∞ in Numbers; All three draws ink outlines, diamond solid, circle dashed, square dotted), a "Length r" slider from 1 to 5, and the presets Friend's house, Straight street, Diagonal and Nested shapes. Its folded table, `NormTable`, gives the three measures (Measure, How, Length), only the walk before Check. The shape geometry is the shared `vectorBoard/norms.ts`, which the NormBall model also uses.
- **Limits:** `validateSetup` allows at most 4 presets and refuses openings or presets outside their limits, an a + b or shadow off the board, a scale range that can carry c a off the board, a zero track or one whose length isn't a whole number, a cart goal with no whole-number answer, an `align` opening with a zero vector, a `span-reach` flag the slider can't reach or on the diagonal, a lined-up `span-reach` opening or a preset that draws off the board, a `span-shape` opening other than b = k a with k whole and |k| at least 2, and a `city-walk` guess other than the walking diamond at an even length on its slider (with at least 4 whole-number corners) or a preset without a shape and length.
- Check, the stages, the presets, the refusal notes and the live region are the guided pieces above. All math and copy live in pure modules (`model.ts`, `setups.ts`, `state.ts`, `describe.ts`) checked by `npm run check:boards`, with `city-walk`'s strings in `normsDescribe.ts`. Every rounded number goes through `vectorNumbers.ts` ([math-plots-code.md](math-plots-code.md#vectors-vectorboard2d)). The Mafs code is `VectorPlane.tsx` and the tables `CoordinateTable.tsx` and `NormTable.tsx`. Island CSS lives under the `.ms-vec-*` section of `components.css`. Try every setup at `/lab/vector-board/` in the dev server.
- **Adding a setup:** give it an id in `SetupId` and an entry in `SETUP_LIST` (`setups.ts`: kind, limits, opening, presets, stages), any new sentences in `describe.ts`, and a section at the end of the lab page. `npm run check:boards` pins the seven ids, their weight sliders, what is ochre as each opens, and a snapshot of what each prints, says and draws. Its asserts are only added to, so an eighth id needs a decision record first that says how those lists grow.

VectorBoard2D holds two vectors, a and b. A question that compares one arrow with several others belongs on [`VectorRank`](#vectorrank).

### `VectorRank`
One query arrow and the arrows stored beside it, ranked by dot product, cosine similarity or distance, on VectorBoard2D's plane ([decision 0030](../decisions/0030-vector-rank.md)). One prop: `setup`, an id from `src/components/react/vectorRank/rankSetups.ts`. An unknown id, or a setup that breaks a rule below, fails the build.

| Setup | Arrows | The guess, one pick in each row | After Check |
|---|---|---|---|
| `three-scores` (dot product vs cosine vs distance) | q = (4, 0); x₁ = (3, 1), x₂ = (4, 3), x₃ = (2, 0) | Largest dot product, largest cosine similarity, nearest tip. A different arrow wins each | The presets Start, All three agree, Move the origin and Double x₃, and the switch Scale to length 1 |
| `animal-map` (embeddings) | cat = (1, 2); dog (1, 1), lion (−1, 1), goldfish (1, −3), shark (−2, −1) | Most similar to cat, least similar to cat | No presets and no switch |
| `shared-offset` (embeddings) | The same animals, every arrow moved by (4, 2) | Largest cosine with cat | The switch Subtract the average |

```mdx
<div class="not-content">
  <VectorRank client:visible setup="three-scores" />
</div>
```

- **One shot.** Check is refused, with a visible reason, until every row has a pick; then any picks reveal. The verdict says how many matched, gives the answers, and names each row missed with what was picked there. It goes as soon as an arrow, the preset or the view changes, because it speaks only of the arrows it judged.
- **Moving an arrow.** Nothing moves before Check, because the arrows are the question. After it every tip drags on the grid within ±5, and "Move" names the arrow that one row of step buttons moves. The grab circle around a tip ends short of the next grid point, as on VectorBoard2D, so a tip one square from another can still be grabbed.
- **Drawn order and page order differ.** The switch, Move with its step buttons, and the presets are drawn right under the plane, above the verdict and the readouts: those two change length with every move, and would shift a button between two presses. In the page the verdict and the readouts come first, so that Tab goes from the verdict, which Check focuses, to the controls Check opened. The `order` rules under `.ms-vec-rank` in `components.css` do this. The status line and the handwritten note keep their room for the same reason ([decision 0037](../decisions/0037-improvements-to-boards-and-pages.md)).
- **Scale to length 1** puts a length-1 copy in each arrow's place, on a dotted circle of radius 1. The readouts say how far each copy is from q's, and that the nearest copy belongs to the arrow with the largest cosine. It is refused while q is the zero vector.
- **Subtract the average** moves every arrow back by the average of all five, which gives the animal map again. It is refused when that would push an arrow off the board.
- While either switch is on, the handles, Move and the step buttons are gone, and the status line says which switch brings them back.
- **Readouts** come after Check: who comes first by each measure, or the animals in order of cosine, then the arithmetic for each arrow. A tie is a tie: "x₁ and x₃ (tie)".
- **Table view** lists only names and coordinates before Check. After it come the length and the scores the readouts give. It is a `ValueTable` with `fit`, so it scrolls inside its own box.
- **Limits:** `validateRankSetup` allows at most 4 stored arrows, 3 guess rows and 4 presets, names of at most 8 characters that also sound different, and whole-number arrows within ±5. It refuses an opening whose rows don't each have one winner, an average that would push an opening arrow off the board or leave the answer unchanged, and a preset whose sentence isn't true of its arrows.
- **Modules:** `rankSetups.ts`, `rankModel.ts` (exact dot products, distances and rankings), `rankState.ts`, `rankDescribe.ts` (every string), `rankLayout.ts` (where the names go, and which axis numbers give way) and `rankMarks.ts` (what is drawn, in which order) are pure and checked by `npm run check:boards`. `RankPlane.tsx` and `RankSteppers.tsx` draw, and `VectorRank.tsx` wires them. The plane, the arrows, the step buttons and the label search are VectorBoard2D's own (`PlaneFrame`, `Arrow`, `AxisStepper`, `layoutAmong`), so a change to one of them changes both boards. Island CSS lives under `.ms-vec-rank` in `components.css`, on top of `.ms-vec`. Try every setup at `/lab/vector-board/` in the dev server.
- **Adding a setup:** give it an id in `RANK_SETUP_IDS` and an entry in `SETUP_LIST` (`rankSetups.ts`: names, opening, guess rows, measures, presets, view, note), its label, question and refusal in `WORDS` (`rankDescribe.ts`), and a section at the end of the lab page. A preset that teaches something needs a `LessonId`, with its test in `lessonHolds` and its sentence in `lessonLine`. "q" and "cat" are written into the sentences, so another name for the query means moving those words into the setup first. `npm run check:boards` pins the three ids, and its asserts are only added to, so a fourth id needs a decision record first that says how that list grows.

### `NormBall` (model only)
Constraint geometry for the ridge and lasso, Lagrange multiplier and weight decay pages ([decision 0021](../decisions/0021-norm-balls-and-normball-model.md)). Only the pure model exists, `normBall/model.ts`: a quadratic loss with axis-aligned contours, exact ridge, lasso and decay shares on an α grid of 0 to 6 in steps of 0.5, contour radii for drawing, and the `touch` path w₁ + w₂ = 3 as step indexes with its slide hints and Lagrange multiplier, all checked by `npm run check:boards`. The board (setups, copy, plane, table) is built once its page specs exist; until then no page can use it.

### `FunctionCurve` and its family islands
Slopes, chains, areas and layers of one-input curves, as Mafs boards ([decisions 0020](../decisions/0020-function-curve-board.md), [0026](../decisions/0026-function-curve-float-curves.md), [0034](../decisions/0034-function-curve-sigmoid-logit.md) and [0036](../decisions/0036-function-curve-honest-forecast.md)). Seven islands share one board kit (catalog, number formatter, plane, slope strip, label layout and table), one per setup family. Each takes one prop, `setup`, and throws on an id outside its family; an unknown id, or a setup whose grids or views break a rule, fails the build.

| Island | Setups |
|---|---|
| `FunctionCurve` | `ruler-to-tangent`, `corner`, `exp-slope`, `activation-slopes` |
| `FunctionCurveChain` | `chain-of-rulers` |
| `FunctionCurveArea` | `strips-to-area`, `area-so-far` |
| `FunctionCurveLayers` | `stack-layers` |
| `FunctionCurveJar` | `doubling-jar` |
| `FunctionCurveLogit` | `sigmoid-logit` |
| `FunctionCurveForecast` | `honest-forecast` |

```mdx
<div class="not-content">
  <FunctionCurve client:visible setup="ruler-to-tangent" />
  <FunctionCurveChain client:visible setup="chain-of-rulers" />
</div>
```

A ruler (a secant) runs from the point to a second point h along; on exact curves its rise, run and slope are printed in full. h is a "Ruler length h" slider over a ladder that never holds 0 (±1, ±0.5, ±0.25 before Check; down to ±0.001 after, ±0.01 on the chain). `honest-forecast` has no ruler: its guess is a place on the x-axis, not a slope.

- **`ruler-to-tangent`** (derivatives): y = x² at x = 1. The reader tries rulers on both sides, sets "Your slope at x = 1" and presses Check; "Show the answer" appears after two misses. After Check: the "Point x" slider (the point's handle is a pointer shortcut), the shorter rulers, the Tangent and Slope curve stages and the presets Bowl, S-curve (x³ at 1) and Loss ((w − 3)² at 0). Stages: Slide (squared paper, Bowl with x from 1 to 2 only), Ruler, Tangent, Slope curve.
- **`corner`** (derivatives): ReLU at x = 0. The reader tries rulers on both sides and answers "One slope" or "Two different slopes" once; Check is refused, with a visible reason, until one is picked. After Check: Point x, the shorter rulers, the stages Ruler, Tangent and Slope curve, the presets Hinge, V (|x| at 0) and Smooth (x² at 0), and on Hinge and V the "Lines under the corner" switch with a "Line slope s" slider.
- **`exp-slope`** (logarithms and exponentials): rulers on y = eˣ at x = 0, float values with "≈". The reader sets "Your slope at x = 0" (0 to 2 in quarters) and presses Check. After Check: Point x, the shorter rulers (under 0.25 they state the slope only), the stages Ruler, Tangent and Slope curve, and the presets Base e, Base 2, Base 3 and Log (log x from x = 0.5; rulers that would reach x ≤ 0 are left out, and the h note says why).
- **`activation-slopes`** (activation functions): rulers on sigmoid(x) at x = 0; the guess runs 0 to 1 in steps of 0.05. After Check: Point x from −4 to 4, the shorter rulers, the same stages, and the presets Sigmoid, Tanh, GELU and ReLU. In Slope curve the table lists "x | Value | Slope" at seven points.
- **`chain-of-rulers`** (chain rule): one ruler through u = x² + 1, y = u² and the whole chain (x² + 1)², opening at x = 1, h = 1 on the Whole chain view, whose ruler end is off the board. "Show as" picks Inner link, Outer link or Whole chain; after Check a slopes line says inner × outer (or, when the inner rise is 0, that the whole ruler is flat). After Check: Point x, a Tangent switch over all three views, and the presets Chain, Gears (2 · 3x at 0) and Loss chain ((2w − 3)² at 0).
- **`strips-to-area`** (integrals): ochre strip outlines under the hill y = ¾x²(2 − x) from 0 to 1, opening on 4 strips at left edges; the reader guesses the area (0 to 0.75 in sixteenths). After Check: 1 to 64 strips, "Strip height" Left edge, Right edge or Middle, "Show as" Strips or Area, and the presets Hill, Whole hill, Right half and Bowl.
- **`area-so-far`** (integrals): the hill shaded from 0 to "To" (0, 0.5 and 1 before Check), and a one-shot choice of where the area so far grows fastest; Check is refused until one is picked. After Check: To also at 4/3, 1.5 and 2, and "Show as" Area or Area-so-far curve, which adds a lower panel with its dot at To.
- **`stack-layers`** (activation functions): the output y = a₁ + v a₂ of two units, with a "Weight v" slider (−3 to 1 in halves) and the one-shot "Pivot" choice of the dot every line passes, named "the dot at 1, 1" and so on. After Check: "Activation" None or ReLU, the "Show the units" switch (muted dotted units), and the target presets Tent, Plateau and Ramp, drawn as hollow rings.
- **`doubling-jar`** (logarithms and exponentials): a jar of candies that doubles each night, read off an ochre point with dotted reading lines. Before Check the "Night" slider stops at 6 and the reader guesses the first night with at least 1,000 candies. After Check: half nights (up to 12 on Doubling), the stages Jar, Backward (a "Target candies" slider; the log of each target) and Log scale (Doubling and Tenfold only), and the presets Doubling, Tenfold and Base e.
- **`sigmoid-logit`** (sigmoid and logits): rulers on sigmoid(z) at the point where it equals 0.75. The reader sets "Your slope where sigmoid(z) = 0.75" (0 to 0.5 in sixteenths) and presses Check; "Show the answer" appears after two misses, and a guess of 0.25, the slope in the middle, gets a miss line of its own. After Check: the "Probability p" slider over nine values from 0.01 to 0.99 (the point's handle is a pointer shortcut that snaps to them), the shorter rulers, and four stages under "Show as". Ruler and Tangent stay on the sigmoid. Logit swaps the axes, p across and z up. Loss draws the log loss along z for the "Outcome" the reader picks, "It rained (y = 1)" or "It stayed dry (y = 0)". The ruler length and the outcome survive every change of stage and point. No presets.
- **`honest-forecast`** (loss functions): it rains on 7 days in 10, and a forecaster is charged by how far her stated chance q lands from what happens. Under the absolute rule the reader tries q at 0.5, 0.6, 0.7 and 0.8, where one dot shows the average charge, then sets "Your best forecast" (0 to 1 in tenths) and presses Check. The answer is 1, not 0.7. Each miss says what to look at, and "Show the answer" appears after two. The curve isn't drawn before Check, because its lowest end is the answer. After Check: the curve, every forecast from 0 to 1 in steps of 0.05 (0.05 to 0.95 under the log rule), a "Chance of rain" slider from 0.1 to 0.9, the rules Absolute, Squared and Log, a Tangent switch, a sentence that says where this rule's average is lowest, and a dotted "honest" line at the true chance.
- All math and copy live in pure modules checked by `npm run check:boards`. The ruler family's are `functions.ts`, `floatCurves.ts` (with `erf.ts`), `model.ts`, `setups.ts`, `state.ts`, `describe.ts`, `floatRulerCopy.ts` and `marks.ts`; each other family has its own flat files beside them (`chainSetups.ts`, `chainState.ts`, `chainDescribe.ts`, `chainMarks.ts`, and the same for `area` and `layers`), the jar's live in `functionCurveJar/`, and the logit board's in `functionCurveLogit/` (`logitModel.ts`, `logitSetups.ts`, `logitState.ts`, `logitDescribe.ts`, `logitMarks.ts`), and the forecast board's in `functionCurveForecast/` (`forecastModel.ts`, `forecastSetups.ts`, `forecastState.ts`, `forecastDescribe.ts`, `forecastMarks.ts`). Every number goes through `numbers.ts` ([math-plots-code.md](math-plots-code.md#function-curves-functioncurve)). The marks files decide every color and line style; the Mafs files (`CurvePlane.tsx`, `SlopeStrip.tsx`) only draw their lists. The table `CurveTables.tsx` folds behind Table view; on the week-3 setups a long cell breaks only before the "≈" of a "p/q ≈ d" value or before the "above" or "below" ending a Miss cell ("−2/27" over "≈ −0.0741"), and only while its table would otherwise be wider than the tray (`CurveTables` measures it; print always lets it break), so every published table fits the tray's 254 px inner width at 320 px and a table that fits keeps its height. The logit board's odds cells may also break before "to" ("1" over "to 99"), and its tables and the forecast board's set `fitBox`, so one that still doesn't fit at a large default font scrolls inside its own box, as the count tables do. An optional plane label wider than its plane is left out, never drawn past the edge. A required one, such as an axis name, stops the build or the board, because that is a mistake in the setup; only on planes under 76px, narrower than any board is designed for, is it left out too. Slice mode has only its model so far (`hill.ts`). Island CSS lives under the `.ms-fncurve-*` section of `components.css`. Try every setup at `/lab/function-curve/` in the dev server.
- **Adding to the logit board:** `functionCurveLogit/` holds one setup, `LOGIT_SETUP`, which its state, copy and marks read directly, and `npm run check:boards` pins its registry. Another question on a new curve or point grid is a new family with its own folder and island ([decision 0034](../decisions/0034-function-curve-sigmoid-logit.md)).
- **Adding a family:** add one line to `LATER_SETUPS` (`functionCurve/setups.ts`): the setup's id, its family and the island that draws it ([decision 0036](../decisions/0036-function-curve-honest-forecast.md)). The four records above it are complete and pinned; this one stays open, and `npm run check:boards` reads it one id at a time. The island calls `assertSetupFamily` with its own name and family, keeps its setups, state, strings and marks in a folder of its own, and gets a section on the lab page and checks of its own. A curve that depends on a value the reader sets goes on a `float-curve` mark as a function with an id for each value (`expected-log-7` for a chance of 0.7), not in the catalog of fixed curves.
- **The forecast board's live lines** keep room for every rule and every chance at once, and after Check for the tangent's line while its switch is off, so no control moves while the reader compares rules or presses Tangent twice. Those texts are written out in `forecastDescribe.ts`, because working them out held up a slow phone; `npm run check:boards` works them out again and fails when a changed sentence no longer matches.
- **Its rule buttons** have a CSS rule of their own (`.ms-forecast-rules`). A pressed button is bold on every board, and so a little wider, which could move the next rule. Here the pressed one is thickened by an outline, which takes no room.
- `FunctionCurve.tsx` keeps its own wiring, because the published derivatives board's tests pin it; the other six islands wire through `useGuidedBoard`.

### `DescriptiveStats`
A short list of whole numbers as dot plots on a value-positioned axis, with a data table and a summary table behind Table view ([decision 0015](../decisions/0015-descriptive-stats-board.md), [decision 0017](../decisions/0017-table-view-fold.md)). The summary shows only what the reader has committed to: nothing on `class-lineup` before Check, the quartile rows from the Quartiles step on `class-box`, and on `marks-scaling` only the numbers the chosen scale uses (none on Raw marks, where a note stands in). One prop: `setup`, the id of a configuration in `src/components/react/descriptiveStats/setups.ts` (`class-lineup`, `cafe-millionaire`, `class-spread`, `class-box`, `marks-scaling`, `pumpkin-outliers`); an unknown id, or a setup the board can't draw at 320px, fails the build.

```mdx
<div class="not-content">
  <DescriptiveStats client:visible setup="class-lineup" />
</div>
```

- **`class-lineup`** (descriptive statistics): a class of children as bars drawn to their height (Pictures), as dots (Numbers), or as order statistics (Symbols, which waits for Check). A "Line them up" switch sorts the bars; the reader picks a child under "Your pick for the middle" and presses **Check**, which says how many children are shorter and taller. Check is refused until a child is picked. The mean, median, mode, the summary table and the "Place in line" column appear only after Check. Presets load a new class, unsorted and covered again: Our class (9 children, one middle child, no mode), Ten children (our class and a tenth child of 136 cm; either middle child is right, and the verdict gives the median as halfway between them, 134.5 cm) and Shared heights (9 children, with 127 cm and 141 cm each held by 2 children, so two modes).
- **`cafe-millionaire`** (mean vs median vs mode): 9 customers' savings in thousands of dollars. "The millionaire walks in" adds a tenth value, set with the "Newcomer's savings" slider (0 to 1,000). Values past the 0–10 axis, and a mean past it, wait in a lane at the right edge as arrows that carry their number ("1,000 →", "mean 103.6 →"). Presets: Nobody new, A neighbor (6), The millionaire (1,000).
- **`class-spread`** (variance and standard deviation): "Child to move" and a "Height" slider (110 to 160 cm, also a drag strip under the axis) change one child at a time, toward the goal "without changing the mean, make σ smaller than 8 cm". "Show distances" draws each child's distance from the mean; "Also as a sample" adds x̄ and s (÷ n − 1) beside σ. Presets Our class, Tight class and Everyone 134 cm keep the previous preset's σ as a dashed ghost. Stages: Numbers and Symbols.
- **`class-box`** (box plots): three steps under the legend "Step": Line-up, Quartiles, Box plot. Presets Our class and One very tall child (148 → 162 cm, drawn past the upper fence).
- **`marks-scaling`** (standardization vs min–max scaling): two tests, out of 50 and out of 80, on a "Scale" choice of Raw marks, Min–max (0 to 1) or z-scores. Ana's marks are ringed in ochre. Presets Two tests and One very low mark on B.
- **`pumpkin-outliers`** (outlier detection): 9 pumpkins on a 0–30 kg axis with a box plot, μ and σ; a "Giant pumpkin" slider (8 to 60 kg, heavier than 30 in the lane) and a "Flag when |z| is above" choice of 2 or 3. Presets No giant (8 kg), One giant (30 kg), Two giants (30 kg each); the second giant replaces a 7 kg pumpkin, so there are always 9, and the slider moves both.
- **Limits:** `validateSetup` allows at most 4 presets and refuses a box setup without n = 4k + 1 values, a line-up class with a tie in the middle (the one middle height, or either of the two on an even class, must belong to one child), a line-up preset without a class, a slider or preset that carries a dot past the axis without a lane, and two different values closer than 5px at 320px.
- Check, stages, presets, refusals and the live region are the guided pieces above; the μ and σ marks are `chartMarks`. All math, copy and drawing data live in pure modules (`model.ts`, `datasets.ts`, `setups.ts`, `layout.ts`, `state.ts`, `describe.ts`, `chart.ts`) checked by `npm run check:boards`. Island CSS lives under the `.ms-desc-*` section of `components.css`. Try every setup at `/lab/descriptive-stats/` in the dev server.

## Code

### Fenced code blocks
Plain Markdown fences render through Expressive Code with the tuned full palette, line numbers, and the μ/σ markers. Use `collapse={1-5}` to fold set-up lines, and `title="fit.py"` for a file name.

### `PyRunner` (Astro, wraps the `PyRunControls` React island)
A runnable Python block. The code is rendered by Starlight's `<Code>` component, so it has the same highlighting and μ/σ markers as every fence. A Run button loads Pyodide 314 from jsDelivr in a Web Worker on first click (about 9 MB with NumPy, so it shows a loading state), and output appears below. Stop terminates the worker; the next Run starts a fresh one. A failed download shows a plain "check your connection" message; Python exceptions show their traceback.

| Prop | Type | Notes |
|---|---|---|
| `code` | `string` | The Python source |
| `title` | `string` | Optional file name or caption |

Only standard-library, NumPy and SciPy code can run. Keep PyTorch display-only.

## Embeds

### `MarimoEmbed` (React)
Embeds a published marimo notebook in an iframe, with a title bar and an "Open in marimo" link. Not used on any page yet.

| Prop | Type | Notes |
|---|---|---|
| `src` | `string` | URL of the published notebook |
| `height` | `string` | CSS height, default `600px` |
| `mode` | `'edit' \| 'read'` | Default `edit` |
| `title` | `string` | Optional; shows the title bar |

The iframe sandbox allows scripts and same-origin access, which marimo needs. Only embed notebooks from a host you trust, and never from this site's own origin (same-origin plus scripts would let the frame lift its own sandbox).

## Site chrome (Starlight overrides)

Overrides live in `src/components/overrides/` and are registered in `astro.config.mjs`. Keep them few; each one is a maintenance cost on every Starlight upgrade.

| Override | What it changes |
|---|---|
| `Header` | Adds the subject strip (from `src/design/domains.mjs`) with an underline on the active subject. Search and the theme toggle stay Starlight's own; Search takes the space left beside the strip and drops "Ctrl K", then the word "Search", when it is narrow, so it never runs into the icons. Below 320px, or there with a larger font, the site's name leaves the logo alone and stays for screen readers. While the search box is empty, the dialog shows "Browse by subject" (`src/components/SearchBrowse.astro`), built from `domains.mjs` and the published topics in `topics.mjs`, so released pages appear in it automatically; it hides as soon as you type |
| `Sidebar` | Wraps Starlight's own sidebar and adds the subject list at the top of the mobile menu |
| `TableOfContents` | Wraps Starlight's own "On this page" list and scrolls its panel (never the page) to keep the highlighted section in view when the list is taller than the window; jumps instead of gliding under reduced motion |
| `Footer` | Wraps Starlight's own footer and adds the author (from frontmatter on concept pages), the licenses (CC BY 4.0 text, MIT code), a prefilled "Report an error on this page" link and a link to the About page. Concept pages also get "How this page was made" (from `aiAssisted`, linking to the About page) and a closed "Cite this page" with a plain citation and a BibTeX entry, plus a print-only "Cite as" line ([decision 0023](../decisions/0023-page-footer-and-properties-table.md)). The sentences live in `footerCopy.mjs` and `src/seo/citation.mjs`, pinned by `npm run check:boards` |

The sidebar is narrowed to the active subject by Starlight route middleware (`src/routeData.ts`), not by the override, so Starlight's sidebar markup and state persistence keep working. Subjects are defined once in `src/design/domains.mjs`, which feeds both the sidebar config and the strip; the build fails if they disagree.

## Writing new components

- Read tokens with `var(--ms-*)`; never write a hex value in a component.
- Don't use heading elements for UI labels (use `<p>` or `<span>`); Starlight renders the page h1 and prose owns h2–h6.
- Interactive targets are at least 44px tall.
- Size in rem, never px, except 1px hairlines, radii, outlines and the 44px tap target, so the component grows on large screens ([foundations.md](foundations.md#large-screens)).
- A board that draws a Mafs handle lets a finger drag it: `useSquarePlane(ref)` does this for the element around the plane, and a board that sizes its plane another way gives that element `ref={letFingersDragHandles}` (`planeLines.tsx`, [decision 0032](../decisions/0032-regression-board-ui.md)). `npm run check:boards` fails on a board with a handle and neither.
- Use `useCallback` for Mafs handlers and constraint functions. Scale every px passed to Mafs by `useBoardScale()` ([math-plots-code.md](math-plots-code.md#sizes-on-large-screens)).
- Add the component to this file in the same change.
