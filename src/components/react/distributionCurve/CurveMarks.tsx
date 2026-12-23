import type { Position } from "../chartMarks.tsx";
import type { CurveDot } from "./curveChart.ts";

const percent = (value: number) => `${value}%`;

/**
 * The round marks of a DistributionCurve chart (decision 0035), as HTML over the column area, placed in percent from the
 * same data as the SVG lines and sized in rem, so they stay round at any width and forced colors can style them.
 * bus-wait draws none, so it renders nothing; each later setup adds its marks' classes with its data. aria-hidden.
 */
export default function CurveMarks({ dots }: { dots: readonly CurveDot[] }) {
  if (dots.length === 0) return null;
  return (
    <div className="ms-curve-marks" aria-hidden="true">
      {dots.map((dot) => (
        <span key={dot.key} className="ms-curve-dot" style={{ "--x": percent(dot.x), "--y": percent(dot.y) } as Position} />
      ))}
    </div>
  );
}
