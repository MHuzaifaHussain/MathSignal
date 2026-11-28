import { Coordinates, Mafs, Plot, Text } from "mafs";
import { layoutPlaneSize } from "../boardScale.ts";
import useBoardScale from "../useBoardScale.ts";
import { isFloatCurve, pieceCurve } from "./functions.ts";
import { LABEL_DISTANCE, LABEL_SIZE, labelTextPoint, scaleOf, viewNumbers, type Scale } from "./model.ts";
import { STRIP_NUMBER_OFFSET, floatStripDrawing, stripLineStep, stripMarks, type Mark } from "./marks.ts";
import { drawnDomain, floatCurveY, type PlaneDrawing } from "./planeModel.ts";
import { rulerPresetOf } from "./setups.ts";
import type { CurveState } from "./state.ts";
import { MARK_COLORS, MarkDot } from "./CurvePlane.tsx";

/** The strip is a quarter as tall as the plane is wide. */
export const STRIP_HEIGHT_RATIO = 0.25;

interface SlopeStripProps {
  state: CurveState;
  /** The plane's width in pixels; the strip shares it and its x range. */
  width: number;
}

interface StripMarkProps {
  mark: Mark;
  /** Grid units per base px, for the labels' offsets. */
  unitsPerPixel: Scale;
  boardScale: number;
  /** The week-3 drawing the mark comes from, for a float curve's view and scale; null on the week-2 strip. */
  drawing: PlaneDrawing | null;
}

/** One strip mark: a curve, a dot, or a number or name placed by its own offset (the strip has no label layout). */
function StripMark({ mark, unitsPerPixel, boardScale, drawing }: StripMarkProps) {
  const color = MARK_COLORS[mark.color];
  switch (mark.kind) {
    case "curve":
      return <Plot.OfX y={pieceCurve(mark.coefficients)} domain={[mark.domain[0], mark.domain[1]]} color={color} weight={mark.weight * boardScale} />;
    case "float-curve": {
      if (!drawing) throw new Error("SlopeStrip: a float curve needs a drawing");
      const domain = drawnDomain(mark, drawing.plane.view);
      return <Plot.OfX y={floatCurveY(mark, drawing.plane.yScale)} domain={[domain[0], domain[1]]} color={color} weight={mark.weight * boardScale} />;
    }
    case "open-dot":
    case "value-dot":
      return <MarkDot mark={mark} scale={boardScale} />;
    case "axis-name":
    case "axis-number": {
      if (!mark.label) return null;
      // attachDistance 0: labelTextPoint puts the name's box just inside the strip's top edge, and each
      // number STRIP_NUMBER_OFFSET base px from the y-axis. The numbers take the axes' own size, as on the plane.
      const distance = mark.kind === "axis-number" ? STRIP_NUMBER_OFFSET : LABEL_DISTANCE;
      const [textX, textY] = labelTextPoint(unitsPerPixel, mark.label.at, mark.label.attach, distance);
      const fontSize = mark.kind === "axis-number" ? { fontSize: "inherit" } : {};
      return (
        <Text x={textX} y={textY} attach={mark.label.attach} attachDistance={0} size={LABEL_SIZE * boardScale} color={MARK_COLORS[mark.label.color]} svgTextProps={fontSize}>
          {mark.label.text}
        </Text>
      );
    }
    default:
      throw new Error(`SlopeStrip: no drawing for a "${mark.kind}" mark`);
  }
}

/**
 * The slope curve under the plane, in the Slope curve stage: f′ on the same x range, with an ink dot at (a, f′(a)) and
 * open dots where f′ jumps. Its scales are unequal and its axis numbers say so; they are drawn here rather than by
 * Mafs, so they clear the open dots on the axis and the slope curve (setups.ts picks their values and sides).
 * Every mark comes from stripMarks (marks.ts).
 */
export default function SlopeStrip({ state, width }: SlopeStripProps) {
  const { view: curveView, curve } = rulerPresetOf(state.preset);
  const { x } = viewNumbers(curveView.view);
  const { y } = curveView.strip;
  const step = stripLineStep(curveView.strip);
  const boardScale = useBoardScale();
  // A float preset (exp-slope) draws its slope through the week-3 strip.
  if (isFloatCurve(curve)) return <DrawnStrip drawing={floatStripDrawing(state)} width={width} />;
  const height = Math.round(width * STRIP_HEIGHT_RATIO);
  // Label offsets are in base px (STRIP_NUMBER_OFFSET, LABEL_DISTANCE), so they are placed on the strip's base size.
  const unitsPerPixel = scaleOf(x, y, layoutPlaneSize(width, boardScale), layoutPlaneSize(height, boardScale));
  const marks = stripMarks(state);
  return (
    <Mafs height={height} viewBox={{ x: [x[0], x[1]], y: [y[0], y[1]], padding: 0 }} preserveAspectRatio={false} pan={false} zoom={false}>
      <Coordinates.Cartesian xAxis={{ lines: curveView.xLines, labels: false }} yAxis={{ lines: step, labels: false }} subdivisions={false} />
      {marks.map((mark, index) => (
        <StripMark key={index} mark={mark} unitsPerPixel={unitsPerPixel} boardScale={boardScale} drawing={null} />
      ))}
    </Mafs>
  );
}

/**
 * A week-3 strip under a plane (decision 0026): a float curve's slope, or the integrals page's lower panel (the area
 * so far). The drawing's plane is the strip's own view, sharing the plane's x range; its marks are drawn as on the
 * week-2 strip, numbers and name included.
 */
export function DrawnStrip({ drawing, width }: { drawing: PlaneDrawing; width: number }) {
  const { x, y } = viewNumbers(drawing.plane.view);
  const boardScale = useBoardScale();
  const height = Math.round(width * STRIP_HEIGHT_RATIO);
  const unitsPerPixel = scaleOf(x, y, layoutPlaneSize(width, boardScale), layoutPlaneSize(height, boardScale));
  return (
    <Mafs height={height} viewBox={{ x: [x[0], x[1]], y: [y[0], y[1]], padding: 0 }} preserveAspectRatio={false} pan={false} zoom={false}>
      <Coordinates.Cartesian xAxis={{ lines: drawing.plane.xLines, labels: false }} yAxis={{ lines: drawing.plane.yLines, labels: false }} subdivisions={false} />
      {drawing.marks.map((mark, index) => (
        <StripMark key={index} mark={mark} unitsPerPixel={unitsPerPixel} boardScale={boardScale} drawing={drawing} />
      ))}
    </Mafs>
  );
}
