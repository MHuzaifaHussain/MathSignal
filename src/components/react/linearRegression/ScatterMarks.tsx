import { Fragment } from "react";
import { MovablePoint, Point } from "mafs";
import { Segment } from "../planeLines";
import { plotColors } from "../plotColors";
import { PLANE_LAYERS, type MarkColor, type PlaneLine, type PlanePoint, type PlaneRanges, type ScatterPlaneProps } from "./scene.ts";

/** The only place the scene's color roles become CSS. Misses have a variable of their own for forced colors. */
export const MARK_COLORS: Readonly<Record<MarkColor, string>> = { ink: plotColors.ink, muted: plotColors.inkMuted, miss: "var(--ms-reg-miss)", ochre: plotColors.attention };
/** How wide a line of each role is, in px at the base size; the ochre one is the widest. */
export const MARK_WEIGHTS: Readonly<Record<MarkColor, number>> = { ink: 2.5, muted: 2, miss: 1.5, ochre: 3 };
/** Mafs' Point has no class; this one gives it its rem radius in components.css, so it grows with the board. */
const POINT_CLASS = "ms-plot-point";

const heightAt = ({ slope, intercept }: PlaneLine, x: number): PlanePoint => [x, slope * x + intercept];

type ScatterMarksProps = Pick<ScatterPlaneProps, "scene" | "constrain" | "onMove"> & {
  /** The board scale: weights are in px at the base size. */
  scale: number;
};

type LayerProps = ScatterMarksProps & { view: PlaneRanges };

const LAYERS = {
  segments: ({ scene, scale }: LayerProps) =>
    scene.segments.map(({ from, to, color }, index) => <Segment key={index} from={from} to={to} color={MARK_COLORS[color]} weight={MARK_WEIGHTS[color] * scale} lineStyle="dotted" />),
  // From edge to edge of the view across; the plane cuts off what runs out of the top or bottom.
  lines: ({ scene, scale, view }: LayerProps) =>
    scene.lines.map((line, index) => (
      <Segment key={index} from={heightAt(line, view.x.min)} to={heightAt(line, view.x.max)} color={MARK_COLORS[line.color]} weight={MARK_WEIGHTS[line.color] * scale} lineStyle={line.style} />
    )),
  dots: ({ scene }: LayerProps) => scene.dots.map(({ at, color }, index) => <Point key={index} x={at[0]} y={at[1]} color={MARK_COLORS[color]} svgCircleProps={{ className: POINT_CLASS }} />),
  handles: ({ scene, constrain, onMove }: LayerProps) =>
    scene.handles.map(({ id, at, color }) => (
      <MovablePoint
        key={id}
        point={[at[0], at[1]]}
        constrain={(point) => {
          const [x, y] = constrain(id, point);
          return [x, y];
        }}
        onMove={(point) => onMove(id, point)}
        color={MARK_COLORS[color]}
      />
    )),
} satisfies Record<(typeof PLANE_LAYERS)[number], (props: LayerProps) => unknown>;

/** A scene's marks inside a Mafs plane, painted in PLANE_LAYERS' order. It decides no color or style: the scene does. */
export default function ScatterMarks(props: ScatterMarksProps) {
  return (
    <>
      {PLANE_LAYERS.map((layer) => (
        <Fragment key={layer}>{LAYERS[layer]({ ...props, view: props.scene.view })}</Fragment>
      ))}
    </>
  );
}
