import { MeanMark, SigmaSpan, type Position } from "../chartMarks.tsx";
import { labelWidthPx, REM_PX } from "./supportAxis.ts";

type ClampedMark = { kind: "mu"; x: number; label: string } | { kind: "sigma" | "ghost"; from: number; to: number; label: string };

/**
 * One μ, σ or ghost row whose label stays inside the chart (decision 0027): the shared mark without its label, and the
 * label centered on the mark until it would pass the row's edge. CSS does the clamp that supportAxis.markLabelBox
 * checks, on the width model's upper bound for the label, so it holds at every chart width and text size.
 */
export default function ClampedMarkRow({ mark }: { mark: ClampedMark }) {
  const middle = mark.kind === "mu" ? mark.x : (mark.from + mark.to) / 2;
  const labelWidth = labelWidthPx(mark.label, "mark") / REM_PX;
  return (
    <div className="ms-mark-row">
      {mark.kind === "mu" ? <MeanMark x={mark.x} label="" /> : <SigmaSpan kind={mark.kind} from={mark.from} to={mark.to} label="" />}
      <span className={`ms-mark-label is-clamped is-${mark.kind}`} style={{ "--middle": `${middle}%`, "--label-width": `${labelWidth}rem` } as Position}>
        {mark.label}
      </span>
    </div>
  );
}
