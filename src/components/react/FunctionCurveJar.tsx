import { useRef } from "react";
import Board from "./Board";
import TraySlider from "./TraySlider";
import { layoutPlaneSize } from "./boardScale.ts";
import CheckButtons from "./guided/CheckButtons.tsx";
import PresetButtons from "./guided/PresetButtons.tsx";
import SpokenText from "./guided/SpokenText.tsx";
import StageChoice from "./guided/StageChoice.tsx";
import TableFold from "./guided/TableFold.tsx";
import useGuidedBoard from "./guided/useGuidedBoard.ts";
import { DrawnPlane } from "./functionCurve/CurvePlane.tsx";
import CurveTables from "./functionCurve/CurveTables.tsx";
import { assertSetupFamily } from "./functionCurve/setups.ts";
import { JAR_GUESS, TARGETS, type JarPresetId } from "./functionCurveJar/jarSetups.ts";
import {
  JAR_LABELS,
  STAGE_OPTIONS,
  alreadyShowingLine,
  announcementFor,
  boardLabel,
  controlsFor,
  feedbackLine,
  gridlinesLeftOutLine,
  guessDescription,
  guessFormat,
  jarTable,
  nightDescription,
  nightFormat,
  noticeLine,
  presetsFor,
  readoutLines,
  statusLine,
  targetDescription,
  targetFormat,
  type JarControlId,
} from "./functionCurveJar/jarDescribe.ts";
import { jarDrawing } from "./functionCurveJar/jarMarks.ts";
import { allowedNights, initialJarState, jarReducer, nightPosition, stageAllowed, type JarAction, type JarSliderKey, type JarState } from "./functionCurveJar/jarState.ts";
import useBoardScale from "./useBoardScale.ts";
import useSquarePlane from "./vectorBoard/useSquarePlane.ts";

/** The action a slider's value stands for, so a move and its commit go through the same reducer. */
function sliderAction(state: JarState, key: JarSliderKey, value: number): JarAction {
  switch (key) {
    case "night":
      return { type: "night", index: allowedNights(state)[value] };
    case "target":
      return { type: "target", index: value };
    case "guess":
      return { type: "guess", index: value };
  }
}

/** True while the board still shows the value the slider committed. */
function sliderHolds(state: JarState, key: JarSliderKey, value: number): boolean {
  switch (key) {
    case "night":
      return nightPosition(state) === value;
    case "target":
      return state.targetIndex === value;
    case "guess":
      return state.guessIndex === value;
  }
}

interface FunctionCurveJarProps {
  /** Which configuration to show: "doubling-jar". */
  setup: string;
}

/**
 * A jar of candies that doubles every night. Before Check the reader watches the first week and guesses the first
 * night with at least 1,000 candies; after it, half nights, the jar read backward (the log of each target), a log scale
 * where each night climbs one gridline, and the Tenfold and Base e jars. Design and reasoning: decision 0026.
 */
export default function FunctionCurveJar({ setup }: FunctionCurveJarProps) {
  assertSetupFamily("FunctionCurveJar", "jar", setup);
  const { state, announcement, feedbackRef, send, moveSlider, commitSlider, pickPreset } = useGuidedBoard(
    { reducer: jarReducer, announcementFor, sliderAction, sliderHolds },
    setup,
    initialJarState,
  );
  const planeRef = useRef<HTMLDivElement>(null);
  const planeSize = useSquarePlane(planeRef);

  const controls = controlsFor(state);
  const draws = (control: JarControlId) => controls.includes(control);
  const status = statusLine(state);
  const verdict = feedbackLine(state);
  const notice = noticeLine(state);
  // Measured at the base size, as DrawnPlane lays out its labels.
  const unnumbered = gridlinesLeftOutLine(state, layoutPlaneSize(planeSize, useBoardScale()));

  const tray = (
    <>
      {draws("night") && (
        <TraySlider
          label={JAR_LABELS.night}
          value={nightPosition(state)}
          min={0}
          max={allowedNights(state).length - 1}
          step={1}
          onValueChange={(value) => moveSlider("night", value)}
          onValueCommitted={(value) => commitSlider("night", value)}
          format={nightFormat(state)}
          describe={nightDescription(state)}
        />
      )}
      {draws("target") && (
        <TraySlider
          label={JAR_LABELS.target}
          value={state.targetIndex}
          min={0}
          max={TARGETS.length - 1}
          step={1}
          largeStep={1}
          onValueChange={(value) => moveSlider("target", value)}
          onValueCommitted={(value) => commitSlider("target", value)}
          format={targetFormat}
          describe={targetDescription}
        />
      )}
      {/* The answer comes before Check, so a keyboard reader sets it and then tabs on to Check. */}
      {draws("guess") && (
        <TraySlider
          label={JAR_LABELS.guess}
          value={state.guessIndex}
          min={0}
          max={JAR_GUESS.nights.length - 1}
          step={1}
          onValueChange={(value) => moveSlider("guess", value)}
          onValueCommitted={(value) => commitSlider("guess", value)}
          format={guessFormat}
          describe={guessDescription}
        />
      )}
      {draws("show-as") && (
        <StageChoice legend={JAR_LABELS.showAs} options={STAGE_OPTIONS} isAllowed={stageAllowed(state)} value={state.stage} onChange={(stage) => send({ type: "stage", stage })} />
      )}
      {draws("check") && (
        <CheckButtons
          progress={state}
          checkLabel={JAR_LABELS.check}
          showAnswerLabel={JAR_LABELS.showAnswer}
          onCheck={() => send({ type: "check" })}
          onShowAnswer={() => send({ type: "show-answer" })}
        />
      )}
      {draws("presets") && (
        <PresetButtons
          label={JAR_LABELS.presets}
          caption={JAR_LABELS.presetsCaption}
          presets={presetsFor(state)}
          activeId={state.preset}
          onPick={(id) => pickPreset({ type: "preset", id: id as JarPresetId }, alreadyShowingLine(id as JarPresetId))}
        />
      )}
      {draws("table") && (
        <TableFold open={state.tableOpen} onToggle={(open) => send({ type: "table", open })}>
          <CurveTables table={jarTable(state)} />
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
          <DrawnPlane drawing={jarDrawing(state)} size={planeSize} />
        </div>
        <div className="ms-fncurve-readouts">
          {readoutLines(state).map((line) => (
            <p key={line.visible} className="ms-board-readout">
              <SpokenText line={line} />
            </p>
          ))}
          {unnumbered && (
            <p className="ms-board-readout">
              <SpokenText line={unnumbered} />
            </p>
          )}
          {notice && (
            <p className="ms-board-readout">
              <SpokenText line={notice} />
            </p>
          )}
        </div>
      </div>
    </Board>
  );
}
