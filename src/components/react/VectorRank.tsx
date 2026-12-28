import { useCallback, useId, useRef, useState } from "react";
import Board, { type InteractionSource } from "./Board";
import ChalkNote from "./ChalkNote";
import TrayChoice from "./TrayChoice";
import { KEYBOARD_COMMIT_DELAY_MS } from "./boardTiming";
import ValueTable from "./distributionBoard/ValueTable.tsx";
import CheckButtons from "./guided/CheckButtons.tsx";
import PresetButtons from "./guided/PresetButtons.tsx";
import { RefusalNote, refusedBy } from "./guided/refusal.tsx";
import SpokenText from "./guided/SpokenText.tsx";
import type { SpokenLine } from "./guided/spokenLine.ts";
import TableFold from "./guided/TableFold.tsx";
import useGuidedBoard from "./guided/useGuidedBoard.ts";
import { CONTROL_LABELS } from "./vectorBoard/describe.ts";
import type { Vec2 } from "./vectorBoard/model.ts";
import { createStepRun, placeThenRefusal } from "./vectorBoard/stepRun.ts";
import useSquarePlane from "./vectorBoard/useSquarePlane.ts";
import Plane from "./vectorRank/RankPlane.tsx";
import RankSteppers from "./vectorRank/RankSteppers.tsx";
import {
  CHECK_LABEL,
  MOVE_LEGEND,
  announcementFor,
  boardLabel,
  chalkNote,
  checkRefusal,
  feedbackLine,
  handlesFor,
  moverOptions,
  presetsFor,
  readoutLines,
  refusalText,
  rowOptions,
  statusLine,
  tableFor,
  viewSwitchLabel,
} from "./vectorRank/rankDescribe.ts";
import { assertRankSetupId, getRankSetup, type RankSetupId } from "./vectorRank/rankSetups.ts";
import { canMove, initialRankState, rankReducer, type RankAction, type RankState } from "./vectorRank/rankState.ts";

/** A choice between arrows, each option's value its arrow's index. */
const arrowOptions = (names: readonly SpokenLine[], firstIndex: number) => names.map((label, at) => ({ value: String(firstIndex + at), label }));

/** The first Check reveals, whatever was picked, so CheckButtons never draws its second button. */
const neverShown = () => {
  throw new Error("VectorRank: a one-shot guess has no answer button");
};
const noSlider = () => {
  throw new Error("VectorRank has no slider");
};

/** The arrow whose handle has keyboard focus, or null. Mafs renders the handles in handlesFor's order. */
function focusedArrow(plane: HTMLElement | null, state: RankState): number | null {
  const points = Array.from(plane?.querySelectorAll(".mafs-movable-point") ?? []);
  const at = points.findIndex((point) => point === document.activeElement);
  return handlesFor(state)[at]?.index ?? null;
}

interface VectorRankProps {
  /** Which configuration to show; see src/components/react/vectorRank/rankSetups.ts. */
  setup: RankSetupId;
}

/**
 * A query arrow and the arrows stored beside it, ranked by dot product, cosine similarity or distance. The reader picks a
 * winner in each row before Check; after it every arrow moves, by its handle or with the step buttons, and the ranking
 * follows. Wiring only: the rules are in rankState.ts, every sentence in rankDescribe.ts and the drawing in rankMarks.ts.
 * Design and reasoning: decision 0030.
 */
export default function VectorRank({ setup: setupId }: VectorRankProps) {
  assertRankSetupId(setupId);
  const setup = getRankSetup(setupId);
  /** The arrow moved on the plane since the last interaction ended; a press elsewhere leaves it null. */
  const movedArrow = useRef<number | null>(null);
  const [stepRun] = useState(createStepRun);
  const { state, stateRef, dispatchSilently, announcement, announce, feedbackRef, send, pickPreset, pressCheck } = useGuidedBoard<RankState, RankAction, never, RankSetupId>(
    {
      reducer: rankReducer,
      announcementFor: (current, action) => {
        const said = announcementFor(current, action);
        if (action.type !== "step") stepRun.ended();
        else if (stepRun.pressed(current.refusal !== null, performance.now())) {
          // The edge came before the last steps were said: first where the arrow is, then why it can't go on.
          const place = announcementFor({ ...current, refusal: null }, action);
          return place && said ? placeThenRefusal(place, said) : said;
        }
        return said;
      },
      sliderAction: noSlider,
      sliderHolds: noSlider,
      checkRefusal,
      onSend: () => {
        movedArrow.current = null;
      },
      // A run of step presses is said once, after its pause; a refused step, and everything else, at once.
      announceDelay: (current, action) => (action.type === "step" && !current.refusal ? KEYBOARD_COMMIT_DELAY_MS : 0),
    },
    setupId,
    initialRankState,
  );
  const planeRef = useRef<HTMLDivElement>(null);
  const planeSize = useSquarePlane(planeRef);
  const checkReasonId = useId();
  const switchReasonId = useId();

  /** Drags and arrow keys on a handle update silently; the board speaks once the interaction ends. */
  const moveArrow = useCallback(
    (index: number, to: Vec2) => {
      const action: RankAction = { type: "move", index, to };
      const next = rankReducer(stateRef.current, action);
      if (next === stateRef.current) return;
      // The ref moves with the drag, so its end reads the arrow just set.
      stateRef.current = next;
      movedArrow.current = index;
      dispatchSilently(action);
    },
    [dispatchSilently, stateRef],
  );
  // An arrow key at the edge moves nothing, and the focused handle still says where it is. A pointer speaks only for the
  // arrow it moved, so a plain click on a handle stays quiet.
  const handleInteractionEnd = useCallback(
    (source: InteractionSource) => {
      const current = stateRef.current;
      const index = source === "keyboard" ? focusedArrow(planeRef.current, current) : movedArrow.current;
      movedArrow.current = null;
      if (index === null) return;
      const said = announcementFor(current, { type: "move", index, to: current.arrows[index] });
      if (said) announce(said);
    },
    [announce, stateRef],
  );

  const verdict = feedbackLine(state);
  const note = chalkNote(state);
  const checkReason = checkRefusal(state);
  const presets = presetsFor(state);
  const switchLabel = viewSwitchLabel(state);
  const otherViewOn = state.view !== "arrows";
  /** What the status line says in the other view. It keeps room for both, so the switch doesn't move when pressed. */
  const statusRoom = switchLabel && setup.view ? statusLine({ ...state, view: otherViewOn ? "arrows" : setup.view }).visible : undefined;
  const switchRefusal = state.refusal === "off-board" || state.refusal === "no-direction" ? state.refusal : null;

  const tray = (
    <>
      {/* The guesses come before Check, so a keyboard reader picks and then tabs on to it. They leave once it answers. */}
      {!state.checked &&
        setup.rows.map((row, at) => (
          <TrayChoice
            key={row.id}
            legend={row.legend}
            options={arrowOptions(rowOptions(setup), 1)}
            value={state.picks[at] === null ? null : String(state.picks[at])}
            onChange={(value) => send({ type: "pick", row: at, index: Number(value) })}
          />
        ))}
      <CheckButtons
        progress={state}
        checkLabel={CHECK_LABEL}
        showAnswerLabel=""
        checkRefusalId={checkReason ? checkReasonId : null}
        onCheck={() => pressCheck({ type: "check" })}
        onShowAnswer={neverShown}
      />
      {checkReason && <RefusalNote id={checkReasonId}>{checkReason}</RefusalNote>}
      <TableFold open={state.tableOpen} onToggle={(open) => send({ type: "table", open })}>
        <ValueTable {...tableFor(state)} />
      </TableFold>
    </>
  );

  return (
    <Board
      label={boardLabel(state).spoken}
      tray={tray}
      onReset={() => send({ type: "reset" })}
      announcement={announcement}
      onInteractionEnd={handleInteractionEnd}
      handleLabels={handlesFor(state).map(({ label }) => label)}
    >
      <div className="ms-vec ms-vec-rank">
        <p className="ms-vec-status" data-room={statusRoom}>
          <span>
            <SpokenText line={statusLine(state)} />
          </span>
        </p>
        <div className="ms-vec-body">
          <div ref={planeRef} className="ms-vec-plane">
            <Plane state={state} size={planeSize} onMove={moveArrow} />
            {/* Once Check has answered the note keeps its room: under a narrow plane, leaving would shift the buttons. */}
            {(note || state.checked) && <ChalkNote long={setup.chalk.long} short={setup.chalk.short} isAway={!note} />}
          </div>
          <div className="ms-vec-side">
            {verdict && (
              <p ref={feedbackRef} className="ms-vec-feedback" tabIndex={-1}>
                <SpokenText line={verdict} />
              </p>
            )}
            <div className="ms-vec-readouts">
              {readoutLines(state).map((line) => (
                <p key={line.visible} className="ms-board-readout">
                  <SpokenText line={line} />
                </p>
              ))}
            </div>
            {/* Last in the page, so Tab goes from the verdict, which Check focuses, to the controls Check opened. The styles
                draw them first, right under the plane, where neither the verdict nor the readouts can shift a button. The
                switch stands above the step buttons, which leave while its view is on. */}
            {switchLabel && setup.view && (
              <button
                type="button"
                role="switch"
                aria-checked={otherViewOn}
                className="ms-board-button ms-board-switch"
                {...refusedBy(switchRefusal ? switchReasonId : null)}
                onClick={() => send({ type: "view", view: otherViewOn || !setup.view ? "arrows" : setup.view })}
              >
                {switchLabel}
              </button>
            )}
            {switchRefusal && (
              <RefusalNote id={switchReasonId}>
                <SpokenText line={refusalText(state, switchRefusal)} />
              </RefusalNote>
            )}
            {canMove(state) && (
              <>
                <TrayChoice legend={MOVE_LEGEND} options={arrowOptions(moverOptions(setup), 0)} value={String(state.mover)} onChange={(value) => send({ type: "mover", index: Number(value) })} />
                <RankSteppers state={state} onStep={(axis, direction) => send({ type: "step", axis, direction })} />
              </>
            )}
            {presets.length > 0 && (
              <PresetButtons
                label={CONTROL_LABELS.presets}
                caption={CONTROL_LABELS.presetsCaption}
                presets={presets}
                activeId={state.activePreset}
                onPick={(id) => {
                  const action: RankAction = { type: "preset", id };
                  pickPreset(action, announcementFor(state, action) ?? "");
                }}
              />
            )}
          </div>
        </div>
      </div>
    </Board>
  );
}
