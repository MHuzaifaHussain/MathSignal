import type { CSSProperties } from "react";
import type { Position } from "../chartMarks.tsx";
import type { CurveDot } from "./curveChart.ts";
import type { LumpBlock } from "./runningTotal.ts";

const percent = (value: number) => `${value}%`;

interface CurveMarksProps {
  dots: readonly CurveDot[];
  pitchColumns: number | null;
  lumpBlock?: LumpBlock | null;
}

/**
 * The round marks of a DistributionCurve chart (decision 0035), as HTML over the column area, placed in percent from the
 * same data as the SVG lines and sized in rem, so they stay round at any width and forced colors can style them. On the
 * stairs `pitchColumns` caps that size, so neighbors stay apart. They sit over the lines, so a guide that meets a dot
 * stops at its edge. Under them comes the stairs' `lumpBlock`, a count board's hatched column lifted off the baseline.
 * aria-hidden.
 */
export default function CurveMarks({ dots, pitchColumns, lumpBlock }: CurveMarksProps) {
  if (dots.length === 0) return null;
  return (
    <div className="ms-curve-marks" style={pitchColumns === null ? undefined : ({ "--ms-curve-columns": pitchColumns } as CSSProperties)} aria-hidden="true">
      {lumpBlock && (
        <span
          className="ms-cols-column is-lump ms-curve-lump"
          style={{ "--left": percent(lumpBlock.left), "--width": percent(lumpBlock.width), "--from": percent(lumpBlock.from), "--h": percent(lumpBlock.to - lumpBlock.from) } as Position}
        />
      )}
      {dots.map((dot) => (
        <span key={dot.key} className={`ms-curve-dot is-${dot.kind}${dot.read ? " is-read" : ""}`} style={{ "--x": percent(dot.x), "--y": percent(dot.y) } as Position} />
      ))}
    </div>
  );
}
