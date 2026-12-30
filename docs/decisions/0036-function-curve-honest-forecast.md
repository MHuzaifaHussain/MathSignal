# 0036: FunctionCurve: honest-forecast, a guess of where a curve is lowest

Status: accepted, 2026-12-27, in full since the browser, NVDA and high-contrast passes of 2026-12-30. Proposed 2026-12-24. Amends [0026](0026-function-curve-float-curves.md) (its list of islands and families, and float curves drawn only from the catalog) and [0034](0034-function-curve-sigmoid-logit.md) (its Consequences line that a new family adds a registry beside the frozen ones). Amended by [0037](0037-improvements-to-boards-and-pages.md) (room for the tangent's line, axis numbers in large text, and a sleeping board as tall as the one that wakes).

## Context
The loss functions page asks a question about forecasts. It rains on 7 days in 10, and a forecaster is charged by how far her stated chance q lands from what happens. Which q keeps her average charge smallest? Under this absolute rule the answer is 1, not 0.7, so the rule doesn't reward honesty. The squared and log rules do.

The board, `honest-forecast`, draws the average charge against q. It fits none of the families FunctionCurve has. The guess is a place on the x-axis, not a slope; there is no ruler; and the state is a rule, a forecast and a chance of rain. By 0026's rule, new state fields make a new family. The absolute and squared averages are exact polynomials, which the existing `curve` mark draws. The log average depends on the chance the reader sets, so it can't be one entry in a catalog of fixed curves.

## Decision
1. **A seventh island and family, `FunctionCurveForecast` / `forecast`,** with one setup, `honest-forecast`, and its modules in `src/components/react/functionCurveForecast/` (amends 0026 item 1). It draws through the shared plane, number formatter, label layout and tables. It shares no state, reducer, views or strings with `sigmoid-logit`, so joining that family would save only a few registry lines.
2. **One open registry, `LATER_SETUPS`,** for this family and every later one (amends 0034's Consequences). The four pinned records in `functionCurve/setups.ts` stay as they are. The tests check the new registry one id at a time, never as a whole, so the next family can join it.
3. **A `float-curve` mark may carry its function,** for a curve that depends on a value the reader sets. Such a curve has an id of its own (`expected-log-7` for a chance of 0.7), and a snapshot records that id in place of the function.
4. **The curve is hidden until Check.** Before it, the plane shows one ochre dot at the forecast being tried, which can be 0.5, 0.6, 0.7 or 0.8. The dot and the words carry the question, because the line would show its lowest end. After Check the curve appears, with two things that make the point plain on every rule:
   - a short sentence above the plane that says where this rule's average is lowest: "With a 0.7 chance of rain, the average is lowest at 0.7, the honest forecast.";
   - a dotted line labeled "honest" at the true chance. On the log rule the averages at 0.6, 0.7 and 0.8 are about 2 px apart on a phone, so the picture alone can't show it.
5. **A straight line's tangent is drawn as the line itself.** On the absolute rule the curve turns ochre and heavier and takes the word "tangent". A tangent drawn as usual would cover the curve and run past a forecast of 1.
6. **A verdict names its own rule and chance, and a miss stays until the next Check, "Show the answer" or Reset.** The verdict stays true when the reader changes either. The miss names the guess it is about and tells the reader what to try, so clearing it on the first move would erase the instruction and pull the slider up under the finger.
7. **Live lines reserve their height** with `guided/LiveLines.tsx` ([0032](0032-regression-board-ui.md) item 4). After Check the room is kept for all three rules and all nine chances at once, so the rule buttons stay in place as the reader goes back and forth between them. The tangent's line keeps its room too while its switch is off. Without it, everything below moved up by 74 px when Tangent was switched off on a phone, and a second tap in the same place pressed Reset.
   - The kept texts under the plane are written out in `forecastDescribe.ts`. Working them out when the module loads took about 600 ms on a processor slowed 4 times, before the reader had done anything. `npm run check:boards` works them out again and compares, so a changed sentence that no longer fits fails there.
   - The rule buttons have one CSS rule of their own. A pressed button is bold on every board, and so a little wider, which moved the next rule sideways or onto another row. Here the pressed one keeps its width and is thickened by an outline.
8. **Heights, table widths and chunk growth are measured and recorded here.**
   - **This board may be up to 1,200 px tall** at 375 px with the table folded, over the 1,166 px at which boards are usually cut. The room is for the "Chance of rain" slider, the only control that shows a good rule rewards honesty at every chance and not just at 0.7.
   - The board is measured before that slider is built. The slider adds about 81 px, so it is built only if the board measures 1,119 px or less without it. It is also the first cut if the finished board passes 1,200 px. **It was built:** the board measured 1,100 px without it, and it stays under 1,200 px with it (Consequences).
   - Each published page may grow by at most 1 request and 0.5 KB gzip for its board's entry, and 3 requests and 1.0 KB for the page total. Past a limit the work stops for a decision. No page passed one.
9. **The planes keep room under the x-axis for its numbers in large text.** Absolute and Squared run from −1/4 to 11/10 up the y-axis, with equal scales on a square plane, and Log from −7/10 to 16/5. With less room below, the plane's edge cut the numbers on a 320 px page with a 24 px default font, as it had on the sigmoid board.

## Consequences
- Heights at 375 px with the table folded:

  | State | Height |
  |---|---|
  | Opening | 856 px |
  | Second miss, on 0.9 | 1,036 px |
  | After Check, Tangent off, tallest (Log) | 1,181 px; 1,134 px on the other rules |
  | After Check, Tangent on, tallest (Log) | the same |

  The estimates for the tallest state were 1,181 px with the chance slider and 1,100 px without it. Without it the board measured 1,100.4 px. All are over the 480 px goal, as every FunctionCurve board is.
- Widest tables at 320 px, against the tray's inner width of 254, 238 and 222 px at 16, 20 and 24 px default fonts:

  | Table | 16 px | 20 px | 24 px |
  |---|---|---|---|
  | Absolute | fits | 255 px | 306 px |
  | Squared | fits | 299 px | 359 px |
  | Log | 274 px | 343 px | 411 px |

  A table that doesn't fit scrolls in its own box (0034 item 7), and the page never scrolls sideways.
- The island's own chunk is 7,775 bytes (gzip level 9, a production build with the lab page, at the time of [0037](0037-improvements-to-boards-and-pages.md)). Only pages with this board load it.
- Growth of the published pages, against the build before this board (production build, gzip level 9, without React's client script). Entry and page total grow alike unless the row says otherwise:

  | Pages | Growth |
  |---|---|
  | the five pages with FunctionCurve boards | 1 request, 208 to 231 bytes |
  | the three vector pages | 1 request, 163 bytes |
  | the eight pages with DistributionBoard | 1 request, 180 bytes; page totals 1 request, 179 to 197 bytes |
  | the six pages with EventSpace | 1 request, 174 bytes |
  | the six pages with DescriptiveStats | 1 request, 172 bytes |
  | home, normal distribution, z-scores | 0 requests, 17 bytes; the z-scores page total 1 request, 189 bytes |
  | the four pages with BayesTheorem | nothing |

  [0035](0035-distribution-curve.md)'s Consequences hold the account of every page, board by board.
- Labels were laid out in every picture after Check, 1,098 of them, at 270, 325 and 400 px. None touches another, and both axis names always stay. Where there is no room, the dot's coordinates or a word gives way, 457 times in these 3,294 layouts, since the lines around the plane say the same.
- The published FunctionCurve setups render what they did. `sigmoid-logit` gets a snapshot of its drawings, labels and tables before `marks.ts` or `planeModel.ts` changes, and is checked against it on every `npm run check:boards` run: 870 records, 864 after Check and 6 before it.
- Marks are no longer always plain data, since a `float-curve` mark can hold a function. The comment in `marks.ts` says so.
- Known limits:
  - On a 320 px page with a 24 px default font the word "honest" is left out where there is no room for it: on Squared at a forecast of 0.6, and on Log with a chance of 0.9. The sentence above the plane says where the honest forecast is.
  - Two faults of the first version are fixed in [0037](0037-improvements-to-boards-and-pages.md): the numbers under the x-axis ran into each other in large text, and the board was 18 px taller until it had loaded.
  - NVDA and Windows high contrast were tried on this board on 2026-12-30. A real phone is still to be tried; finger drags were emulated.
- [components.md](../design-system/components.md), [math-plots-code.md](../design-system/math-plots-code.md) and [accessibility.md](../design-system/accessibility.md) hold the seventh island, a curve hidden before Check, a straight line as its own tangent, and how to add a family through `LATER_SETUPS`.

## Alternatives considered
- **A setup in the logit family.** The sigmoid page would load this board's code, and two pinned lists would change.
- **A setup in the ruler family.** It puts a rule, a chance and a hidden curve into the reducer of the published derivatives island.
- **A board outside FunctionCurve.** It needs a second plane, tangent, label layout and number formatter.
- **No board.** The page would still be complete, but the reader would read the surprise instead of finding it. This is the fallback if the board can't be finished.
- **A new mark kind that holds sampled points.** Marks would stay plain data, but three shared files would change, and the new kind would need its own drawing and layout cases.
- **Nine log curves in the shared catalog.** Every FunctionCurve page would load curves that only this board draws.
