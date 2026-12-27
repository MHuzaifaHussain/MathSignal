import { useCallback, useMemo, useState, type ComponentType } from "react";
import Board from "../Board";
import TraySlider from "../TraySlider";
import ValueTable from "../distributionBoard/ValueTable.tsx";
import GuessCheck from "../guided/GuessCheck.tsx";
import LiveLines, { type LiveLine } from "../guided/LiveLines.tsx";
import SpokenText from "../guided/SpokenText.tsx";
import TableFold from "../guided/TableFold.tsx";
import useGuidedBoard from "../guided/useGuidedBoard.ts";
import PlaneFrame from "./PlaneFrame.tsx";
import { createHandleMoves } from "./handleMoves.ts";
import {
  SHOW_LINE_LABEL,
  announcementFor,
  boardLabel,
  chalkNote,
  dragAnnouncement,
  liveLines,
  refusalText,
  sliderLabel,
  sliderReadout,
  sliderValueText,
  statusLine,
  tableFor,
  verdictLine,
} from "./lineDescribe.ts";
import { lineScene } from "./lineScene.ts";
import { LINE_SETUPS, LINE_SIDES, type LineSide } from "./lineSetups.ts";
import { constrainLine, handleSide, initialLineState, lineReducer, type LineAction, type LineState } from "./lineState.ts";
import type { PlanePoint, ScatterPlaneProps } from "./scene.ts";
import type { LineSetupId } from "./setupIds.ts";

/** The refusal leaves with the line's first move. Its room stays until the reveal, so nothing below it jumps. */
const REFUSAL_ROOM: readonly LiveLine[] = [{ id: "refusal", line: null, longest: [refusalText] }];

const sliderAction = (_state: LineState, side: LineSide, value: number): LineAction => ({ type: "line", side, value });
const sliderHolds = (state: LineState, side: LineSide, value: number): boolean => state[side] === value;
const checkRefusal = ({ moved }: LineState): string | null => (moved ? null : refusalText);

/** What stays on one line: an equation's end, "height − 2 cm", a range, "1 to 9 cm", and a number with its unit, "324 cm²". */
const SIGNED_TERM = /(\S+ [+−] \S+ cm|\S+ to \S+ cm|\S+ cm²?)/;

/** The verdict's text with those parts kept whole: broken after the minus, the equation's end reads as "2 cm". */
function VerdictText({ text }: { text: string }) {
  return text.split(SIGNED_TERM).map((piece, index) =>
    index % 2 === 1 ? (
      <span key={index} className="ms-reg-term">
        {piece}
      </span>
    ) : (
      piece
    ),
  );
}

const withUnit = (text: string): string => text.replaceAll(" cm", "\u00a0cm");
/** A live line, and the texts whose room it keeps, with each number and its unit on one line. */
const keepUnits = ({ id, line, longest }: LiveLine): LiveLine => ({
  id,
  line: line && { visible: withUnit(line.visible), spoken: withUnit(line.spoken) },
  longest: longest.map(withUnit),
});

interface LineBoardProps {
  setup: LineSetupId;
  /** The island's Mafs plane, handed in because only LinearRegression.tsx may hold one. */
  Plane: ComponentType<ScatterPlaneProps>;
}

/**
 * The line family: the reader moves a line through two handles, with a slider for each, and watches its total squared
 * miss. The least-squares line stays off the page until the reader has moved the line and asked for it. The verdict comes
 * first, and nothing comes between the plane, the live lines and the sliders.
 */
export default function LineBoard({ setup: setupId, Plane }: LineBoardProps) {
  const setup = LINE_SETUPS[setupId];
  const { slider } = setup;
  const [handleMoves] = useState(createHandleMoves);
  const { state, stateRef, dispatchSilently, announcement, announce, sliderGuard, feedbackRef, send, moveSlider, commitSlider, pressCheck } = useGuidedBoard(
    {
      reducer: lineReducer,
      announcementFor,
      sliderAction,
      sliderHolds,
      checkRefusal,
      onSend: handleMoves.drop,
      // With a delay set, the reveal empties the live region, so "Move your line first." doesn't outlive it.
      announceDelay: () => 0,
    },
    setupId,
    initialLineState,
  );

  const constrain = useCallback((id: string, point: PlanePoint) => constrainLine(setup, id, point), [setup]);
  const moveHandle = useCallback(
    (id: string, [, value]: PlanePoint) => {
      const action: LineAction = { type: "line", side: handleSide(id), value };
      const next = lineReducer(stateRef.current, action);
      if (next === stateRef.current) return;
      // The ref moves with the drag, as with a slider, so the end of the drag reads the line just set.
      stateRef.current = next;
      sliderGuard.interrupt();
      handleMoves.moved();
      dispatchSilently(action);
    },
    [dispatchSilently, handleMoves, sliderGuard, stateRef],
  );
  const handleInteractionEnd = useCallback(() => {
    if (handleMoves.take()) announce(dragAnnouncement(stateRef.current));
  }, [announce, handleMoves, stateRef]);

  const scene = useMemo(() => lineScene(state), [state]);
  const verdict = verdictLine(state);

  // .ms-reg-tray changes no layout: it lets this board alone keep the table's first column in view.
  const tray = (
    <div className="ms-reg-tray">
      {LINE_SIDES.map((side) => (
        <TraySlider
          key={side}
          label={sliderLabel(side, setupId)}
          value={state[side]}
          min={slider.min}
          max={slider.max}
          step={slider.step}
          largeStep={slider.largeStep}
          onValueChange={(value) => moveSlider(side, value)}
          onValueCommitted={(value) => commitSlider(side, value)}
          format={sliderReadout}
          describe={sliderValueText}
        />
      ))}
      {!state.checked && <GuessCheck label={SHOW_LINE_LABEL} reason={refusalText} picked={state.moved} onCheck={() => pressCheck({ type: "check" })} />}
      {!state.checked && state.moved && <LiveLines type="note" lines={REFUSAL_ROOM} />}
      <TableFold open={state.tableOpen} onToggle={(open) => send({ type: "table", open })}>
        <ValueTable {...tableFor(state)} />
      </TableFold>
    </div>
  );

  return (
    <Board label={boardLabel(state)} tray={tray} onReset={() => send({ type: "reset" })} announcement={announcement} onInteractionEnd={handleInteractionEnd}>
      <div className="ms-reg">
        {verdict && (
          <p ref={feedbackRef} className="ms-reg-verdict" tabIndex={-1}>
            <SpokenText line={verdict} shown={<VerdictText text={verdict.visible} />} />
          </p>
        )}
        <p className="ms-reg-status">
          <SpokenText line={statusLine(state)} />
        </p>
        <PlaneFrame Plane={Plane} note={chalkNote} scene={scene} constrain={constrain} onMove={moveHandle} />
        <div className="ms-reg-live">
          <LiveLines lines={liveLines(state).map(keepUnits)} />
        </div>
      </div>
    </Board>
  );
}
