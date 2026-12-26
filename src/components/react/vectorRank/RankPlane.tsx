import { useMemo } from "react";
import { Circle, type vec } from "mafs";
import { layoutPlaneSize } from "../boardScale.ts";
import { DOTTED, Segment } from "../planeLines";
import { plotColors } from "../plotColors";
import useBoardScale from "../useBoardScale.ts";
import { Arrow, PlaneFrame } from "../vectorBoard/VectorPlane.tsx";
import { VIEW_LIMIT, snapInto, symmetricBox, type Vec2 } from "../vectorBoard/model.ts";
import type { Axis } from "../vectorBoard/state.ts";
import { handlesFor } from "./rankDescribe.ts";
import { axisNumberText, numbersUnder, rankLabels, unitNumbers } from "./rankLayout.ts";
import { rankMarks, type MarkTone, type RankMark } from "./rankMarks.ts";
import type { RankState } from "./rankState.ts";

const ORIGIN: Vec2 = [0, 0];
const BOARD = symmetricBox(VIEW_LIMIT);
const COLORS: Readonly<Record<MarkTone, string>> = { ink: plotColors.ink, ochre: plotColors.attention, board: "var(--ms-board)" };

/** Round to the grid, then stay on the board: one arrow-key press is one grid square. */
function snapToBoard(point: vec.Vector2): vec.Vector2 {
  const [x, y] = snapInto(point, BOARD);
  return [x, y];
}

function Mark({ mark }: { mark: RankMark }) {
  const boardScale = useBoardScale();
  if (mark.kind === "segment") return <Segment from={mark.from} to={mark.to} color={COLORS[mark.tone]} weight={mark.weight * boardScale} />;
  if (mark.kind === "circle") return <Circle center={[0, 0]} radius={mark.radius} color={COLORS[mark.tone]} fillOpacity={0} weight={mark.weight * boardScale} svgEllipseProps={{ style: DOTTED }} />;
  const { tip, tone, weight, dashed, under } = mark;
  return (
    <>
      {under && <Segment from={ORIGIN} to={tip} color={COLORS[under.tone]} weight={under.weight * boardScale} />}
      {/* Arrow scales its own weight. */}
      <Arrow tip={tip} color={COLORS[tone]} weight={weight} dashed={dashed} />
    </>
  );
}

interface RankPlaneProps {
  state: RankState;
  /** Height of the square plane in pixels (Mafs fills the width). */
  size: number;
  /** An arrow's tip was dragged, or moved with an arrow key: 0 is the query. */
  onMove: (index: number, to: Vec2) => void;
}

/**
 * The query, solid, and the stored arrows, dashed, on the vector boards' plane, each named at its tip, with one ochre
 * mark. What is drawn and in which order comes from rankMarks.ts, the names' places from rankLayout.ts.
 */
export default function RankPlane({ state, size, onMove }: RankPlaneProps) {
  const boardScale = useBoardScale();
  const baseSize = layoutPlaneSize(size, boardScale);
  // The names' places take a search, so it runs only for a new state or size.
  const labels = useMemo(() => rankLabels(state, baseSize), [state, baseSize]);
  const struck = numbersUnder(labels, baseSize);
  const overCircle = unitNumbers(state, labels, baseSize);
  const arrowCount = state.arrows.length;
  const moveHandlers = useMemo(() => Array.from({ length: arrowCount }, (_, index) => (to: vec.Vector2) => onMove(index, to)), [arrowCount, onMove]);
  const isLeftOut = (axis: Axis, n: number) => state.view === "unit" || struck.some((number) => number.axis === axis && number.n === n);
  const numberAt = (axis: Axis, n: number) => (isLeftOut(axis, n) ? "" : axisNumberText(state, n));
  const handles = handlesFor(state).map(({ index }) => ({ id: String(index), point: state.arrows[index], constrain: snapToBoard, onMove: moveHandlers[index] }));

  return (
    <PlaneFrame size={size} labels={[...overCircle, ...labels]} handles={handles} axisNumberText={numberAt}>
      {rankMarks(state).map((mark) => (
        <Mark key={mark.id} mark={mark} />
      ))}
    </PlaneFrame>
  );
}
