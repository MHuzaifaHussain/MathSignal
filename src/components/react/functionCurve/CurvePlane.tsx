import { useCallback, useId, useMemo } from "react";
import { Coordinates, Line, Mafs, MovablePoint, Plot, Point, Polygon, Text, useTransformContext, vec } from "mafs";
import { toNumber } from "../boardMath";
import { layoutPlaneSize } from "../boardScale.ts";
import { Segment } from "../planeLines";
import { plotColors } from "../plotColors";
import useBoardScale from "../useBoardScale.ts";
import { isFloatCurve, pieceCurve } from "./functions.ts";
import { axisLabels, layoutLabels, legStruckNumbers, numberedValues, numberedValuesFor, planeLabels, type PlacedLabel } from "./labelLayout.ts";
import { LABEL_SIZE, asFloat, curveValue, viewNumbers } from "./model.ts";
import { planeMarks, rulerDrawing, type Mark, type MarkColor, type MarkFill } from "./marks.ts";
import { areaOutline, drawnDomain, floatCurveY, stripOutline, tickEnds, type AreaMark, type FloatCurveMark, type PlaneDrawing, type YScale } from "./planeModel.ts";
import { pointValue, rulerPresetOf } from "./setups.ts";
import { isWeek3Setup, type CurveState } from "./state.ts";

/** The only place mark colors become CSS: marks.ts decides which mark is ink, muted or ochre. */
export const MARK_COLORS: Readonly<Record<MarkColor, string>> = { ink: plotColors.ink, muted: plotColors.inkMuted, ochre: plotColors.attention, axis: plotColors.axis };
/** The only place a dot's fill becomes CSS: marks.ts decides which dots are open. */
export const MARK_FILLS: Readonly<Record<MarkFill, string>> = { board: "var(--ms-board)" };
/** Mafs' Point has no class; this one gives it its rem radius in components.css, so it grows with the board. */
export const POINT_CLASS = "ms-plot-point";
/** A target dot's ring takes its rem stroke from components.css. */
const TARGET_CLASS = `${POINT_CLASS} ms-fncurve-target`;
/** Gap between the area's hatch lines in forced colors, in base px. */
const HATCH_SPACING = 6;

interface CurvePlaneProps {
  state: CurveState;
  /** Side of the square plane in pixels. */
  size: number;
  /** A drag of the point, snapped to the half-step grid: the new 2x. */
  onMovePoint: (xIndex: number) => void;
}

interface MarkShapeProps {
  mark: Mark;
  /** The board scale: marks.ts gives weights in px at the base size. */
  scale: number;
  onMovePoint: (point: vec.Vector2) => void;
  constrain: (point: vec.Vector2) => vec.Vector2;
}

function MarkShape({ mark, scale, onMovePoint, constrain }: MarkShapeProps) {
  const color = MARK_COLORS[mark.color];
  switch (mark.kind) {
    case "curve":
      return <Plot.OfX y={pieceCurve(mark.coefficients)} domain={[mark.domain[0], mark.domain[1]]} color={color} weight={mark.weight * scale} />;
    case "ground":
    case "ruler":
    case "run-leg":
    case "rise-leg":
      return <Segment from={mark.from} to={mark.to} color={color} weight={mark.weight * scale} lineStyle={mark.lineStyle} />;
    case "tangent":
      return <Line.PointSlope point={[mark.point[0], mark.point[1]]} slope={mark.slope} color={color} weight={mark.weight * scale} />;
    case "corner-line":
      return <Line.PointSlope point={[0, 0]} slope={mark.slope} color={color} weight={mark.weight * scale} />;
    case "ruler-end":
    case "point":
      if (mark.kind === "point" && mark.movable) {
        return <MovablePoint point={[mark.at[0], mark.at[1]]} constrain={constrain} onMove={onMovePoint} color={color} />;
      }
      return <Point x={mark.at[0]} y={mark.at[1]} color={color} svgCircleProps={{ className: POINT_CLASS }} />;
    default:
      // The week-2 plane draws no strip marks, and its labels come from the label layout.
      return null;
  }
}

/** The plane's labels as Mafs Text, each where the label layout put it, at its base size times the board scale. */
function PlacedLabels({ labels, scale }: { labels: readonly PlacedLabel[]; scale: number }) {
  return labels.map((label, index) => (
    <Text key={`label-${index}`} x={label.textAt[0]} y={label.textAt[1]} attach={label.attach} attachDistance={0} size={LABEL_SIZE * scale} color={MARK_COLORS[label.color]}>
      {label.text}
    </Text>
  ));
}

/**
 * The Mafs plane: the curve piece by piece (so a corner stays sharp), the dotted rise and run legs, the dashed ruler,
 * the tangent or the corner line, and the point. Every color and line style comes from planeMarks (marks.ts); this
 * file only maps the list to Mafs. The point's handle is a pointer shortcut: Board hides it from the keyboard and
 * the accessibility tree, and the Point slider is the complete path.
 */
export default function CurvePlane({ state, size, onMovePoint }: CurvePlaneProps) {
  const scale = useBoardScale();
  // The label layout is measured in base px, so it runs at the base size and the text is drawn LABEL_SIZE × scale.
  const layoutSize = layoutPlaneSize(size, scale);
  const { view: curveView, curve: f } = rulerPresetOf(state.preset);
  const { x, y } = viewNumbers(curveView.view);
  const [low, high] = curveView.xIndexRange;
  // Snap a drag to the slider's grid, on the curve.
  const constrain = useCallback(
    (point: vec.Vector2): vec.Vector2 => {
      const xIndex = Math.min(Math.max(Math.round(point[0] * 2), low), high);
      const at = pointValue(xIndex);
      return [toNumber(at), asFloat(curveValue(f, at))];
    },
    [f, low, high],
  );
  const handleMove = useCallback((point: vec.Vector2) => onMovePoint(Math.round(point[0] * 2)), [onMovePoint]);
  // A float preset (exp-slope) draws through the week-3 plane, whose label layout clears the sampled curve.
  if (isFloatCurve(f)) return <DrawnPlane drawing={rulerDrawing(state)} size={size} onMovePoint={handleMove} constrain={constrain} />;
  const slide = state.stage === "slide";
  const marks = planeMarks(state);
  // A number gives way where a dot or the ochre line covers it (on a week-3 setup a dotted leg too), so it depends on
  // the state and the plane's size.
  const numbered = isWeek3Setup(state) ? legStruckNumbers(state, layoutSize, marks) : numberedValues(state, layoutSize, marks);
  const xAxis = slide ? { lines: 1, labels: false as const } : { lines: curveView.xLines, labels: axisLabels(numbered.x) };
  const yAxis = slide ? { lines: 1, labels: false as const } : { lines: curveView.yLines, labels: axisLabels(numbered.y) };
  const labels = planeLabels(state, layoutSize);

  return (
    <Mafs height={size} viewBox={{ x: [x[0], x[1]], y: [y[0], y[1]], padding: 0 }} preserveAspectRatio={false} pan={false} zoom={false}>
      <Coordinates.Cartesian xAxis={xAxis} yAxis={yAxis} subdivisions={false} />
      {marks.map((mark, index) => (
        // The point keeps one key, so a drag that swaps Slide for Ruler (and the marks before it) doesn't remount it.
        <MarkShape key={mark.kind === "point" ? "point" : `${mark.kind}-${index}`} mark={mark} scale={scale} onMovePoint={handleMove} constrain={constrain} />
      ))}
      <PlacedLabels labels={labels} scale={scale} />
    </Mafs>
  );
}

// ---- Week 3: any PlaneDrawing (decision 0026) ----

/** A float curve sampled by Mafs over its drawn domain, through the plane's log scale when it has one. */
function FloatCurveShape({ mark, yScale, view, color, scale }: { mark: FloatCurveMark; yScale: YScale; view: PlaneDrawing["plane"]["view"]; color: string; scale: number }) {
  const y = useMemo(() => floatCurveY(mark, yScale), [mark, yScale]);
  const domain = drawnDomain(mark, view);
  return <Plot.OfX y={y} domain={[domain[0], domain[1]]} color={color} weight={mark.weight * scale} />;
}

/** "M x y L x y ..." through these pixel points, closed. */
const closedPath = (points: readonly vec.Vector2[]): string => `M ${points.map(([px, py]) => `${px} ${py}`).join(" L ")} Z`;

/**
 * The shaded area as two paths in pixels: the ochre fill at its CSS fill opacity, and the hatch that replaces it in
 * forced colors (components.css shows one or the other).
 */
function AreaShape({ mark, color, hatchId }: { mark: AreaMark; color: string; hatchId: string }) {
  const { viewTransform, userTransform } = useTransformContext();
  const toPixels = vec.matrixMult(viewTransform, userTransform);
  const path = closedPath(areaOutline(mark).map((point) => vec.transform([point[0], point[1]], toPixels)));
  return (
    <>
      <path d={path} className="ms-fncurve-area" fill={color} />
      <path d={path} className="ms-fncurve-area-hatch" fill={`url(#${hatchId})`} />
    </>
  );
}

/** The hatch the area shows in forced colors: diagonal lines HATCH_SPACING base px apart, each down the middle of its tile so the tile edge clips none of its stroke (components.css). */
function HatchPattern({ id, scale }: { id: string; scale: number }) {
  const spacing = HATCH_SPACING * scale;
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width={spacing} height={spacing} patternTransform="rotate(45)">
      <line x1={spacing / 2} y1={0} x2={spacing / 2} y2={spacing} className="ms-fncurve-hatch-line" />
    </pattern>
  );
}

interface DrawnMarkProps extends MarkShapeProps {
  drawing: PlaneDrawing;
  /** The size the label layout ran at, which a tick's length is measured on. */
  layoutSize: number;
  hatchId: string;
}

/** One mark of a week-3 drawing: the new kinds here, the week-2 ones through MarkShape. */
function DrawnMark({ mark, drawing, layoutSize, hatchId, scale, onMovePoint, constrain }: DrawnMarkProps) {
  const color = MARK_COLORS[mark.color];
  switch (mark.kind) {
    case "float-curve":
      return <FloatCurveShape mark={mark} yScale={drawing.plane.yScale} view={drawing.plane.view} color={color} scale={scale} />;
    case "strip":
      return (
        <Polygon
          points={stripOutline(mark).map((point): vec.Vector2 => [point[0], point[1]])}
          color={color}
          weight={mark.weight * scale}
          fillOpacity={0}
          strokeStyle="dashed"
          svgPolygonProps={{ className: "ms-fncurve-strip-outline" }}
        />
      );
    case "area":
      return <AreaShape mark={mark} color={color} hatchId={hatchId} />;
    case "reading-line":
      return <Segment from={mark.from} to={mark.to} color={color} weight={mark.weight * scale} lineStyle={mark.lineStyle} />;
    case "curve":
      if (mark.lineStyle === "solid") return <MarkShape mark={mark} scale={scale} onMovePoint={onMovePoint} constrain={constrain} />;
      return <StraightPiece mark={mark} color={color} scale={scale} />;
    case "top-tick": {
      const [from, to] = tickEnds(mark, drawing.plane.view, layoutSize);
      return <Segment from={from} to={to} color={color} weight={mark.weight * scale} lineStyle={mark.lineStyle} />;
    }
    case "target-dot":
    case "open-dot":
    case "value-dot":
      return <MarkDot mark={mark} scale={scale} />;
    case "gridline-label":
      // Mafs draws the gridline; its label comes from the label layout.
      return null;
    default:
      return <MarkShape mark={mark} scale={scale} onMovePoint={onMovePoint} constrain={constrain} />;
  }
}

/**
 * A dotted or dashed curve piece, such as the layers board's units: Plot.OfX draws only solid lines, so a straight
 * piece is drawn as a Segment between its ends. Throws on a bent piece, which only Plot.OfX can draw.
 */
function StraightPiece({ mark, color, scale }: { mark: Extract<Mark, { kind: "curve" }>; color: string; scale: number }) {
  if (mark.coefficients.length > 2) throw new Error(`DrawnPlane: a ${mark.lineStyle} curve piece must be straight`);
  const y = pieceCurve(mark.coefficients);
  const [from, to] = mark.domain;
  return <Segment from={[from, y(from)]} to={[to, y(to)]} color={color} weight={mark.weight * scale} lineStyle={mark.lineStyle} />;
}

/** A dot that isn't the point: an open dot or a target ring on the board's color, or a filled value dot. */
export function MarkDot({ mark, scale }: { mark: Extract<Mark, { kind: "open-dot" | "value-dot" | "target-dot" }>; scale: number }) {
  const color = MARK_COLORS[mark.color];
  switch (mark.kind) {
    case "open-dot":
      return <Point x={mark.at[0]} y={mark.at[1]} color={color} svgCircleProps={{ className: POINT_CLASS, stroke: color, style: { fill: MARK_FILLS[mark.fill], strokeWidth: mark.weight * scale } }} />;
    case "target-dot":
      return <Point x={mark.at[0]} y={mark.at[1]} color={color} svgCircleProps={{ className: TARGET_CLASS, stroke: color, style: { fill: MARK_FILLS.board } }} />;
    case "value-dot":
      return <Point x={mark.at[0]} y={mark.at[1]} color={color} svgCircleProps={{ className: POINT_CLASS }} />;
  }
}

const neverMoved = (): void => {
  throw new Error("DrawnPlane: a point moved on a plane with no onMovePoint");
};
const unconstrained = (point: vec.Vector2): vec.Vector2 => point;

interface DrawnPlaneProps {
  drawing: PlaneDrawing;
  /** Side of the square plane in pixels. */
  size: number;
  /** A drag of the plane's movable point; required when the drawing has one. */
  onMovePoint?: (point: vec.Vector2) => void;
  /** Where a drag may put the point; free when left out. */
  constrain?: (point: vec.Vector2) => vec.Vector2;
}

/**
 * Any family's plane: every mark of the drawing in order, axis numbers less those a dot or the ochre line covers, and
 * the labels where layoutLabels puts them. On a log y scale Mafs numbers nothing on y; the gridline labels are labels.
 */
export function DrawnPlane({ drawing, size, onMovePoint, constrain }: DrawnPlaneProps) {
  const scale = useBoardScale();
  // As on CurvePlane: the layout runs at the base size, the text is drawn LABEL_SIZE × scale.
  const layoutSize = layoutPlaneSize(size, scale);
  // One pattern id per plane, so two area planes on a page never share one; useId's punctuation can't go in url(#).
  const hatchId = `ms-fncurve-hatch-${useId().replace(/[^\w-]/g, "")}`;
  const { plane, marks } = drawing;
  if (!onMovePoint && marks.some((mark) => mark.kind === "point" && mark.movable)) {
    throw new Error("DrawnPlane: the drawing has a movable point but no onMovePoint");
  }
  const { x, y } = viewNumbers(plane.view);
  const numbered = numberedValuesFor(drawing, layoutSize);
  const xAxis = { lines: plane.xLines, labels: axisLabels(numbered.x) };
  const yAxis = { lines: plane.yLines, labels: axisLabels(numbered.y) };
  const labels = layoutLabels(drawing, layoutSize, numbered);

  return (
    <Mafs height={size} viewBox={{ x: [x[0], x[1]], y: [y[0], y[1]], padding: 0 }} preserveAspectRatio={false} pan={false} zoom={false}>
      <Coordinates.Cartesian xAxis={xAxis} yAxis={yAxis} subdivisions={false} />
      {marks.some((mark) => mark.kind === "area") && <HatchPattern id={hatchId} scale={scale} />}
      {marks.map((mark, index) => (
        <DrawnMark
          key={mark.kind === "point" ? "point" : `${mark.kind}-${index}`}
          mark={mark}
          drawing={drawing}
          layoutSize={layoutSize}
          hatchId={hatchId}
          scale={scale}
          onMovePoint={onMovePoint ?? neverMoved}
          constrain={constrain ?? unconstrained}
        />
      ))}
      <PlacedLabels labels={labels} scale={scale} />
    </Mafs>
  );
}
