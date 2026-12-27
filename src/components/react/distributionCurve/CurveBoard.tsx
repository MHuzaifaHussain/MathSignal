import { useId, useState } from "react";
import Board from "../Board";
import TrayChoice from "../TrayChoice";
import TraySlider from "../TraySlider";
import CheckButtons from "../guided/CheckButtons.tsx";
import PresetButtons from "../guided/PresetButtons.tsx";
import SpokenText from "../guided/SpokenText.tsx";
import StageChoice from "../guided/StageChoice.tsx";
import TableFold from "../guided/TableFold.tsx";
import type { CheckProgress } from "../guided/guided.ts";
import { RefusalNote } from "../guided/refusal.tsx";
import useGuidedBoard from "../guided/useGuidedBoard.ts";
import ColumnChart from "../distributionBoard/ColumnChart.tsx";
import ReadPair from "../distributionBoard/ReadPair.tsx";
import SpreadSwitch from "../distributionBoard/SpreadSwitch.tsx";
import ValueTable from "../distributionBoard/ValueTable.tsx";
import { PICK_A_GUESS } from "../distributionBoard/guessGate.ts";
import CurveMarks from "./CurveMarks.tsx";
import CurveOverlay from "./CurveOverlay.tsx";
import { curveChart } from "./curveChart.ts";
import {
  STAGE_LABELS,
  alreadyShowingAnnouncement,
  announcementFor,
  boardLabel,
  chanceButtons,
  controlLabels,
  coveredText,
  feedbackLine,
  readBackOutput,
  readoutLines,
  refusalText,
  scopeLine,
  statusLine,
  tableOf,
  valueText,
  type CurveSliderId,
} from "./curveDescribe.ts";
import { assertCurveSetupId } from "./curveSetupIds.ts";
import { getCurveSetup, stretchPositions } from "./curveSetups.ts";
import {
  announceDelay,
  chartCovered,
  controlsFor,
  curveReducer,
  initialCurveState,
  readBackBlocked,
  readStops,
  stageAllowed,
  type CurveAction,
  type CurveControlId,
  type CurveState,
} from "./curveState.ts";
import { createPressRun } from "./pressRun.ts";
import { createSliderRun } from "./sliderRun.ts";

const SLIDERS: readonly string[] = ["waited", "heads", "tails", "readAt", "from", "to"] satisfies CurveSliderId[];
const isSliderAction = (action: CurveAction): action is Extract<CurveAction, { type: CurveSliderId }> => SLIDERS.includes(action.type);
/** Heads seen and Tails seen move by count; every other slider by its stop's position. */
const sliderAction = (_state: CurveState, key: CurveSliderId, value: number): CurveAction =>
  key === "heads" || key === "tails" ? { type: key, count: value } : { type: key, index: value };
const sliderHolds = (state: CurveState, key: CurveSliderId, value: number) => state[key] === value;

/** Any pick reveals, so no miss is ever counted while Check is drawn, and CheckButtons never draws "Show the answer". */
const ONE_SHOT: CheckProgress = { checked: false, failedChecks: 0 };
const neverShown = () => {
  throw new Error("CurveBoard: a one-shot guess has no answer button");
};

interface CurveCheckProps {
  label: string;
  /** Why Check is refused until a guess is picked, drawn under it and named by `aria-describedby`. */
  reason: string;
  picked: boolean;
  onCheck: () => void;
}

/**
 * GuessCheck's button and reason, drawn with CheckButtons. When this island was built, importing GuessCheck would have split
 * a chunk that every published DistributionBoard page loads (decision 0035). The regression board has since split it, so
 * this copy no longer saves a request.
 */
export function CurveCheck({ label, reason, picked, onCheck }: CurveCheckProps) {
  const reasonId = useId();
  return (
    <>
      <CheckButtons progress={ONE_SHOT} checkLabel={label} showAnswerLabel="" checkRefusalId={picked ? null : reasonId} onCheck={onCheck} onShowAnswer={neverShown} />
      {!picked && <RefusalNote id={reasonId}>{reason}</RefusalNote>}
    </>
  );
}

/**
 * The DistributionCurve island's one board (decision 0035): a distribution drawn over an axis of stops, as bars or a
 * curve and as its running total, behind a guess. Wiring only: the rules are in curveState.ts, the drawing data in curveChart.ts and every sentence in
 * curveDescribe.ts.
 */
export default function CurveBoard({ setup: setupId }: { setup: string }) {
  assertCurveSetupId(setupId);
  const { axis, flips, gate, presets, readBack, stages, waits } = getCurveSetup(setupId);
  // Where a slider's run began, so a From or To commit says whether it carried the other end.
  const [sliderRun] = useState(() => createSliderRun<CurveSliderId, CurveState>());
  // Where a run of Read back presses began, so its line says that the chance is now in use.
  const [backRun] = useState(createPressRun);
  const stateBefore = (action: CurveAction): CurveState | null => {
    if (isSliderAction(action)) return sliderRun.startOf(action.type);
    if (action.type === "table") return backRun.interruptedLine();
    return action.type === "readBack" ? backRun.startedIn() : null;
  };
  const { state, stateRef, announcement, feedbackRef, send, moveSlider, commitSlider, pickPreset } = useGuidedBoard(
    {
      reducer: curveReducer,
      announcementFor: (next: CurveState, action: CurveAction) => announcementFor(stateBefore(action) ?? next, action, next),
      sliderAction,
      sliderHolds,
      announceDelay,
      onSend: sliderRun.interrupt,
    },
    setupId,
    initialCurveState,
  );

  const chanceIds = { fewer: useId(), more: useId() };

  const controls = controlsFor(state);
  const draws = (control: CurveControlId) => controls.includes(control);
  const chart = curveChart(state);
  const table = tableOf(state);
  const covered = chartCovered(state);
  const verdict = feedbackLine(state);
  const scope = scopeLine(state);
  const positions = draws("from") ? stretchPositions(axis) : null;

  const stopSlider = (key: CurveSliderId, count: number) => (
    <TraySlider
      label={controlLabels[key]}
      value={state[key]}
      min={0}
      max={count - 1}
      step={1}
      onValueChange={(index) => {
        sliderRun.moved(key, stateRef.current);
        moveSlider(key, index);
      }}
      onValueCommitted={(index) => {
        commitSlider(key, index);
        sliderRun.ended(key);
      }}
      format={(index) => valueText(state, key, index).visible}
      describe={(index) => valueText(state, key, index).spoken}
    />
  );

  const chanceRefusal = (direction: 1 | -1) => {
    const blocked = readBackBlocked(state, direction);
    return blocked ? refusalText(blocked) : null;
  };

  const tray = (
    <>
      {draws("stage") && (
        <StageChoice
          legend={controlLabels.stage}
          options={stages.map((stage) => ({ value: stage, label: STAGE_LABELS[stage] }))}
          isAllowed={(stage) => stageAllowed(state, stage)}
          value={state.stage}
          onChange={(stage) => send({ type: "stage", stage })}
        />
      )}
      {waits && draws("waited") && stopSlider("waited", waits.length)}
      {flips !== null && draws("heads") && stopSlider("heads", flips + 1)}
      {flips !== null && draws("tails") && stopSlider("tails", flips + 1)}
      {gate && draws("guess") && (
        <TrayChoice legend={gate.question} options={gate.options.map(({ id, label }) => ({ value: id, label }))} value={state.guess} onChange={(id) => send({ type: "guess", id })} />
      )}
      {draws("check") && <CurveCheck label={controlLabels.check} reason={PICK_A_GUESS} picked={state.guess !== null} onCheck={() => send({ type: "check" })} />}
      {draws("readAt") && stopSlider("readAt", readStops(state).length)}
      {readBack && draws("readBack") && (
        <ReadPair
          label={controlLabels.readBack}
          output={readBackOutput(state).visible}
          names={{ fewer: chanceButtons.smaller, more: chanceButtons.larger }}
          refused={{ fewer: chanceRefusal(-1), more: chanceRefusal(1) }}
          ids={chanceIds}
          onStep={(direction) => {
            const blocked = readBackBlocked(stateRef.current, direction);
            backRun.pressed(stateRef.current, performance.now(), blocked !== null);
            send({ type: "readBack", direction });
          }}
        />
      )}
      {positions && stopSlider("from", positions.from)}
      {positions && draws("to") && stopSlider("to", positions.to)}
      {draws("spread") && <SpreadSwitch on={state.spreadShown} label={controlLabels.spread} onToggle={(on) => send({ type: "spread", on })} />}
      {draws("presets") && (
        <PresetButtons
          label={controlLabels.presets}
          caption={controlLabels.presets}
          presets={presets}
          activeId={state.preset}
          onPick={(id) => {
            backRun.interrupted(stateRef.current, performance.now());
            pickPreset({ type: "preset", id }, alreadyShowingAnnouncement(backRun.interruptedLine(), stateRef.current, id));
          }}
        />
      )}
      {table && draws("table") && (
        <TableFold
          open={state.tableOpen}
          onToggle={(open) => {
            backRun.interrupted(stateRef.current, performance.now());
            send({ type: "table", open });
          }}
        >
          <ValueTable fit caption={table.caption} headers={table.headers} rows={table.rows} />
        </TableFold>
      )}
    </>
  );

  return (
    <Board label={boardLabel(state)} tray={tray} onReset={() => send({ type: "reset" })} announcement={announcement}>
      <div className="ms-dist ms-dist-curve">
        <p className="ms-dist-status">
          <SpokenText line={statusLine(state)} />
        </p>
        {verdict && (
          <p ref={feedbackRef} className="ms-dist-feedback ms-dist-verdict" tabIndex={-1}>
            <SpokenText line={verdict} />
          </p>
        )}
        {scope && (
          <p className="ms-dist-status">
            <SpokenText line={scope} />
          </p>
        )}
        {covered ? (
          <div className="ms-dist-covered">
            <p>{coveredText(state)}</p>
          </div>
        ) : (
          <ColumnChart
            touching={chart.touching}
            columns={chart.columns}
            ticks={chart.ticks}
            gridlines={chart.gridlines}
            marks={chart.marks}
            columnsClass={chart.columnsClass}
            overlay={
              <>
                {chart.overlay && <CurveOverlay overlay={chart.overlay} />}
                <CurveMarks dots={chart.dots} pitchColumns={chart.pitchColumns} lumpBlock={chart.lumpBlock} />
              </>
            }
            unit={chart.unit}
            heightUnit={chart.heightUnit}
          />
        )}
        <div className="ms-dist-readouts">
          {readoutLines(state).map((readout) => (
            <p key={readout.visible} className="ms-board-readout">
              <SpokenText line={readout} />
            </p>
          ))}
        </div>
      </div>
    </Board>
  );
}
