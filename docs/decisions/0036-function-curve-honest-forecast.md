# 0036: FunctionCurve: honest-forecast, a guess of where a curve is lowest

Status: proposed, 2026-12-24. Amends [0026](0026-function-curve-float-curves.md) (its list of islands and families, and float curves drawn only from the catalog) and [0034](0034-function-curve-sigmoid-logit.md) (its Consequences line that a new family adds a registry beside the frozen ones).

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
6. **A verdict names its own rule and chance, and a miss stays until the next Check or Reset.** The verdict stays true when the reader changes either. The miss names the guess it is about and tells the reader what to try, so clearing it on the first move would erase the instruction and pull the slider up under the finger.
7. **Live lines reserve their height** with `guided/LiveLines.tsx` ([0032](0032-regression-board-ui.md) item 4). After Check the room is kept for all three rules at once, so the rule buttons stay in place as the reader goes back and forth between them.
8. **Heights, table widths and chunk growth are measured and recorded here.**
   - **This board may be up to 1,200 px tall** at 375 px with the table folded, over the 1,166 px at which boards are usually cut. The room is for the "Chance of rain" slider, the only control that shows a good rule rewards honesty at every chance and not just at 0.7.
   - The board is measured before that slider is built. The slider adds about 81 px, so it is built only if the board measures 1,119 px or less without it. It is also the first cut if the finished board passes 1,200 px.
   - Each published page may grow by at most 1 request and 0.5 KB gzip for its board's entry, and 3 requests and 1.0 KB for the page total. Past a limit the work stops for a decision.

## Consequences
- Heights at 375 px with the table folded, for the opening, the second miss, and after Check with the Tangent off and on: measured in the browser pass. The estimate for the tallest state is 1,181 px with the chance slider and 1,100 px without it.
- Table widths at 320 px with 16, 20 and 24 px fonts: measured in the browser pass. A table that doesn't fit scrolls in its own box (0034 item 7).
- The island's own chunk, and the growth of the published FunctionCurve pages: measured in the browser pass.
- The published FunctionCurve setups render what they did. `sigmoid-logit` gets a snapshot of its drawings, labels and tables before `marks.ts` or `planeModel.ts` changes, and is checked against it on every `npm run check:boards` run.
- Marks are no longer always plain data, since a `float-curve` mark can hold a function. The comment in `marks.ts` says so.
- If the chance slider is cut, the board stays at a 0.7 chance of rain, and the page says in words what happens at other chances.
- [components.md](../design-system/components.md), [math-plots-code.md](../design-system/math-plots-code.md) and [accessibility.md](../design-system/accessibility.md) gain the seventh island, a curve hidden before Check, a straight line as its own tangent, and `LATER_SETUPS`.

## Alternatives considered
- **A setup in the logit family.** The sigmoid page would load this board's code, and two pinned lists would change.
- **A setup in the ruler family.** It puts a rule, a chance and a hidden curve into the reducer of the published derivatives island.
- **A board outside FunctionCurve.** It needs a second plane, tangent, label layout and number formatter.
- **No board.** The page would still be complete, but the reader would read the surprise instead of finding it. This is the fallback if the board can't be finished.
- **A new mark kind that holds sampled points.** Marks would stay plain data, but three shared files would change, and the new kind would need its own drawing and layout cases.
- **Nine log curves in the shared catalog.** Every FunctionCurve page would load curves that only this board draws.
