import { useCallback, useEffect, useLayoutEffect, useReducer, useRef } from "react";
import { type vec } from "mafs";
import Board, { type InteractionSource } from "./Board";
import TraySlider from "./TraySlider";
import CheckButtons from "./guided/CheckButtons.tsx";
import PresetButtons from "./guided/PresetButtons.tsx";
import SpokenText from "./guided/SpokenText.tsx";
import StageChoice from "./guided/StageChoice.tsx";
import TableFold from "./guided/TableFold.tsx";
import useAnnouncer from "./guided/useAnnouncer.ts";
import useCommittedSlider from "./guided/useCommittedSlider.ts";
import { toNumber } from "./boardMath";
import { DrawnPlane } from "./functionCurve/CurvePlane.tsx";
import CurveTables from "./functionCurve/CurveTables.tsx";
import { chainDrawing } from "./functionCurve/chainMarks.ts";
import { CHAIN_GUESS, CHAIN_LINKS, linkPoint, type ChainLink, type ChainPresetId } from "./functionCurve/chainSetups.ts";
import {
  CHAIN_LABELS,
  alreadyShowingLine,
  announcementFor,
  boardLabel,
  chainTable,
  controlsFor,
  feedbackLine,
  guessDescription,
  guessFormat,
  hDescription,
  hFormat,
  hNote,
  pointDescription,
  pointFormat,
  pointLabel,
  presetsFor,
  readoutLines,
  statusLine,
  type ChainControlId,
} from "./functionCurve/chainDescribe.ts";
import {
  activeChainPresetOf,
  allowedChainH,
  chainHPosition,
  chainPresetOf,
  chainReducer,
  initialChainState,
  type ChainAction,
  type ChainSliderKey,
  type ChainState,
} from "./functionCurve/chainState.ts";
import { assertSetupFamily, pointValue } from "./functionCurve/setups.ts";
import useSquarePlane from "./vectorBoard/useSquarePlane.ts";

const LINK_OPTIONS: readonly { value: ChainLink; label: string }[] = CHAIN_LINKS.map((value) => ({ value, label: CHAIN_LABELS.links[value] }));
const anyLink = () => true;

/** The action a slider's value stands for, so a move and its commit go through the same reducer. */
function sliderAction(state: ChainState, key: ChainSliderKey, value: number): ChainAction {
  switch (key) {
    case "guess":
      return { type: "guess", index: value };
    case "h":
      return { type: "h", index: allowedChainH(state)[value] };
    case "point":
      return { type: "point", xIndex: value };
  }
}

/** True while the board still shows the value the slider committed. */
function sliderHolds(state: ChainState, key: ChainSliderKey, value: number): boolean {
  switch (key) {
    case "guess":
      return state.guessIndex === value;
    case "h":
      return chainHPosition(state) === value;
    case "point":
      return state.xIndex === value;
  }
}

interface FunctionCurveChainProps {
  /** Which configuration to show; only "chain-of-rulers" belongs to this island. */
  setup: string;
}

/**
 * The chain rule on rulers: one ruler of length h in x through an inner link u = g(x), an outer link y = f(u) and the
 * whole chain f(g(x)), one view at a time, with the three slopes always read out. Every number is exact. The board
 * holds the whole chain's slope at x = 1 until the reader commits with Check. Design and reasoning: decision 0026.
 */
export default function FunctionCurveChain({ setup }: FunctionCurveChainProps) {
  assertSetupFamily("FunctionCurveChain", "chain", setup);
  const [state, dispatch] = useReducer(chainReducer, undefined, initialChainState);
  const [announcement, announce] = useAnnouncer();
  const lastAction = useRef<ChainAction | null>(null);
  /** True while a drag of the point is under way and not yet announced. */
  const dragging = useRef(false);
  const sliderGuard = useCommittedSlider<ChainSliderKey>();
  const stateRef = useRef(state);
  // A layout effect, so a commit that ends a drag reads the state of the drag's last move.
  useLayoutEffect(() => {
    stateRef.current = state;
  });
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const planeSize = useSquarePlane(planeRef);

  const send = useCallback(
    (action: ChainAction) => {
      sliderGuard.interrupt();
      dragging.current = false;
      lastAction.current = action;
      dispatch(action);
    },
    [sliderGuard],
  );

  // The ref moves with each slider change, so a commit that follows at once compares against the value just set.
  const moveSlider = useCallback(
    (key: ChainSliderKey, value: number) => {
      lastAction.current = null;
      sliderGuard.moved(key);
      const action = sliderAction(stateRef.current, key, value);
      stateRef.current = chainReducer(stateRef.current, action);
      dispatch(action);
    },
    [sliderGuard],
  );

  const commitSlider = useCallback(
    (key: ChainSliderKey, value: number) => {
      const current = stateRef.current;
      if (!sliderGuard.take(key, sliderHolds(current, key, value))) return;
      const said = announcementFor(current, sliderAction(current, key, value));
      if (said) announce(said);
    },
    [announce, sliderGuard],
  );

  const preset = chainPresetOf(state);
  const [low, high] = preset.xIndexRange;
  // A drag snaps to Point x's half steps, on the link's curve; it updates silently and the board speaks once it ends.
  const constrain = useCallback(
    (point: vec.Vector2): vec.Vector2 => {
      const xIndex = Math.min(Math.max(Math.round(point[0] * 2), low), high);
      const at = linkPoint(preset, stateRef.current.link, pointValue(xIndex));
      return [toNumber(at.x), toNumber(at.y)];
    },
    [preset, low, high],
  );
  const movePoint = useCallback(
    (point: vec.Vector2) => {
      sliderGuard.interrupt();
      lastAction.current = null;
      dragging.current = true;
      dispatch({ type: "point", xIndex: Math.round(point[0] * 2) });
    },
    [sliderGuard],
  );

  const handleInteractionEnd = useCallback(
    (source: InteractionSource) => {
      if (source !== "pointer" || !dragging.current) return;
      dragging.current = false;
      const current = stateRef.current;
      const said = announcementFor(current, { type: "point", xIndex: current.xIndex });
      if (said) announce(said);
    },
    [announce],
  );

  // Buttons, radios and switches speak at once.
  useEffect(() => {
    const action = lastAction.current;
    if (!action) return;
    const said = announcementFor(state, action);
    if (said) announce(said);
    // Check and "Show the answer" disappear once they've answered, so keyboard focus moves to the verdict.
    if ((action.type === "check" || action.type === "show-answer") && state.checked) feedbackRef.current?.focus();
  }, [state, announce]);

  const pickPreset = (id: ChainPresetId) => {
    // Picking the preset in view can change nothing, and then no effect runs: say so here, so the press is heard.
    const current = stateRef.current;
    const action: ChainAction = { type: "preset", id };
    if (chainReducer(current, action) === current) announce(alreadyShowingLine(id));
    send(action);
  };

  const controls = controlsFor(state);
  const draws = (control: ChainControlId) => controls.includes(control);
  const status = statusLine(state);
  const verdict = feedbackLine(state);
  const hIndices = allowedChainH(state);

  const tray = (
    <>
      {/* The answer comes before Check, so a keyboard reader sets it and then tabs on to Check. */}
      {draws("guess") && (
        <TraySlider
          label={CHAIN_LABELS.guess.visible}
          spokenLabel={CHAIN_LABELS.guess.spoken}
          value={state.guessIndex}
          min={0}
          max={CHAIN_GUESS.maxIndex}
          step={1}
          onValueChange={(value) => moveSlider("guess", value)}
          onValueCommitted={(value) => commitSlider("guess", value)}
          format={guessFormat}
          describe={guessDescription}
        />
      )}
      {draws("point") && (
        <TraySlider
          label={pointLabel(state)}
          value={state.xIndex}
          min={low}
          max={high}
          step={1}
          onValueChange={(value) => moveSlider("point", value)}
          onValueCommitted={(value) => commitSlider("point", value)}
          format={pointFormat}
          describe={pointDescription(state)}
        />
      )}
      {draws("h") && (
        <TraySlider
          label={CHAIN_LABELS.h}
          value={chainHPosition(state)}
          min={0}
          max={hIndices.length - 1}
          step={1}
          largeStep={1}
          onValueChange={(value) => moveSlider("h", value)}
          onValueCommitted={(value) => commitSlider("h", value)}
          format={hFormat(state)}
          describe={hDescription(state)}
        />
      )}
      {draws("h") && (
        <p className="ms-fncurve-note">
          <SpokenText line={hNote(state)} />
        </p>
      )}
      {draws("show-as") && <StageChoice legend={CHAIN_LABELS.showAs} options={LINK_OPTIONS} isAllowed={anyLink} value={state.link} onChange={(link) => send({ type: "link", link })} />}
      {draws("check") && (
        <CheckButtons
          progress={state}
          checkLabel={CHAIN_LABELS.check}
          showAnswerLabel={CHAIN_LABELS.showAnswer}
          onCheck={() => send({ type: "check" })}
          onShowAnswer={() => send({ type: "show-answer" })}
        />
      )}
      {draws("presets") && (
        <PresetButtons
          label={CHAIN_LABELS.presets}
          caption={CHAIN_LABELS.presetsCaption}
          presets={presetsFor(state)}
          activeId={activeChainPresetOf(state)}
          onPick={(id) => pickPreset(id as ChainPresetId)}
        />
      )}
      {draws("tangent") && (
        <button type="button" role="switch" aria-checked={state.tangentOn} className="ms-board-button ms-board-switch" onClick={() => send({ type: "tangent", on: !state.tangentOn })}>
          {CHAIN_LABELS.tangent}
        </button>
      )}
      {draws("table") && (
        <TableFold open={state.tableOpen} onToggle={(open) => send({ type: "table", open })}>
          <CurveTables table={chainTable(state)} />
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
        {/* The status line, readouts and Table view are the plane's equivalent; its handle is out of the tab order. */}
        <div ref={planeRef} className="ms-fncurve-plane" aria-hidden="true">
          <DrawnPlane drawing={chainDrawing(state)} size={planeSize} onMovePoint={movePoint} constrain={constrain} />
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
