import { useCallback, useEffect, useLayoutEffect, useReducer, useRef } from "react";
import Board from "./Board";
import TraySlider from "./TraySlider";
import CheckButtons from "./guided/CheckButtons.tsx";
import PresetButtons from "./guided/PresetButtons.tsx";
import SpokenText from "./guided/SpokenText.tsx";
import StageChoice from "./guided/StageChoice.tsx";
import TableFold from "./guided/TableFold.tsx";
import useAnnouncer from "./guided/useAnnouncer.ts";
import useCommittedSlider from "./guided/useCommittedSlider.ts";
import { DrawnPlane } from "./functionCurve/CurvePlane.tsx";
import CurveTables from "./functionCurve/CurveTables.tsx";
import type { StripRule } from "./functionCurve/area.ts";
import { areaDrawing } from "./functionCurve/areaMarks.ts";
import { STRIPS_GUESS, STRIP_RULES, type AreaPresetId } from "./functionCurve/areaSetups.ts";
import {
  AREA_LABELS,
  alreadyShowingLine,
  announcementFor,
  areaTable,
  boardLabel,
  controlsFor,
  feedbackLine,
  guessDescription,
  guessFormat,
  presetsFor,
  readoutLines,
  stageAllowed,
  statusLine,
  stripsDescription,
  stripsFormat,
  type AreaControlId,
} from "./functionCurve/areaDescribe.ts";
import {
  allowedRules,
  allowedStrips,
  areaReducer,
  initialAreaState,
  stripsPosition,
  type AreaAction,
  type AreaSliderKey,
  type AreaStage,
  type AreaState,
} from "./functionCurve/areaState.ts";
import { assertSetupFamily } from "./functionCurve/setups.ts";
import useSquarePlane from "./vectorBoard/useSquarePlane.ts";

const RULE_OPTIONS: readonly { value: StripRule; label: string }[] = STRIP_RULES.map((value) => ({ value, label: AREA_LABELS.rules[value] }));
const STAGE_OPTIONS: readonly { value: AreaStage; label: string }[] = (["strips", "area"] as const).map((value) => ({ value, label: AREA_LABELS.stages[value] }));

/** The action a slider's value stands for, so a move and its commit go through the same reducer. */
function sliderAction(state: AreaState, key: AreaSliderKey, value: number): AreaAction {
  switch (key) {
    case "guess":
      return { type: "guess", index: value };
    case "strips":
      return { type: "strips", index: allowedStrips(state)[value] };
  }
}

/** True while the board still shows the value the slider committed. */
function sliderHolds(state: AreaState, key: AreaSliderKey, value: number): boolean {
  switch (key) {
    case "guess":
      return state.guessIndex === value;
    case "strips":
      return stripsPosition(state) === value;
  }
}

interface FunctionCurveAreaProps {
  /** Which configuration to show; "strips-to-area" (and, once built, "area-so-far") belong to this island. */
  setup: string;
}

/**
 * Areas under a curve from strips: left-edge, right-edge and (after Check) middle strips under the hill from 0 to 1,
 * then the shaded area itself. Every total is exact. The board holds the area until the reader commits with Check.
 * Design and reasoning: decision 0026.
 */
export default function FunctionCurveArea({ setup }: FunctionCurveAreaProps) {
  assertSetupFamily("FunctionCurveArea", "area", setup);
  const [state, dispatch] = useReducer(areaReducer, setup, initialAreaState);
  const [announcement, announce] = useAnnouncer();
  const lastAction = useRef<AreaAction | null>(null);
  const sliderGuard = useCommittedSlider<AreaSliderKey>();
  const stateRef = useRef(state);
  // A layout effect, so a slider commit reads the state of its last move.
  useLayoutEffect(() => {
    stateRef.current = state;
  });
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const planeSize = useSquarePlane(planeRef);

  const send = useCallback(
    (action: AreaAction) => {
      sliderGuard.interrupt();
      lastAction.current = action;
      dispatch(action);
    },
    [sliderGuard],
  );

  // The ref moves with each slider change, so a commit that follows at once compares against the value just set.
  const moveSlider = useCallback(
    (key: AreaSliderKey, value: number) => {
      lastAction.current = null;
      sliderGuard.moved(key);
      const action = sliderAction(stateRef.current, key, value);
      stateRef.current = areaReducer(stateRef.current, action);
      dispatch(action);
    },
    [sliderGuard],
  );

  const commitSlider = useCallback(
    (key: AreaSliderKey, value: number) => {
      const current = stateRef.current;
      if (!sliderGuard.take(key, sliderHolds(current, key, value))) return;
      const said = announcementFor(current, sliderAction(current, key, value));
      if (said) announce(said);
    },
    [announce, sliderGuard],
  );

  // Buttons and radios speak at once.
  useEffect(() => {
    const action = lastAction.current;
    if (!action) return;
    const said = announcementFor(state, action);
    if (said) announce(said);
    // Check and "Show the answer" disappear once they've answered, so keyboard focus moves to the verdict.
    if ((action.type === "check" || action.type === "show-answer") && state.checked) feedbackRef.current?.focus();
  }, [state, announce]);

  const pickPreset = (id: AreaPresetId) => {
    // Picking the preset in view changes nothing, and then no effect runs: say so here, so the press is heard.
    const current = stateRef.current;
    const action: AreaAction = { type: "preset", id };
    if (areaReducer(current, action) === current) announce(alreadyShowingLine(id));
    send(action);
  };

  const controls = controlsFor(state);
  const draws = (control: AreaControlId) => controls.includes(control);
  const status = statusLine(state);
  const verdict = feedbackLine(state);
  const rules = allowedRules(state);

  const tray = (
    <>
      {/* The answer comes before Check, so a keyboard reader sets it and then tabs on to Check. */}
      {draws("guess") && (
        <TraySlider
          label={AREA_LABELS.guess}
          value={state.guessIndex}
          min={0}
          max={STRIPS_GUESS.maxIndex}
          step={1}
          onValueChange={(value) => moveSlider("guess", value)}
          onValueCommitted={(value) => commitSlider("guess", value)}
          format={guessFormat}
          describe={guessDescription}
        />
      )}
      {draws("strips") && (
        <TraySlider
          label={AREA_LABELS.strips}
          value={stripsPosition(state)}
          min={0}
          max={allowedStrips(state).length - 1}
          step={1}
          largeStep={1}
          onValueChange={(value) => moveSlider("strips", value)}
          onValueCommitted={(value) => commitSlider("strips", value)}
          format={stripsFormat(state)}
          describe={stripsDescription(state)}
        />
      )}
      {draws("rule") && (
        <StageChoice legend={AREA_LABELS.rule} options={RULE_OPTIONS} isAllowed={(rule) => rules.includes(rule)} value={state.rule} onChange={(rule) => send({ type: "rule", rule })} />
      )}
      {draws("show-as") && <StageChoice legend={AREA_LABELS.showAs} options={STAGE_OPTIONS} isAllowed={stageAllowed(state)} value={state.stage} onChange={(stage) => send({ type: "stage", stage })} />}
      {draws("check") && (
        <CheckButtons
          progress={state}
          checkLabel={AREA_LABELS.check}
          showAnswerLabel={AREA_LABELS.showAnswer}
          onCheck={() => send({ type: "check" })}
          onShowAnswer={() => send({ type: "show-answer" })}
        />
      )}
      {draws("presets") && (
        <PresetButtons label={AREA_LABELS.presets} caption={AREA_LABELS.presetsCaption} presets={presetsFor(state)} activeId={state.preset} onPick={(id) => pickPreset(id as AreaPresetId)} />
      )}
      {draws("table") && (
        <TableFold open={state.tableOpen} onToggle={(open) => send({ type: "table", open })}>
          <CurveTables table={areaTable(state)} />
        </TableFold>
      )}
    </>
  );

  return (
    <Board label={boardLabel(state).spoken} tray={tray} onReset={() => send({ type: "reset" })} announcement={announcement}>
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
        {/* The status line, readouts and Table view are the plane's equivalent. */}
        <div ref={planeRef} className="ms-fncurve-plane" aria-hidden="true">
          <DrawnPlane drawing={areaDrawing(state)} size={planeSize} />
        </div>
        <div className="ms-fncurve-readouts">
          {readoutLines(state).map((line) => (
            <p key={line.visible} className="ms-board-readout">
              <SpokenText line={line} />
            </p>
          ))}
        </div>
      </div>
    </Board>
  );
}
