import { useState } from "react";
import Board from "../Board";
import TrayChoice from "../TrayChoice";
import TraySlider from "../TraySlider";
import GuessCheck from "../guided/GuessCheck.tsx";
import PresetButtons from "../guided/PresetButtons.tsx";
import SpokenText from "../guided/SpokenText.tsx";
import TableFold from "../guided/TableFold.tsx";
import useGuidedBoard from "../guided/useGuidedBoard.ts";
import ColumnChart from "../distributionBoard/ColumnChart.tsx";
import SpreadSwitch from "../distributionBoard/SpreadSwitch.tsx";
import ValueTable from "../distributionBoard/ValueTable.tsx";
import { PICK_A_GUESS } from "../distributionBoard/guessGate.ts";
import CurveMarks from "./CurveMarks.tsx";
import CurveOverlay from "./CurveOverlay.tsx";
import { curveChart } from "./curveChart.ts";
import {
  alreadyShowingLine,
  announcementFor,
  boardLabel,
  controlLabels,
  coveredText,
  feedbackLine,
  readoutLines,
  scopeLine,
  statusLine,
  tableOf,
  valueText,
  type CurveSliderId,
} from "./curveDescribe.ts";
import { assertCurveSetupId } from "./curveSetupIds.ts";
import { getCurveSetup, stretchPositions } from "./curveSetups.ts";
import { announceDelay, chartCovered, controlsFor, curveReducer, initialCurveState, type CurveAction, type CurveControlId, type CurveState } from "./curveState.ts";
import { createSliderRun } from "./sliderRun.ts";

const isSliderAction = (action: CurveAction): action is Extract<CurveAction, { type: CurveSliderId }> => action.type === "from" || action.type === "to" || action.type === "waited";
const sliderAction = (_state: CurveState, key: CurveSliderId, value: number): CurveAction => ({ type: key, index: value });
const sliderHolds = (state: CurveState, key: CurveSliderId, value: number) => state[key] === value;

/**
 * The DistributionCurve island's one board (decision 0035): a distribution drawn as a curve over an axis of stops, behind
 * a guess. Wiring only: the rules are in curveState.ts, the drawing data in curveChart.ts and every sentence in
 * curveDescribe.ts.
 */
export default function CurveBoard({ setup: setupId }: { setup: string }) {
  assertCurveSetupId(setupId);
  const { axis, gate, presets, waits } = getCurveSetup(setupId);
  // Where a slider's run began, so a From or To commit says whether it carried the other end.
  const [sliderRun] = useState(() => createSliderRun<CurveSliderId, CurveState>());
  const { state, stateRef, announcement, feedbackRef, send, moveSlider, commitSlider, pickPreset } = useGuidedBoard(
    {
      reducer: curveReducer,
      announcementFor: (next: CurveState, action: CurveAction) => announcementFor(isSliderAction(action) ? (sliderRun.startOf(action.type) ?? next) : next, action, next),
      sliderAction,
      sliderHolds,
      announceDelay,
      onSend: sliderRun.interrupt,
    },
    setupId,
    initialCurveState,
  );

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

  const tray = (
    <>
      {waits && draws("waited") && stopSlider("waited", waits.length)}
      {gate && draws("guess") && (
        <TrayChoice legend={gate.question} options={gate.options.map(({ id, label }) => ({ value: id, label }))} value={state.guess} onChange={(id) => send({ type: "guess", id })} />
      )}
      {draws("check") && <GuessCheck label={controlLabels.check} reason={PICK_A_GUESS} picked={state.guess !== null} onCheck={() => send({ type: "check" })} />}
      {positions && stopSlider("from", positions.from)}
      {positions && draws("to") && stopSlider("to", positions.to)}
      {draws("spread") && <SpreadSwitch on={state.spreadShown} label={controlLabels.spread} onToggle={(on) => send({ type: "spread", on })} />}
      {draws("presets") && (
        <PresetButtons
          label={controlLabels.presets}
          caption={controlLabels.presets}
          presets={presets}
          activeId={state.preset}
          onPick={(id) => pickPreset({ type: "preset", id }, alreadyShowingLine(state, id))}
        />
      )}
      {table && draws("table") && (
        <TableFold open={state.tableOpen} onToggle={(open) => send({ type: "table", open })}>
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
            touching
            columns={chart.columns}
            ticks={chart.ticks}
            gridlines={chart.gridlines}
            marks={chart.marks}
            columnsClass={chart.columnsClass}
            overlay={
              <>
                {chart.overlay && <CurveOverlay overlay={chart.overlay} />}
                <CurveMarks dots={chart.dots} />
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
