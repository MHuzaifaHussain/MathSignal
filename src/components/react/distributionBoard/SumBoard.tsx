import { useId } from "react";
import Board from "../Board";
import ChalkNote from "../ChalkNote";
import TrayChoice from "../TrayChoice";
import CheckButtons from "../guided/CheckButtons.tsx";
import PresetButtons from "../guided/PresetButtons.tsx";
import { RefusalNote } from "../guided/refusal.tsx";
import SpokenText from "../guided/SpokenText.tsx";
import TableFold from "../guided/TableFold.tsx";
import useGuidedBoard from "../guided/useGuidedBoard.ts";
import ColumnChart from "./ColumnChart.tsx";
import PairGrid from "./PairGrid.tsx";
import ReadPair from "./ReadPair.tsx";
import ValueTable from "./ValueTable.tsx";
import { sumChart } from "./sumChart.ts";
import { SUM_LABELS, alreadyShowingLine, boardLabel, chalkNote, readOutput, readoutLines, refusalText, statusLine, sumAnnouncement, tableOf, verdictLine } from "./sumDescribe.ts";
import { assertSumSetupId, getSumSetup } from "./sumSetups.ts";
import { announceDelay, chartCovered, controlsFor, initialSumState, readBlocked, sumReducer, type SumControlId, type SumState } from "./sumState.ts";

/** The shared wiring asks for the board's sliders; this board has none, so nothing can call this. */
const noSlider = (_state: SumState, key: never): never => {
  throw new Error(`SumBoard has no slider "${String(key)}"`);
};

/**
 * DistributionBoard's sums mode (decision 0027): the 36 pairs of two dice as a grid, and the chart of their totals behind
 * a one-shot guess. Wiring only: the rules are in sumState.ts and every sentence in sumDescribe.ts.
 */
export default function SumBoard({ setup: setupId }: { setup: string }) {
  assertSumSetupId(setupId);
  const { gate, presets } = getSumSetup(setupId);
  const { state, announcement, feedbackRef, send, pickPreset } = useGuidedBoard(
    { reducer: sumReducer, announcementFor: sumAnnouncement, sliderAction: noSlider, sliderHolds: noSlider, announceDelay },
    setupId,
    initialSumState,
  );
  const ids = { check: useId(), locked: useId(), fewer: useId(), more: useId() };

  const controls = controlsFor(state);
  const draws = (control: SumControlId) => controls.includes(control);
  const chart = sumChart(state);
  const covered = chartCovered(state);
  const verdict = verdictLine(state);
  const note = chalkNote(state);
  const lockedText = refusalText("locked");
  const blockedText = (direction: 1 | -1) => {
    const blocked = readBlocked(state, direction);
    return blocked ? refusalText(blocked) : null;
  };

  const tray = (
    <>
      {draws("guess") && (
        <TrayChoice
          legend={gate.question}
          options={gate.options.map((option) => ({ value: option.id, label: option.label }))}
          value={state.guess}
          onChange={(guess) => send({ type: "guess", guess })}
        />
      )}
      {draws("check") && (
        <>
          <CheckButtons
            progress={state}
            checkLabel={SUM_LABELS.check}
            showAnswerLabel={SUM_LABELS.showAnswer}
            checkRefusalId={state.guess === null ? ids.check : null}
            onCheck={() => send({ type: "check" })}
            onShowAnswer={() => send({ type: "check" })}
          />
          {state.guess === null && <RefusalNote id={ids.check}>{refusalText("no-guess")}</RefusalNote>}
        </>
      )}
      {draws("read") && (
        <>
          <ReadPair
            label={SUM_LABELS.read}
            output={readOutput(state)}
            names={{ fewer: SUM_LABELS.lower, more: SUM_LABELS.higher }}
            refused={{ fewer: blockedText(-1), more: blockedText(1) }}
            sharedNotes={covered ? { [lockedText]: ids.locked } : {}}
            ids={ids}
            onStep={(direction) => send({ type: "read", direction })}
          />
          {/* Both buttons wait for the same reason, so it is written once. */}
          {covered && <RefusalNote id={ids.locked}>{lockedText}</RefusalNote>}
        </>
      )}
      {draws("spread") && (
        <button type="button" role="switch" aria-checked={state.spreadShown} className="ms-board-button ms-board-switch" onClick={() => send({ type: "spread", on: !state.spreadShown })}>
          {SUM_LABELS.spread}
        </button>
      )}
      {draws("presets") && (
        <PresetButtons
          label={SUM_LABELS.presets}
          caption={SUM_LABELS.presets}
          presets={presets}
          activeId={state.pairing}
          onPick={(id) => pickPreset({ type: "preset", id }, alreadyShowingLine(state, id))}
        />
      )}
      {draws("table") && (
        <TableFold open={state.tableOpen} onToggle={(open) => send({ type: "table", open })}>
          <ValueTable {...tableOf(state)} />
        </TableFold>
      )}
    </>
  );

  return (
    <Board label={boardLabel(state)} tray={tray} onReset={() => send({ type: "reset" })} announcement={announcement}>
      <div className="ms-dist">
        <p className="ms-dist-status">
          <SpokenText line={statusLine(state)} />
        </p>
        {verdict && (
          <p ref={feedbackRef} className="ms-dist-feedback ms-dist-verdict" tabIndex={-1}>
            <SpokenText line={verdict} />
          </p>
        )}
        <div className="ms-pairs-body">
          <PairGrid caption={SUM_LABELS.gridCaption} rows={chart.grid} />
          <div className="ms-pairs-chart">
            {covered ? (
              <div className="ms-dist-covered">
                <p>{SUM_LABELS.covered}</p>
              </div>
            ) : (
              <>
                {note && <ChalkNote long={note} short={note} />}
                <ColumnChart columns={chart.columns} ticks={chart.ticks} gridlines={chart.gridlines} marks={chart.marks} unit={SUM_LABELS.axis} />
              </>
            )}
          </div>
        </div>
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
