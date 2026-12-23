import { useId, type CSSProperties } from "react";
import type { PlotPoint } from "../distributionBoard/densityChart.ts";
import type { CurveOverlayData } from "./curveChart.ts";

/** Percents to the SVG's 0..100 box, with y measured down from the top. */
const points = (list: readonly PlotPoint[]) => list.map((point) => `${point.x},${100 - point.y}`).join(" ");

/**
 * The lines of a DistributionCurve chart (decision 0035), one SVG over ColumnChart's column area: the curve, and the
 * shaded stretch with its two ochre edges. It reuses the published density curve's classes and their forced-colors
 * rules. The SVG stretches to the area (preserveAspectRatio="none"), so it holds no text and no dot (a circle would turn
 * into an ellipse): dots are CurveMarks' HTML. Its own SVG rather than CurvePlot, because the later setups draw more
 * lines in it. aria-hidden, like the chart around it.
 */
export default function CurveOverlay({ overlay }: { overlay: CurveOverlayData }) {
  const hatchId = useId();
  const { curve, shaded } = overlay;
  return (
    <svg className="ms-curve" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false" style={{ "--ms-curve-hatch": `url(#${hatchId})` } as CSSProperties}>
      <defs>
        <pattern id={hatchId} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line className="ms-curve-hatch-line" x1="0" y1="0" x2="0" y2="4" />
        </pattern>
      </defs>
      {shaded && (
        <>
          <polygon className="ms-curve-shade" points={points(shaded.outline)} />
          <line className="ms-curve-edge" x1={shaded.from} y1="0" x2={shaded.from} y2="100" />
          <line className="ms-curve-edge" x1={shaded.to} y1="0" x2={shaded.to} y2="100" />
        </>
      )}
      <polyline className="ms-curve-line" points={points(curve)} />
    </svg>
  );
}
