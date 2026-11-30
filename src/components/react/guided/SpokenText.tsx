import type { ReactNode } from "react";
import type { SpokenLine } from "./spokenLine.ts";

/**
 * Shows `visible` and gives screen readers `spoken` instead, or plain text when the two agree. `shown`, when given,
 * is markup that reads as `visible` (a table cell cut into pieces); it is always hidden from screen readers, which
 * hear `spoken` as one run of text.
 */
export default function SpokenText({ line, shown }: { line: SpokenLine; shown?: ReactNode }) {
  if (shown === undefined && line.visible === line.spoken) return <>{line.visible}</>;
  return (
    <>
      <span aria-hidden="true">{shown === undefined ? line.visible : shown}</span>
      <span className="sr-only">{line.spoken}</span>
    </>
  );
}
