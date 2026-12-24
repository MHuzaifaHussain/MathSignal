import type { SpokenLine } from "./spokenLine.ts";
import SpokenText from "./SpokenText";

export interface LiveLine {
  id: string;
  /** What the line says now, or null to keep its room while it says nothing. */
  line: SpokenLine | null;
  /**
   * The visible texts whose room is kept: the longest of each form the line can take. Give at least one, or a line that
   * says nothing keeps no room.
   */
  longest: readonly string[];
}

interface LiveLinesProps {
  /** A line left out has no room and no hidden copy, so the page source can't give away what it would say. */
  lines: readonly LiveLine[];
  /** The role of the lines, which sets their type style. */
  type?: "readout" | "note" | "status";
}

/**
 * Lines that change while a slider moves. Each keeps room for its longest wording, so nothing below it moves. The
 * hidden copies that hold the room are drawn by CSS from `data-longest`, so they are never read aloud or found by
 * search. Styles: .ms-live-*.
 */
export default function LiveLines({ lines, type = "readout" }: LiveLinesProps) {
  if (lines.length === 0) return null;
  return (
    <>
      {lines.map(({ id, line, longest }) => (
        <p key={id} className={`ms-live-line is-${type}`} aria-hidden={line === null ? true : undefined}>
          {line !== null && (
            <span className="ms-live-text">
              <SpokenText line={line} />
            </span>
          )}
          {/* Keyed by position: two texts can be the same, and copies that share a key would outlive a change of texts. */}
          {longest.map((text, index) => (
            <span key={index} className="ms-live-room" aria-hidden="true" data-longest={text} />
          ))}
        </p>
      ))}
    </>
  );
}
