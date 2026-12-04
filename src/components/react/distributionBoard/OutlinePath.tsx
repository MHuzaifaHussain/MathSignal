import { outlinePathData, type OutlineStep } from "./outlinePath.ts";

/**
 * A second distribution drawn as a dashed skyline over ColumnChart's columns (decision 0027): the Poisson chances over
 * the binomial ones, or the starting chart moved right. It frames each column's full slot and sits just above its
 * height, with a board-color casing under the dashes, so it shows over ink, hatch and board alike. It goes in the
 * chart's `overlay` and stretches with it, so strokes keep their width through vector-effect. Styles: .ms-cols-outline.
 */
export default function OutlinePath({ steps }: { steps: readonly OutlineStep[] }) {
  const path = outlinePathData(steps);
  return (
    <svg className="ms-cols-outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path className="ms-cols-outline-casing" d={path} />
      <path className="ms-cols-outline-dash" d={path} />
    </svg>
  );
}
