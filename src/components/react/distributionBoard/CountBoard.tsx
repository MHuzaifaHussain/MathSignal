import { useId, useRef } from "react";
import Board from "../Board";
import TrayChoice from "../TrayChoice";
import TraySlider from "../TraySlider";
import PresetButtons from "../guided/PresetButtons.tsx";
import { RefusalNote, refusedBy } from "../guided/refusal.tsx";
import SpokenText from "../guided/SpokenText.tsx";
import TableFold from "../guided/TableFold.tsx";
import useGuidedBoard from "../guided/useGuidedBoard.ts";
import ColumnChart from "./ColumnChart.tsx";
import OutlinePath from "./OutlinePath.tsx";
import ReadPair from "./ReadPair.tsx";
import ValueTable from "./ValueTable.tsx";
import { countChart } from "./countChart.ts";
import {
  COUNT_LABELS,
  LOCKED_TEXT,
  alreadyShowingLine,
  axisCaption,
  boardLabel,
  countAnnouncement,
  missedDescription,
  missedValueText,
  coveredText,
  readButtonName,
  readOutput,
  readoutLines,
  refusalText,
  statusLine,
  tableOf,
  tailButtonName,
  tailOutput,
  verdictLine,
} from "./countDescribe.ts";
import { assertCountSetupId, getCountSetup } from "./countSetups.ts";
import {
  activePreset,
  announceDelay,
  chartCovered,
  controlsFor,
  countReducer,
  initialCountState,
  readBlocked,
  tailBlocked,
  type CountAction,
  type CountControlId,
  type CountRefusal,
  type CountState,
} from "./countState.ts";
import { PICK_A_GUESS } from "./guessGate.ts";

type CountSliderKey = "dial" | "missed";

const sliderAction = (_state: CountState, key: CountSliderKey, value: number): CountAction => (key === "dial" ? { type: "dial", index: value } : { type: "missed", count: value });
const sliderHolds = (state: CountState, key: CountSliderKey, value: number) => (key === "dial" ? state.dial : state.missed) === value;

/**
 * DistributionBoard's count mode (decision 0027): a count with no upper end, drawn as columns whose last one gathers
 * "K or more". Wiring only: the rules are in countState.ts and every sentence in countDescribe.ts.
 */
export default function CountBoard({ setup: setupId }: { setup: string }) {
  assertCountSetupId(setupId);
  const { dial, gate, missed, presets } = getCountSetup(setupId);
  // The tries missed when a slider run began, so the missed notice is said only when a run leaves 0 (the G5 ruling).
  const missedAtRunStart = useRef<number | null>(null);
  const { state, stateRef, announcement, feedbackRef, send, moveSlider, commitSlider, pickPreset } = useGuidedBoard(
    {
      reducer: countReducer,
      announcementFor: (state: CountState, action: CountAction) => countAnnouncement(state, action, missedAtRunStart.current ?? undefined),
      sliderAction,
      sliderHolds,
      announceDelay,
    },
    setupId,
    initialCountState,
  );
  const ids = { fewer: useId(), more: useId(), shorter: useId(), longer: useId(), check: useId(), locked: useId() };

  const controls = controlsFor(state);
  const draws = (control: CountControlId) => controls.includes(control);
  const chart = countChart(state);
  const table = tableOf(state);
  const covered = chartCovered(state);
  const verdict = verdictLine(state);
  const refusedTexts = (blockedIn: (state: CountState, direction: 1 | -1) => CountRefusal | null) => {
    const textFor = (direction: 1 | -1) => {
      const blocked = blockedIn(state, direction);
      return blocked ? refusalText(state, blocked) : null;
    };
    return { fewer: textFor(-1), more: textFor(1) };
  };
  // Both pairs wait for the same guess, so the reason is drawn once, under them.
  const sharedNotes: Readonly<Record<string, string>> = covered ? { [LOCKED_TEXT]: ids.locked } : {};

  const tray = (
    <>
      {dial.kind === "slider" && draws("dial") && (
        <TraySlider
          label={dial.label.visible}
          spokenLabel={dial.label.spoken === dial.label.visible ? undefined : dial.label.spoken}
          value={state.dial}
          min={0}
          max={dial.values.length - 1}
          step={1}
          onValueChange={(index) => moveSlider("dial", index)}
          onValueCommitted={(index) => commitSlider("dial", index)}
          format={(index) => dial.format(dial.values[index])}
          describe={(index) => dial.describe(dial.values[index])}
        />
      )}
      {missed && draws("missed") && (
        <TraySlider
          label={missed.label}
          value={state.missed}
          min={0}
          max={missed.max}
          step={1}
          onValueChange={(value) => {
            missedAtRunStart.current ??= stateRef.current.missed;
            moveSlider("missed", value);
          }}
          onValueCommitted={(value) => {
            commitSlider("missed", value);
            missedAtRunStart.current = null;
          }}
          format={(value) => missedValueText(state, value)}
          describe={(value) => missedDescription(state, value)}
        />
      )}
      {gate && draws("guess") && (
        <TrayChoice legend={gate.question} options={gate.options.map(({ id, label }) => ({ value: id, label }))} value={state.guess} onChange={(id) => send({ type: "guess", id })} />
      )}
      {draws("check") && (
        <>
          {/* One-shot: any pick reveals, so there is no "Show the answer". */}
          <button type="button" className="ms-board-button ms-board-button-primary" {...refusedBy(state.guess ? null : ids.check)} onClick={() => send({ type: "check" })}>
            {COUNT_LABELS.check}
          </button>
          {!state.guess && <RefusalNote id={ids.check}>{PICK_A_GUESS}</RefusalNote>}
        </>
      )}
      {draws("read") && (
        <ReadPair
          label={COUNT_LABELS.read}
          output={readOutput(state)}
          names={{ fewer: readButtonName(state, -1), more: readButtonName(state, 1) }}
          refused={refusedTexts(readBlocked)}
          sharedNotes={sharedNotes}
          ids={{ fewer: ids.fewer, more: ids.more }}
          onStep={(direction) => send({ type: "read", direction })}
        />
      )}
      {draws("tail") && (
        <ReadPair
          label={COUNT_LABELS.tail}
          output={tailOutput(state)}
          names={{ fewer: tailButtonName(state, -1), more: tailButtonName(state, 1) }}
          refused={refusedTexts(tailBlocked)}
          sharedNotes={sharedNotes}
          ids={{ fewer: ids.shorter, more: ids.longer }}
          onStep={(direction) => send({ type: "tail", direction })}
        />
      )}
      {covered && <RefusalNote id={ids.locked}>{LOCKED_TEXT}</RefusalNote>}
      {draws("spread") && (
        <button type="button" role="switch" aria-checked={state.spreadShown} className="ms-board-button ms-board-switch" onClick={() => send({ type: "spread", on: !state.spreadShown })}>
          {COUNT_LABELS.spread}
        </button>
      )}
      {draws("presets") && (
        <PresetButtons
          label={COUNT_LABELS.presets}
          caption={COUNT_LABELS.presets}
          presets={presets}
          activeId={activePreset(state)?.id ?? null}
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
      <div className="ms-dist">
        <p className="ms-dist-status">
          <SpokenText line={statusLine(state)} />
        </p>
        {verdict && (
          <p ref={feedbackRef} className="ms-dist-feedback ms-dist-verdict" tabIndex={-1}>
            <SpokenText line={verdict} />
          </p>
        )}
        {covered ? (
          <div className="ms-dist-covered">
            <p>{coveredText(state)}</p>
          </div>
        ) : (
          <ColumnChart
            columns={chart.columns}
            ticks={chart.ticks}
            gridlines={chart.gridlines}
            marks={chart.marks}
            columnsClass={chart.columnsClass}
            overlay={chart.outline && <OutlinePath steps={chart.outline} />}
            unit={axisCaption(state)}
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
