import { useId } from "react";
import { RefusalNote, refusedBy } from "../guided/refusal.tsx";
import SpokenText from "../guided/SpokenText.tsx";
import { refusalKey, refusalNotes, refusalSpokenLine, spokenLine, stepperGroupName, stepperHeaders, stepperName, stepperRows, type TableRow } from "./describe.ts";
import { stepRefusal, type Action, type Axis, type Direction, type VectorId, type VectorState } from "./state.ts";

const STEP_SYMBOLS: Readonly<Record<Direction, string>> = { [-1]: "−", 1: "+" };

interface AxisStepperProps {
  /** What the pair of buttons moves, such as "Move a east or west". */
  name: string;
  /** The coordinate between the buttons, as printed. */
  value: string;
  buttonName: (direction: Direction) => string;
  /** The id of the visible note that says why this step is refused, or null when it isn't. */
  refusedByNote: (direction: Direction) => string | null;
  onStep: (direction: Direction) => void;
}

/** One coordinate, its minus said in words (decision 0037), with its − and + buttons. A refused button stays focusable and points at its note. */
export function AxisStepper({ name, value, buttonName, refusedByNote, onStep }: AxisStepperProps) {
  const stepButton = (direction: Direction) => (
    <button
      type="button"
      className="ms-vec-step"
      aria-label={buttonName(direction)}
      {...refusedBy(refusedByNote(direction))}
      onClick={() => onStep(direction)}
    >
      <span aria-hidden="true">{STEP_SYMBOLS[direction]}</span>
    </button>
  );
  return (
    <span className="ms-vec-stepper" role="group" aria-label={name}>
      {stepButton(-1)}
      <span className="ms-vec-value">
        <SpokenText line={spokenLine(value)} />
      </span>
      {stepButton(1)}
    </span>
  );
}

interface VectorSteppersProps {
  state: VectorState;
  /** The row the reader is pointing at; the plane draws its component legs. */
  linkedId: TableRow["id"] | null;
  onLink: (id: TableRow["id"] | null) => void;
  send: (action: Action) => void;
}

/**
 * The keyboard path for every handle, always visible and drawn right under the plane: one group per movable vector, named by it,
 * with − / + buttons per axis in normal tab order. Refused presses stay focusable with aria-disabled and point at a
 * visible note. Focus or hover on a row links it to its arrow on the plane. The read-only coordinate table is
 * behind Table view (decision 0017); these buttons never fold with it.
 */
export default function VectorSteppers({ state, linkedId, onLink, send }: VectorSteppersProps) {
  const baseId = useId();
  const noteId = (key: string) => `${baseId}-${key}`;
  const rows = stepperRows(state);
  const headers = stepperHeaders(state);
  const notes = refusalNotes(state);

  const stepper = (id: VectorId, axis: Axis, value: string) => (
    <AxisStepper
      name={stepperGroupName(state, id, axis)}
      value={value}
      buttonName={(direction) => stepperName(state, id, axis, direction)}
      refusedByNote={(direction) => {
        const refusal = stepRefusal(state, id, axis, direction);
        return refusal && noteId(refusalKey(refusal));
      }}
      onStep={(direction) => send({ type: "step", id, axis, direction })}
    />
  );

  if (rows.length === 0) return null;
  return (
    <div className="ms-vec-steppers">
      {/* Every button already names its direction, so the column words are for the eye only. */}
      <div className="ms-vec-steppers-head" aria-hidden="true">
        <span />
        <span>{headers.x}</span>
        <span>{headers.y}</span>
      </div>
      {rows.map((row) => (
        <div
          key={row.id}
          role="group"
          aria-label={row.name}
          className={row.id === linkedId ? "ms-vec-steppers-row is-linked" : "ms-vec-steppers-row"}
          onFocus={() => onLink(row.id)}
          onBlur={() => onLink(null)}
          onMouseEnter={() => onLink(row.id)}
          onMouseLeave={() => onLink(null)}
        >
          <span className="ms-vec-steppers-name" aria-hidden="true">
            {row.name}
          </span>
          {stepper(row.stepId, "x", row.x)}
          {stepper(row.stepId, "y", row.y)}
        </div>
      ))}
      {notes.map((note) => (
        <RefusalNote key={note.key} id={noteId(note.key)}>
          <SpokenText line={refusalSpokenLine(state, note.text)} />
        </RefusalNote>
      ))}
    </div>
  );
}
