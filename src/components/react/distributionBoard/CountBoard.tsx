import { useId } from "react";
import Board from "../Board";
import TraySlider from "../TraySlider";
import { KEYBOARD_COMMIT_DELAY_MS } from "../boardTiming";
import PresetButtons from "../guided/PresetButtons.tsx";
import SpokenText from "../guided/SpokenText.tsx";
import TableFold from "../guided/TableFold.tsx";
import useGuidedBoard from "../guided/useGuidedBoard.ts";
import ColumnChart from "./ColumnChart.tsx";
import ReadPair from "./ReadPair.tsx";
import ValueTable from "./ValueTable.tsx";
import { countChart } from "./countChart.ts";
import {
  COUNT_LABELS,
  alreadyShowingLine,
  axisCaption,
  boardLabel,
  countAnnouncement,
  readButtonName,
  readOutput,
  readoutLines,
  refusalText,
  statusLine,
  tableOf,
} from "./countDescribe.ts";
import { assertCountSetupId, getCountSetup } from "./countSetups.ts";
import { activePreset, controlsFor, countReducer, initialCountState, readBlocked, type CountAction, type CountControlId, type CountState } from "./countState.ts";

type CountSliderKey = "dial";

const sliderAction = (_state: CountState, _key: CountSliderKey, index: number): CountAction => ({ type: "dial", index });
const sliderHolds = (state: CountState, _key: CountSliderKey, index: number) => state.dial === index;
/** A run of − or + presses is said once, after its last press; a refusal is said at once. */
const announceDelay = (state: CountState, action: CountAction) => (action.type === "read" && !state.refusal ? KEYBOARD_COMMIT_DELAY_MS : 0);

/**
 * DistributionBoard's count mode (decision 0027): a count with no upper end, drawn as columns whose last one gathers
 * "K or more". Wiring only: the rules are in countState.ts and every sentence in countDescribe.ts.
 */
export default function CountBoard({ setup: setupId }: { setup: string }) {
  assertCountSetupId(setupId);
  const { dial } = getCountSetup(setupId);
  const { state, announcement, send, moveSlider, commitSlider, pickPreset } = useGuidedBoard(
    { reducer: countReducer, announcementFor: countAnnouncement, sliderAction, sliderHolds, announceDelay },
    setupId,
    initialCountState,
  );
  const ids = { fewer: useId(), more: useId() };

  const controls = controlsFor(state);
  const draws = (control: CountControlId) => controls.includes(control);
  const chart = countChart(state);
  const table = tableOf(state);
  const blockedText = (direction: 1 | -1) => {
    const blocked = readBlocked(state, direction);
    return blocked ? refusalText(state, blocked) : null;
  };

  const tray = (
    <>
      {draws("dial") && (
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
      {draws("read") && (
        <ReadPair
          label={COUNT_LABELS.read}
          output={readOutput(state)}
          names={{ fewer: readButtonName(state, -1), more: readButtonName(state, 1) }}
          refused={{ fewer: blockedText(-1), more: blockedText(1) }}
          ids={ids}
          onStep={(direction) => send({ type: "read", direction })}
        />
      )}
      {draws("spread") && (
        <button type="button" role="switch" aria-checked={state.spreadShown} className="ms-board-button ms-board-switch" onClick={() => send({ type: "spread", on: !state.spreadShown })}>
          {COUNT_LABELS.spread}
        </button>
      )}
      {draws("presets") && (
        <PresetButtons
          label={COUNT_LABELS.presets}
          caption={COUNT_LABELS.presets}
          presets={getCountSetup(setupId).presets}
          activeId={activePreset(state)?.id ?? null}
          onPick={(id) => pickPreset({ type: "preset", id }, alreadyShowingLine(state, id))}
        />
      )}
      {draws("table") && (
        <TableFold open={state.tableOpen} onToggle={(open) => send({ type: "table", open })}>
          <ValueTable caption={table.caption} headers={table.headers} rows={table.rows} />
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
        <ColumnChart columns={chart.columns} ticks={chart.ticks} gridlines={chart.gridlines} marks={chart.marks} columnsClass={chart.columnsClass} unit={axisCaption(state)} />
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
