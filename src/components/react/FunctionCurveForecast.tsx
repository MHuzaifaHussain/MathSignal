import { useCallback, useRef } from "react";
import { type vec } from "mafs";
import Board from "./Board";
import TraySlider from "./TraySlider";
import CheckButtons from "./guided/CheckButtons.tsx";
import LiveLines from "./guided/LiveLines.tsx";
import PresetButtons from "./guided/PresetButtons.tsx";
import SpokenText from "./guided/SpokenText.tsx";
import TableFold from "./guided/TableFold.tsx";
import useGuidedBoard from "./guided/useGuidedBoard.ts";
import { DrawnPlane } from "./functionCurve/CurvePlane.tsx";
import CurveTables from "./functionCurve/CurveTables.tsx";
import { assertSetupFamily } from "./functionCurve/setups.ts";
import {
  FORECAST_LABELS,
  alreadyShowingLine,
  announcementFor,
  boardLabel,
  controlsFor,
  feedbackLine,
  forecastTable,
  logNote,
  readoutLiveLines,
  sliderTexts,
  statusLine,
  statusLiveLines,
  type ForecastControlId,
  type ForecastSliderKey,
} from "./functionCurveForecast/forecastDescribe.ts";
import { forecastDrawing, nearestForecastIndex, pointAt } from "./functionCurveForecast/forecastMarks.ts";
import type { Rule } from "./functionCurveForecast/forecastModel.ts";
import { FORECAST_SETUP, MAX_CHANCE_INDEX, MIN_CHANCE_INDEX } from "./functionCurveForecast/forecastSetups.ts";
import { allowedForecasts, forecastPosition, forecastReducer, initialForecastState, type ForecastAction, type ForecastState } from "./functionCurveForecast/forecastState.ts";
import useSquarePlane from "./vectorBoard/useSquarePlane.ts";

const RULE_BUTTONS = FORECAST_SETUP.rules.map((rule) => ({ id: rule, label: FORECAST_LABELS.rules[rule] }));

/** The action a slider's value stands for, so a move and its commit go through the same reducer. */
function sliderAction(state: ForecastState, key: ForecastSliderKey, value: number): ForecastAction {
  switch (key) {
    case "forecast":
      return { type: "forecast", index: allowedForecasts(state)[value] };
    case "guess":
      return { type: "guess", index: value };
    case "chance":
      return { type: "chance", index: value };
  }
}

/** True while the board still shows the value the slider committed. */
function sliderHolds(state: ForecastState, key: ForecastSliderKey, value: number): boolean {
  switch (key) {
    case "forecast":
      return forecastPosition(state) === value;
    case "guess":
      return state.guessIndex === value;
    case "chance":
      return state.chanceIndex === value;
  }
}

interface FunctionCurveForecastProps {
  /** Which configuration to show; only "honest-forecast" belongs to this island. */
  setup: string;
}

/**
 * A forecaster charged by how far her stated chance of rain lands from what happens. The reader tries four forecasts
 * under one rule and guesses which forecast has the smallest average charge; after Check come the curve, two more rules,
 * other chances of rain and the tangent. Design and reasoning: decision 0036.
 */
export default function FunctionCurveForecast({ setup }: FunctionCurveForecastProps) {
  assertSetupFamily("FunctionCurveForecast", "forecast", setup);
  /** True once the dot has moved on the plane and the board hasn't said so yet. */
  const dotMoved = useRef(false);
  const { state, stateRef, dispatchSilently, announcement, announce, sliderGuard, feedbackRef, send, moveSlider, commitSlider, pickPreset } = useGuidedBoard(
    {
      reducer: forecastReducer,
      announcementFor,
      sliderAction,
      sliderHolds,
      onSend: () => {
        dotMoved.current = false;
      },
      // No wait; setting it empties the live region when Check hands over to the verdict, so no old "Not yet" stays there.
      announceDelay: () => 0,
    },
    undefined,
    initialForecastState,
  );
  const planeRef = useRef<HTMLDivElement>(null);
  const planeSize = useSquarePlane(planeRef);

  // A drag snaps to the nearest forecast on offer, on the current rule's average; the board speaks once it ends.
  const constrain = useCallback(
    (point: vec.Vector2): vec.Vector2 => {
      const current = stateRef.current;
      const [across, up] = pointAt({ ...current, forecastIndex: nearestForecastIndex(current, point[0]) });
      return [across, up];
    },
    [stateRef],
  );
  const movePoint = useCallback(
    (point: vec.Vector2) => {
      const current = stateRef.current;
      const index = nearestForecastIndex(current, point[0]);
      // Mafs also reports a plain click and a drag within one step. Neither moves the dot, so neither is spoken.
      if (index === current.forecastIndex) return;
      const action: ForecastAction = { type: "forecast", index };
      // The ref moves with the drag, as with a slider, so a quick move back is compared with the place just left.
      stateRef.current = forecastReducer(current, action);
      sliderGuard.interrupt();
      dotMoved.current = true;
      dispatchSilently(action);
    },
    [sliderGuard, dispatchSilently, stateRef],
  );
  const handleInteractionEnd = useCallback(() => {
    if (!dotMoved.current) return;
    dotMoved.current = false;
    const current = stateRef.current;
    const said = announcementFor(current, { type: "forecast", index: current.forecastIndex });
    if (said) announce(said);
  }, [announce, stateRef]);

  const controls = controlsFor(state);
  const draws = (control: ForecastControlId) => controls.includes(control);
  const status = statusLine(state);
  const verdict = feedbackLine(state);
  const note = logNote(state);
  const texts = sliderTexts(state);

  const tray = (
    <>
      {/* First, right under the numbers it changes. */}
      {draws("forecast") && (
        <TraySlider
          label={FORECAST_LABELS.forecast}
          value={forecastPosition(state)}
          min={0}
          max={allowedForecasts(state).length - 1}
          step={1}
          onValueChange={(value) => moveSlider("forecast", value)}
          onValueCommitted={(value) => commitSlider("forecast", value)}
          format={texts.forecast.format}
          describe={texts.forecast.describe}
        />
      )}
      {draws("guess") && (
        <TraySlider
          label={FORECAST_LABELS.guess}
          value={state.guessIndex}
          min={0}
          max={FORECAST_SETUP.guess.maxIndex}
          step={1}
          onValueChange={(value) => moveSlider("guess", value)}
          onValueCommitted={(value) => commitSlider("guess", value)}
          format={texts.guess.format}
          describe={texts.guess.describe}
        />
      )}
      {draws("chance") && (
        <TraySlider
          label={FORECAST_LABELS.chance}
          value={state.chanceIndex}
          min={MIN_CHANCE_INDEX}
          max={MAX_CHANCE_INDEX}
          step={1}
          onValueChange={(value) => moveSlider("chance", value)}
          onValueCommitted={(value) => commitSlider("chance", value)}
          format={texts.chance.format}
          describe={texts.chance.describe}
        />
      )}
      {draws("check") && (
        <CheckButtons
          progress={state}
          checkLabel={FORECAST_LABELS.check}
          showAnswerLabel={FORECAST_LABELS.showAnswer}
          onCheck={() => send({ type: "check" })}
          onShowAnswer={() => send({ type: "show-answer" })}
        />
      )}
      {draws("rule") && (
        <div className="ms-forecast-rules">
          <PresetButtons
            label={FORECAST_LABELS.rule}
            caption={FORECAST_LABELS.rule}
            presets={RULE_BUTTONS}
            activeId={state.rule}
            onPick={(id) => pickPreset({ type: "rule", rule: id as Rule }, alreadyShowingLine(id as Rule))}
          />
        </div>
      )}
      {/* Under the buttons that bring it up, so they stay where they are. */}
      {note && (
        <p className="ms-fncurve-note">
          <SpokenText line={note} />
        </p>
      )}
      {draws("tangent") && (
        <button type="button" role="switch" aria-checked={state.tangentOn} className="ms-board-button ms-board-switch" onClick={() => send({ type: "tangent", on: !state.tangentOn })}>
          {FORECAST_LABELS.tangent}
        </button>
      )}
      {draws("table") && (
        <TableFold open={state.tableOpen} onToggle={(open) => send({ type: "table", open })}>
          <CurveTables table={forecastTable(state)} />
        </TableFold>
      )}
    </>
  );

  return (
    <Board label={boardLabel(state).spoken} tray={tray} onReset={() => send({ type: "reset" })} announcement={announcement} onInteractionEnd={handleInteractionEnd}>
      <div className="ms-fncurve">
        {status && (
          <p className="ms-fncurve-status">
            <SpokenText line={status} />
          </p>
        )}
        {verdict && (
          <p ref={feedbackRef} className="ms-fncurve-feedback" tabIndex={-1}>
            <SpokenText line={verdict} />
          </p>
        )}
        {/* What the rule does sits above the plane, what this forecast costs under it. */}
        <div className="ms-fncurve-status">
          <LiveLines type="status" lines={statusLiveLines(state)} />
        </div>
        {/* The live lines and Table view are the plane's equivalent; its handle is out of the tab order. */}
        <div ref={planeRef} className="ms-fncurve-plane" aria-hidden="true">
          <DrawnPlane drawing={forecastDrawing(state)} size={planeSize} onMovePoint={movePoint} constrain={constrain} />
        </div>
        <div className="ms-fncurve-readouts">
          <LiveLines lines={readoutLiveLines(state)} />
        </div>
      </div>
    </Board>
  );
}
