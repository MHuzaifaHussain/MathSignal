import { useId, useRef } from "react";
import Board from "./Board";
import TrayChoice from "./TrayChoice";
import TraySlider from "./TraySlider";
import CheckButtons from "./guided/CheckButtons.tsx";
import PresetButtons from "./guided/PresetButtons.tsx";
import { RefusalNote } from "./guided/refusal.tsx";
import SpokenText from "./guided/SpokenText.tsx";
import type { SpokenLine } from "./guided/spokenLine.ts";
import TableFold from "./guided/TableFold.tsx";
import useGuidedBoard from "./guided/useGuidedBoard.ts";
import { DrawnPlane } from "./functionCurve/CurvePlane.tsx";
import CurveTables from "./functionCurve/CurveTables.tsx";
import type { Activation } from "./functionCurve/functions.ts";
import {
  LAYERS_LABELS,
  alreadyShowingLine,
  announcementFor,
  boardLabel,
  checkRefusal,
  controlsFor,
  feedbackLine,
  layersTable,
  presetsFor,
  readoutLines,
  statusLine,
  vDescription,
  vFormat,
  type LayersControlId,
} from "./functionCurve/layersDescribe.ts";
import { layersDrawing } from "./functionCurve/layersMarks.ts";
import { ACTIVATIONS, PIVOT_OPTIONS, V_STOPS, targetPresetId, type PivotChoice } from "./functionCurve/layersSetups.ts";
import { initialLayersState, layersReducer, type LayersAction, type LayersSliderKey, type LayersState } from "./functionCurve/layersState.ts";
import { assertSetupFamily } from "./functionCurve/setups.ts";
import useSquarePlane from "./vectorBoard/useSquarePlane.ts";

const ACTIVATION_OPTIONS: readonly { value: Activation; label: SpokenLine }[] = ACTIVATIONS.map((value) => ({ value, label: LAYERS_LABELS.activations[value] }));
const PIVOT_CHOICES: readonly { value: PivotChoice; label: SpokenLine }[] = PIVOT_OPTIONS.map(({ value, label }) => ({ value, label }));

/** The action the Weight v slider's value stands for, so a move and its commit go through the same reducer. */
function sliderAction(_state: LayersState, key: LayersSliderKey, value: number): LayersAction {
  switch (key) {
    case "v":
      return { type: "v", index: value };
  }
}

/** True while the board still shows the value the slider committed. */
function sliderHolds(state: LayersState, key: LayersSliderKey, value: number): boolean {
  switch (key) {
    case "v":
      return state.vIndex === value;
  }
}

interface FunctionCurveLayersProps {
  /** Which configuration to show: "stack-layers". */
  setup: string;
}

/**
 * A two-unit network's output y = a₁ + v a₂ for a weight v. With no activation every v gives a line through one dot,
 * which a one-shot question asks for; after Check, ReLU between the layers bends the output at corners, and target
 * presets give dots to hit. Every number is exact. Design and reasoning: decision 0026.
 */
export default function FunctionCurveLayers({ setup }: FunctionCurveLayersProps) {
  assertSetupFamily("FunctionCurveLayers", "layers", setup);
  const { state, announcement, feedbackRef, send, moveSlider, commitSlider, pickPreset, pressCheck } = useGuidedBoard(
    { reducer: layersReducer, announcementFor, sliderAction, sliderHolds, checkRefusal },
    setup,
    initialLayersState,
  );
  const checkReasonId = useId();
  const planeRef = useRef<HTMLDivElement>(null);
  const planeSize = useSquarePlane(planeRef);

  const controls = controlsFor(state);
  const draws = (control: LayersControlId) => controls.includes(control);
  const status = statusLine(state);
  const verdict = feedbackLine(state);
  const checkReason = checkRefusal(state);

  const tray = (
    <>
      {draws("v") && (
        <TraySlider
          label={LAYERS_LABELS.v}
          value={state.vIndex}
          min={0}
          max={V_STOPS.length - 1}
          step={1}
          largeStep={1}
          onValueChange={(value) => moveSlider("v", value)}
          onValueCommitted={(value) => commitSlider("v", value)}
          format={vFormat}
          describe={vDescription}
        />
      )}
      {/* The answer comes before Check, so a keyboard reader picks it and then tabs on to Check. */}
      {draws("pivot") && <TrayChoice legend={LAYERS_LABELS.pivot} options={PIVOT_CHOICES} value={state.choice} onChange={(choice) => send({ type: "choice", choice })} />}
      {/* Drawn after Check only, when both activations are allowed (controlsFor), so it never offers a single option. */}
      {draws("activation") && <TrayChoice legend={LAYERS_LABELS.activation} options={ACTIVATION_OPTIONS} value={state.activation} onChange={(activation) => send({ type: "activation", activation })} />}
      {draws("check") && (
        <CheckButtons
          progress={state}
          checkLabel={LAYERS_LABELS.check}
          showAnswerLabel={LAYERS_LABELS.showAnswer}
          checkRefusalId={checkReason ? checkReasonId : null}
          onCheck={() => pressCheck({ type: "check" })}
          onShowAnswer={() => send({ type: "show-answer" })}
        />
      )}
      {checkReason && <RefusalNote id={checkReasonId}>{checkReason}</RefusalNote>}
      {draws("presets") && (
        <PresetButtons
          label={LAYERS_LABELS.presets}
          caption={LAYERS_LABELS.presetsCaption}
          presets={presetsFor(state)}
          activeId={state.preset}
          onPick={(id) => {
            const preset = targetPresetId(id);
            pickPreset({ type: "preset", id: preset }, alreadyShowingLine(preset));
          }}
        />
      )}
      {draws("units") && (
        <button type="button" role="switch" aria-checked={state.unitsOn} className="ms-board-button ms-board-switch" onClick={() => send({ type: "units", on: !state.unitsOn })}>
          {LAYERS_LABELS.units}
        </button>
      )}
      {draws("table") && (
        <TableFold open={state.tableOpen} onToggle={(open) => send({ type: "table", open })}>
          <CurveTables table={layersTable(state)} />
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
          <DrawnPlane drawing={layersDrawing(state)} size={planeSize} />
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
