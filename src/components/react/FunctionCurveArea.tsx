import { useId, useRef } from "react";
import Board from "./Board";
import TrayChoice from "./TrayChoice";
import TraySlider from "./TraySlider";
import CheckButtons from "./guided/CheckButtons.tsx";
import PresetButtons from "./guided/PresetButtons.tsx";
import { RefusalNote } from "./guided/refusal.tsx";
import SpokenText from "./guided/SpokenText.tsx";
import StageChoice from "./guided/StageChoice.tsx";
import TableFold from "./guided/TableFold.tsx";
import useGuidedBoard from "./guided/useGuidedBoard.ts";
import { DrawnPlane } from "./functionCurve/CurvePlane.tsx";
import CurveTables from "./functionCurve/CurveTables.tsx";
import { DrawnStrip } from "./functionCurve/SlopeStrip.tsx";
import type { StripRule } from "./functionCurve/area.ts";
import { areaDrawing, panelDrawing } from "./functionCurve/areaMarks.ts";
import { FASTEST_CHOICES, STRIPS_GUESS, STRIP_RULES, type AreaPresetId, type FastestChoice } from "./functionCurve/areaSetups.ts";
import {
  AREA_LABELS,
  TO_LABELS,
  alreadyShowingLine,
  announcementFor,
  areaTable,
  boardLabel,
  checkRefusal,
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
  toDescription,
  toFormat,
  type AreaControlId,
} from "./functionCurve/areaDescribe.ts";
import {
  allowedRules,
  allowedStrips,
  allowedTo,
  areaReducer,
  initialAreaState,
  stripsPosition,
  toPosition,
  type AreaAction,
  type AreaSliderKey,
  type AreaStage,
  type AreaState,
  type StripsState,
  type ToState,
} from "./functionCurve/areaState.ts";
import type { SpokenLine } from "./guided/spokenLine.ts";
import { assertSetupFamily } from "./functionCurve/setups.ts";
import useSquarePlane from "./vectorBoard/useSquarePlane.ts";

const RULE_OPTIONS: readonly { value: StripRule; label: string }[] = STRIP_RULES.map((value) => ({ value, label: AREA_LABELS.rules[value] }));
const STRIPS_STAGE_OPTIONS: readonly { value: AreaStage; label: string }[] = (["strips", "area"] as const).map((value) => ({ value, label: AREA_LABELS.stages[value] }));
const TO_STAGE_OPTIONS: readonly { value: AreaStage; label: string }[] = (["area", "area-so-far"] as const).map((value) => ({ value, label: TO_LABELS.stages[value] }));
const CHOICE_OPTIONS: readonly { value: FastestChoice; label: SpokenLine }[] = FASTEST_CHOICES.map((value) => ({ value, label: TO_LABELS.choices[value] }));

function stripsOf(state: AreaState, key: AreaSliderKey): StripsState {
  if (state.setupId !== "strips-to-area") throw new Error(`FunctionCurveArea: area-so-far has no "${key}" slider`);
  return state;
}

function toStateOf(state: AreaState, key: AreaSliderKey): ToState {
  if (state.setupId !== "area-so-far") throw new Error(`FunctionCurveArea: strips-to-area has no "${key}" slider`);
  return state;
}

/** The action a slider's value stands for, so a move and its commit go through the same reducer. */
function sliderAction(state: AreaState, key: AreaSliderKey, value: number): AreaAction {
  switch (key) {
    case "guess":
      return { type: "guess", index: value };
    case "strips":
      return { type: "strips", index: allowedStrips(stripsOf(state, key))[value] };
    case "to":
      return { type: "to", index: allowedTo(toStateOf(state, key))[value] };
  }
}

/** True while the board still shows the value the slider committed. */
function sliderHolds(state: AreaState, key: AreaSliderKey, value: number): boolean {
  switch (key) {
    case "guess":
      return stripsOf(state, key).guessIndex === value;
    case "strips":
      return stripsPosition(stripsOf(state, key)) === value;
    case "to":
      return toPosition(toStateOf(state, key)) === value;
  }
}

interface FunctionCurveAreaProps {
  /** Which configuration to show: "strips-to-area" or "area-so-far". */
  setup: string;
}

/**
 * Areas under a curve. strips-to-area: left-edge, right-edge and (after Check) middle strips under the hill from 0 to
 * 1, then the shaded area itself. area-so-far: the hill shaded from 0 to To, a one-shot question on where that area
 * grows fastest, then the area-so-far curve in a panel under the plane. Every number is exact. Each board holds its
 * answer until the reader commits with Check. Design and reasoning: decision 0026.
 */
export default function FunctionCurveArea({ setup }: FunctionCurveAreaProps) {
  assertSetupFamily("FunctionCurveArea", "area", setup);
  const { state, announcement, feedbackRef, send, moveSlider, commitSlider, pickPreset, pressCheck } = useGuidedBoard(
    { reducer: areaReducer, announcementFor, sliderAction, sliderHolds, checkRefusal },
    setup,
    initialAreaState,
  );
  const checkReasonId = useId();
  const planeRef = useRef<HTMLDivElement>(null);
  const planeSize = useSquarePlane(planeRef);

  const controls = controlsFor(state);
  const draws = (control: AreaControlId) => controls.includes(control);
  const status = statusLine(state);
  const verdict = feedbackLine(state);
  const checkReason = checkRefusal(state);
  const panel = panelDrawing(state);
  const strips = state.setupId === "strips-to-area" ? state : null;
  const to = state.setupId === "area-so-far" ? state : null;

  const tray = (
    <>
      {/* The answer comes before Check, so a keyboard reader sets it and then tabs on to Check. */}
      {strips && draws("guess") && (
        <TraySlider
          label={AREA_LABELS.guess}
          value={strips.guessIndex}
          min={0}
          max={STRIPS_GUESS.maxIndex}
          step={1}
          onValueChange={(value) => moveSlider("guess", value)}
          onValueCommitted={(value) => commitSlider("guess", value)}
          format={guessFormat}
          describe={guessDescription}
        />
      )}
      {strips && draws("strips") && (
        <TraySlider
          label={AREA_LABELS.strips}
          value={stripsPosition(strips)}
          min={0}
          max={allowedStrips(strips).length - 1}
          step={1}
          largeStep={1}
          onValueChange={(value) => moveSlider("strips", value)}
          onValueCommitted={(value) => commitSlider("strips", value)}
          format={stripsFormat(strips)}
          describe={stripsDescription(strips)}
        />
      )}
      {strips && draws("rule") && (
        <StageChoice legend={AREA_LABELS.rule} options={RULE_OPTIONS} isAllowed={(rule) => allowedRules(strips).includes(rule)} value={strips.rule} onChange={(rule) => send({ type: "rule", rule })} />
      )}
      {to && draws("to") && (
        <TraySlider
          label={TO_LABELS.to}
          value={toPosition(to)}
          min={0}
          max={allowedTo(to).length - 1}
          step={1}
          largeStep={1}
          onValueChange={(value) => moveSlider("to", value)}
          onValueCommitted={(value) => commitSlider("to", value)}
          format={toFormat(to)}
          describe={toDescription(to)}
        />
      )}
      {to && draws("choice") && <TrayChoice legend={TO_LABELS.choice} options={CHOICE_OPTIONS} value={to.choice} onChange={(choice) => send({ type: "choice", choice })} />}
      {draws("show-as") && (
        <StageChoice
          legend={AREA_LABELS.showAs}
          options={to ? TO_STAGE_OPTIONS : STRIPS_STAGE_OPTIONS}
          isAllowed={stageAllowed(state)}
          value={state.stage}
          onChange={(stage) => send({ type: "stage", stage })}
        />
      )}
      {draws("check") && (
        <CheckButtons
          progress={state}
          checkLabel={AREA_LABELS.check}
          showAnswerLabel={AREA_LABELS.showAnswer}
          checkRefusalId={checkReason ? checkReasonId : null}
          onCheck={() => pressCheck({ type: "check" })}
          onShowAnswer={() => send({ type: "show-answer" })}
        />
      )}
      {checkReason && <RefusalNote id={checkReasonId}>{checkReason}</RefusalNote>}
      {draws("presets") && (
        <PresetButtons
          label={AREA_LABELS.presets}
          caption={AREA_LABELS.presetsCaption}
          presets={presetsFor(state)}
          activeId={strips?.preset ?? null}
          onPick={(id) => pickPreset({ type: "preset", id: id as AreaPresetId }, alreadyShowingLine(id as AreaPresetId))}
        />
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
        {panel && (
          <div className="ms-fncurve-strip" aria-hidden="true">
            <DrawnStrip drawing={panel} width={planeSize} />
          </div>
        )}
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
