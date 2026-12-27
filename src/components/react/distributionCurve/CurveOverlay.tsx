import { useId, type CSSProperties } from "react";
import type { PlotPoint } from "../distributionBoard/densityChart.ts";
import type { CurveOverlayData } from "./curveChart.ts";

/** Percents to the SVG's 0..100 box, with y measured down from the top. */
const points = (list: readonly PlotPoint[]) => list.map((point) => `${point.x},${100 - point.y}`).join(" ");

/**
 * The lines of a DistributionCurve chart (decision 0035), over ColumnChart's column area: the curve or the stairs'
 * treads and dotted risers, the ochre reading guide, the shaded stretch with its two ochre edges, and after a wait the
 * dotted minutes gone and the starting curve moved along. That dashed
 * outline is an SVG of its own, because it takes the published skyline's class (OutlinePath.tsx), whose raise is a rem
 * length: inside the stretched SVG it would scale with the chart. It is drawn first, so its casing never covers the
 * curve it traces. The main SVG reuses the published density curve's classes and their forced-colors
 * rules. The SVG stretches to the area (preserveAspectRatio="none"), so it holds no text and no dot (a circle would turn
 * into an ellipse): dots are CurveMarks' HTML. The guide is drawn before the ink it meets, so it never covers a tread it
 * runs along or a step it runs up. Its own SVG rather than CurvePlot, because the stairs, the guide and the
 * minutes gone need lines that CurvePlot doesn't draw. aria-hidden, like the chart around it.
 */
export default function CurveOverlay({ overlay }: { overlay: CurveOverlayData }) {
  const hatchId = useId();
  const { curve, stairs, guide, gone, startOutline, shaded } = overlay;
  const lines = (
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
      {guide && <line className="ms-curve-guide" x1={guide.x1} y1={100 - guide.y1} x2={guide.x2} y2={100 - guide.y2} />}
      {gone.length > 0 && <polyline className="ms-curve-gone" points={points(gone)} />}
      {curve.length > 0 && <polyline className="ms-curve-line" points={points(curve)} />}
      {stairs?.risers.map(({ x, from, to }) => <line key={x} className="ms-curve-riser" x1={x} y1={100 - from} x2={x} y2={100 - to} />)}
      {stairs?.treads.map(({ from, to, y }) => <line key={from} className="ms-curve-line" x1={from} y1={100 - y} x2={to} y2={100 - y} />)}
    </svg>
  );
  if (!startOutline) return lines;
  return (
    <>
      <svg className="ms-cols-outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <polyline className="ms-cols-outline-casing" points={points(startOutline)} />
        <polyline className="ms-cols-outline-dash" points={points(startOutline)} />
      </svg>
      {lines}
    </>
  );
}
