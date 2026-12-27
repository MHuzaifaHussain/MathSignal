import { Polyline, useTransformContext } from "mafs";

// What the Mafs planes share. Plain lines, so a dotted line looks the same on every board: Mafs' own Line.Segment
// draws only solid or dashed lines, so a line whose meaning is "dotted" must come from here. And the finger drags of
// their handles, here because only pages with a plane load this file: a file of its own would be one more request on each.

/**
 * The dotted stroke: short round dots, 1px long and 5px apart at the base size, set in rem in components.css so they
 * grow with the board (decision 0025). Also used on circles (`svgEllipseProps={{ style: DOTTED }}`).
 */
export const DOTTED = { strokeDasharray: "var(--ms-plot-dotted-dash)", strokeLinecap: "round" } as const;

export type LineStyle = "solid" | "dashed" | "dotted";

type Point = readonly [number, number];

interface SegmentProps {
  from: Point;
  to: Point;
  color: string;
  /** The stroke in px, already multiplied by the board scale. */
  weight: number;
  lineStyle?: LineStyle;
}

/** A straight line from `from` to `to` with no arrowhead: solid, dashed (Mafs' dash) or dotted. */
export function Segment({ from, to, color, weight, lineStyle = "solid" }: SegmentProps) {
  return (
    <Polyline
      points={[
        [from[0], from[1]],
        [to[0], to[1]],
      ]}
      color={color}
      weight={weight}
      fillOpacity={0}
      strokeStyle={lineStyle === "dashed" ? "dashed" : "solid"}
      svgPolylineProps={lineStyle === "dotted" ? { style: DOTTED } : undefined}
    />
  );
}

/** The grid units one base px covers across the plot, for a component drawn inside the plot; `scale` is the board scale. */
export function useUnitsPerPixel(scale: number): number {
  const [pixelsPerUnit] = useTransformContext().viewTransform;
  return scale / pixelsPerUnit;
}

const HANDLE = ".mafs-movable-point";

/** Two fingers are the browser's, and once the page is scrolling the browser no longer lets a move be stopped. */
function keepHandleDrag(event: TouchEvent): void {
  if (!event.cancelable || event.touches.length > 1) return;
  if ((event.target as Element).closest(HANDLE)) event.preventDefault();
}

/**
 * Lets a finger drag the handles inside `plane` up and down; a finger beside them still scrolls the page. Use it as the
 * `ref` of the element around the plane, or call it from an effect: it returns its own cleanup.
 *
 * Mafs sets `touch-action: none` on a handle, but that is an SVG group and browsers ignore it there: they take the
 * plane's `pan-y` and scroll the page away from the drag. This listens to the move, not to the start: stopping the start
 * would also stop a tap from focusing the handle. React's own touch handlers are passive and can't stop a scroll.
 */
export function letFingersDragHandles(plane: HTMLElement | null): (() => void) | undefined {
  if (!plane) return undefined;
  plane.addEventListener("touchmove", keepHandleDrag, { passive: false });
  return () => plane.removeEventListener("touchmove", keepHandleDrag);
}
