import type { ReactNode } from "react";
import { MeanGuide, MeanMark, SigmaSpan, type Position } from "../chartMarks.tsx";
import { chartClassName, columnClassName, columnHidden, columnLayers, drawnColumnHeight, tickClassName, type ColumnsClass } from "./chartClasses.ts";
import type { ChartColumn, ChartGridline, ChartMarks, ChartTick } from "./chartTypes.ts";
import ClampedMarkRow from "./ClampedMarkRow.tsx";
import { labelWidthPx, REM_PX } from "./labelWidths.ts";

interface ColumnChartProps {
  columns: readonly ChartColumn[];
  ticks: readonly ChartTick[];
  gridlines: readonly ChartGridline[];
  marks?: ChartMarks;
  /** Value columns leave a gap between neighbors; histogram bins touch, as a histogram's bars do. */
  touching?: boolean;
  /** Picks the label-thinning queries for a chart of 13, 16 or 17 columns. */
  columnsClass?: ColumnsClass;
  /** Drawn over the columns in the same coordinates, such as the density curve or a dashed outline. */
  overlay?: ReactNode;
  unit: string;
  /** The vertical unit, shown above the plot when the gridline labels are bare numbers ("Height (per cm)"). */
  heightUnit?: string;
}

const percent = (value: number) => `${value}%`;

/** A tick's position, plus the width model's upper bound for its label when CSS keeps that label inside the chart. */
const tickStyle = (tick: ChartTick) =>
  (tick.clamped ? { "--x": percent(tick.x), "--label-width": `${labelWidthPx(tick.label, "tick") / REM_PX}rem` } : { "--x": percent(tick.x) }) as Position;

const drawColumn = (column: ChartColumn) => (
  <span
    key={column.key}
    className={columnClassName(column)}
    hidden={columnHidden(column)}
    style={{ "--left": percent(column.left), "--width": percent(column.width), "--h": percent(drawnColumnHeight(column)) } as Position}
  />
);

/**
 * DistributionBoard's plain column chart for every mode but outcomes (decisions 0018 and 0027): ink columns on a fixed
 * scale, labeled gridlines in a gutter on the left, at most one ochre column, and the shared μ and σ marks. It is
 * aria-hidden: the readouts and the table behind Table view carry every number. Styles: .ms-cols.
 */
export default function ColumnChart({ columns, ticks, gridlines, marks, touching = false, columnsClass, overlay, unit, heightUnit }: ColumnChartProps) {
  const hasMarks = Boolean(marks?.mu || marks?.sigma || marks?.ghost);
  const layers = columnLayers(columns);
  return (
    <div className={chartClassName(touching, columnsClass)} aria-hidden="true">
      {hasMarks && (
        <div className="ms-cols-marks">
          {marks?.mu &&
            (marks.placement ? (
              <ClampedMarkRow mark={{ kind: "mu", ...marks.mu }} />
            ) : (
              <div className="ms-mark-row">
                <MeanMark x={marks.mu.x} label={marks.mu.label} />
              </div>
            ))}
          {marks?.sigma &&
            (marks.placement ? (
              <ClampedMarkRow mark={{ kind: "sigma", ...marks.sigma }} />
            ) : (
              <div className="ms-mark-row">
                <SigmaSpan kind="sigma" from={marks.sigma.from} to={marks.sigma.to} label={marks.sigma.label} />
              </div>
            ))}
          {marks?.ghost &&
            (marks.placement ? (
              <ClampedMarkRow mark={{ kind: "ghost", ...marks.ghost }} />
            ) : (
              <div className="ms-mark-row">
                <SigmaSpan kind="ghost" from={marks.ghost.from} to={marks.ghost.to} label={marks.ghost.label} />
              </div>
            ))}
        </div>
      )}
      {heightUnit && <p className="ms-cols-height-unit">{heightUnit}</p>}
      <div className="ms-cols-plot">
        {gridlines.map((line) => (
          <span key={line.label} className={line.solid ? "ms-cols-grid is-solid" : "ms-cols-grid"} style={{ "--y": percent(line.y) } as Position}>
            <span className="ms-cols-grid-label">{line.label}</span>
          </span>
        ))}
        <div className="ms-cols-area">
          {layers.under.map(drawColumn)}
          {overlay}
          {layers.over.map(drawColumn)}
          {marks?.mu && <MeanGuide x={marks.mu.x} />}
        </div>
      </div>
      <div className="ms-cols-ticks">
        {ticks.map((tick) => (
          <span key={tick.key} className={tickClassName(tick)} style={tickStyle(tick)}>
            {tick.label}
          </span>
        ))}
      </div>
      <p className="ms-cols-unit">{unit}</p>
    </div>
  );
}
