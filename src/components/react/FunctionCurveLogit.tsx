import { useCallback, useRef } from "react";
import { type vec } from "mafs";
import Board, { type InteractionSource } from "./Board";
import ChalkNote from "./ChalkNote";
import TrayChoice from "./TrayChoice";
import TraySlider from "./TraySlider";
import CheckButtons from "./guided/CheckButtons.tsx";
import SpokenText from "./guided/SpokenText.tsx";
import StageChoice from "./guided/StageChoice.tsx";
import TableFold from "./guided/TableFold.tsx";
import useGuidedBoard from "./guided/useGuidedBoard.ts";
import { DrawnPlane } from "./functionCurve/CurvePlane.tsx";
import CurveTables from "./functionCurve/CurveTables.tsx";
import { assertSetupFamily } from "./functionCurve/setups.ts";
import {
  LOGIT_LABELS,
  announcementFor,
  boardLabel,
  chalkNote,
  controlsFor,
  feedbackLine,
  hNote,
  logitTable,
  readoutLines,
  scopeLine,
  sliderTexts,
  statusLine,
  type LogitControlId,
  type LogitSliderKey,
} from "./functionCurveLogit/logitDescribe.ts";
import { logitDrawing, nearestPIndex, pointAt } from "./functionCurveLogit/logitMarks.ts";
import type { LogitOutcome } from "./functionCurveLogit/logitModel.ts";
import { LOGIT_SETUP, type LogitStage } from "./functionCurveLogit/logitSetups.ts";
import { allowedLogitH, initialLogitState, logitHPosition, logitReducer, logitStageAllowed, type LogitAction, type LogitState } from "./functionCurveLogit/logitState.ts";
import useSquarePlane from "./vectorBoard/useSquarePlane.ts";

const STAGE_OPTIONS: readonly { value: LogitStage; label: string }[] = LOGIT_SETUP.stages.map((value) => ({ value, label: LOGIT_LABELS.stages[value] }));

/** A radio's value is text, so each outcome travels as its y written out. */
type OutcomeValue = `${LogitOutcome}`;
const OUTCOME_VALUES: Readonly<Record<LogitOutcome, OutcomeValue>> = { 1: "1", 0: "0" };
const OUTCOMES: Readonly<Record<OutcomeValue, LogitOutcome>> = { "1": 1, "0": 0 };
const OUTCOME_OPTIONS = LOGIT_SETUP.outcomes.map((y) => ({ value: OUTCOME_VALUES[y], label: LOGIT_LABELS.outcomes[y] }));

/** The action a slider's value stands for, so a move and its commit go through the same reducer. */
function sliderAction(state: LogitState, key: LogitSliderKey, value: number): LogitAction {
  switch (key) {
    case "guess":
      return { type: "guess", index: value };
    case "h":
      return { type: "h", index: allowedLogitH(state)[value] };
    case "point":
      return { type: "point", pIndex: value };
  }
}

/** True while the board still shows the value the slider committed. */
function sliderHolds(state: LogitState, key: LogitSliderKey, value: number): boolean {
  switch (key) {
    case "guess":
      return state.guessIndex === value;
    case "h":
      return logitHPosition(state) === value;
    case "point":
      return state.pIndex === value;
  }
}

interface FunctionCurveLogitProps {
  /** Which configuration to show; only "sigmoid-logit" belongs to this island. */
  setup: string;
}

/**
 * A sigmoid read by a probability: the reader picks p, and the point sits where sigmoid(z) equals it. Rulers find the
 * slope at p = 0.75; after Check come the tangent, the logit on swapped axes and the loss for each outcome. The board
 * holds the slope until the reader commits with Check. Design and reasoning: decision 0034.
 */
export default function FunctionCurveLogit({ setup }: FunctionCurveLogitProps) {
  assertSetupFamily("FunctionCurveLogit", "logit", setup);
  /** True while a drag of the point is under way and not yet announced. */
  const dragging = useRef(false);
  const { state, stateRef, dispatchSilently, announcement, announce, sliderGuard, feedbackRef, send, moveSlider, commitSlider } = useGuidedBoard(
    {
      reducer: logitReducer,
      announcementFor,
      sliderAction,
      sliderHolds,
      onSend: () => {
        dragging.current = false;
      },
      // No wait; setting it empties the live region when Check hands over to the verdict, so no old "Not yet" stays there.
      announceDelay: () => 0,
    },
    undefined,
    initialLogitState,
  );
  const planeRef = useRef<HTMLDivElement>(null);
  const planeSize = useSquarePlane(planeRef);

  // A drag snaps to the nearest probability on offer, on the stage's curve; the board speaks once it ends.
  const constrain = useCallback(
    (point: vec.Vector2): vec.Vector2 => {
      const current = stateRef.current;
      const [across, up] = pointAt({ ...current, pIndex: nearestPIndex(current.stage, point[0]) });
      return [across, up];
    },
    [stateRef],
  );
  const movePoint = useCallback(
    (point: vec.Vector2) => {
      sliderGuard.interrupt();
      dragging.current = true;
      dispatchSilently({ type: "point", pIndex: nearestPIndex(stateRef.current.stage, point[0]) });
    },
    [sliderGuard, dispatchSilently, stateRef],
  );

  const handleInteractionEnd = useCallback(
    (source: InteractionSource) => {
      if (source !== "pointer" || !dragging.current) return;
      dragging.current = false;
      const current = stateRef.current;
      const said = announcementFor(current, { type: "point", pIndex: current.pIndex });
      if (said) announce(said);
    },
    [announce, stateRef],
  );

  const controls = controlsFor(state);
  const draws = (control: LogitControlId) => controls.includes(control);
  const status = statusLine(state);
  const verdict = feedbackLine(state);
  const scope = scopeLine(state);
  const note = chalkNote(state);
  const texts = sliderTexts(state);

  const tray = (
    <>
      {/* The answer comes before Check, so a keyboard reader sets it and then tabs on to Check. */}
      {draws("guess") && (
        <TraySlider
          label={LOGIT_LABELS.guess.visible}
          spokenLabel={LOGIT_LABELS.guess.spoken}
          value={state.guessIndex}
          min={0}
          max={LOGIT_SETUP.guess.maxIndex}
          step={1}
          onValueChange={(value) => moveSlider("guess", value)}
          onValueCommitted={(value) => commitSlider("guess", value)}
          format={texts.guess.format}
          describe={texts.guess.describe}
        />
      )}
      {draws("point") && (
        <TraySlider
          label={LOGIT_LABELS.point}
          value={state.pIndex}
          min={0}
          max={LOGIT_SETUP.probabilities.length - 1}
          step={1}
          largeStep={1}
          onValueChange={(value) => moveSlider("point", value)}
          onValueCommitted={(value) => commitSlider("point", value)}
          format={texts.point.format}
          describe={texts.point.describe}
        />
      )}
      {draws("h") && (
        <TraySlider
          label={LOGIT_LABELS.h}
          value={logitHPosition(state)}
          min={0}
          max={allowedLogitH(state).length - 1}
          step={1}
          largeStep={1}
          onValueChange={(value) => moveSlider("h", value)}
          onValueCommitted={(value) => commitSlider("h", value)}
          format={texts.h.format}
          describe={texts.h.describe}
        />
      )}
      {draws("h") && (
        <p className="ms-fncurve-note">
          <SpokenText line={hNote(state)} />
        </p>
      )}
      {draws("show-as") && (
        <StageChoice
          legend={LOGIT_LABELS.showAs}
          options={STAGE_OPTIONS}
          isAllowed={(stage) => logitStageAllowed(state, stage)}
          value={state.stage}
          onChange={(stage) => send({ type: "stage", stage })}
        />
      )}
      {draws("outcome") && (
        <TrayChoice
          legend={LOGIT_LABELS.outcome}
          options={OUTCOME_OPTIONS}
          value={OUTCOME_VALUES[state.outcome]}
          onChange={(value) => send({ type: "outcome", outcome: OUTCOMES[value] })}
        />
      )}
      {draws("check") && (
        <CheckButtons
          progress={state}
          checkLabel={LOGIT_LABELS.check}
          showAnswerLabel={LOGIT_LABELS.showAnswer}
          onCheck={() => send({ type: "check" })}
          onShowAnswer={() => send({ type: "show-answer" })}
        />
      )}
      {draws("table") && (
        <TableFold open={state.tableOpen} onToggle={(open) => send({ type: "table", open })}>
          <CurveTables table={logitTable(state)} />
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
        {scope && (
          <p className="ms-fncurve-status">
            <SpokenText line={scope} />
          </p>
        )}
        {note && <ChalkNote long={note.long} short={note.short} />}
        {/* The status line, readouts and Table view are the plane's equivalent; its handle is out of the tab order. */}
        <div ref={planeRef} className="ms-fncurve-plane" aria-hidden="true">
          <DrawnPlane drawing={logitDrawing(state)} size={planeSize} onMovePoint={movePoint} constrain={constrain} />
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
