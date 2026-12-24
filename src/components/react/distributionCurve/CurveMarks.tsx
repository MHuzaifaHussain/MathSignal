import type { CSSProperties } from "react";
import type { Position } from "../chartMarks.tsx";
import type { CurveDot } from "./curveChart.ts";

const percent = (value: number) => `${value}%`;

/**
 * The round marks of a DistributionCurve chart (decision 0035), as HTML over the column area, placed in percent from the
 * same data as the SVG lines and sized in rem, so they stay round at any width and forced colors can style them. On the
 * stairs `pitchColumns` caps that size, so neighbors stay apart. They sit over the lines, so a guide that meets a dot
 * stops at its edge. aria-hidden.
 */
export default function CurveMarks({ dots, pitchColumns }: { dots: readonly CurveDot[]; pitchColumns: number | null }) {
  if (dots.length === 0) return null;
  return (
    <div className="ms-curve-marks" style={pitchColumns === null ? undefined : ({ "--ms-curve-columns": pitchColumns } as CSSProperties)} aria-hidden="true">
      {dots.map((dot) => (
        <span key={dot.key} className={`ms-curve-dot is-${dot.kind}${dot.read ? " is-read" : ""}`} style={{ "--x": percent(dot.x), "--y": percent(dot.y) } as Position} />
      ))}
    </div>
  );
}
