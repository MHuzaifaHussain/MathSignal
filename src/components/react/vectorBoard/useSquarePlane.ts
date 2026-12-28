import { useEffect, useState, type RefObject } from "react";
import { letFingersDragHandles } from "../planeLines.tsx";

/** The plane's side before it is measured (and on the server): its width in a 375px viewport. */
export const FALLBACK_PLANE_SIZE = 343;

/**
 * The measured width of the plane's wrapper, so Mafs can be as tall as it is wide. The wrapper's CSS keeps the square
 * before this runs, whatever height the server wrote, so the board doesn't shift when it hydrates (decision 0037). It
 * also lets a finger drag the plane's handles, if it has any.
 */
export default function useSquarePlane(ref: RefObject<HTMLElement | null>): number {
  const [size, setSize] = useState(FALLBACK_PLANE_SIZE);
  useEffect(() => letFingersDragHandles(ref.current), [ref]);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const width = Math.round(element.clientWidth);
      if (width > 0) setSize(width);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}
