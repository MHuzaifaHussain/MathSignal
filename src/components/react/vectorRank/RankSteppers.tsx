import { useId } from "react";
import { RefusalNote } from "../guided/refusal.tsx";
import SpokenText from "../guided/SpokenText.tsx";
import { AxisStepper } from "../vectorBoard/VectorSteppers.tsx";
import { numberText } from "../vectorBoard/model.ts";
import type { Axis, Direction } from "../vectorBoard/state.ts";
import { STEPPER_HEADERS, moverOptions, refusalText, stepperGroupName, stepperName } from "./rankDescribe.ts";
import { getRankSetup } from "./rankSetups.ts";
import { stepRefusal, type RankState } from "./rankState.ts";

const AXES: readonly Axis[] = ["x", "y"];
const DIRECTIONS: readonly Direction[] = [-1, 1];

interface RankSteppersProps {
  state: RankState;
  onStep: (axis: Axis, direction: Direction) => void;
}

/**
 * The − and + buttons for the arrow chosen under Move: with that choice, the keyboard path of every handle. A step off
 * the board stays pressable, looks refused and points at its note.
 */
export default function RankSteppers({ state, onStep }: RankSteppersProps) {
  const baseId = useId();
  const noteId = (axis: Axis, direction: Direction) => `${baseId}-${axis}${direction}`;
  const mover = moverOptions(getRankSetup(state.setupId))[state.mover];
  const notes = AXES.flatMap((axis) =>
    DIRECTIONS.flatMap((direction) => {
      const refusal = stepRefusal(state, axis, direction);
      return refusal ? [{ id: noteId(axis, direction), line: refusalText(state, refusal) }] : [];
    }),
  );
  return (
    <div className="ms-vec-steppers">
      {/* Every button names its arrow and direction, so these words are for the eye only. */}
      <div className="ms-vec-steppers-head" aria-hidden="true">
        <span />
        {AXES.map((axis) => (
          <span key={axis}>{STEPPER_HEADERS[axis]}</span>
        ))}
      </div>
      <div className="ms-vec-steppers-row">
        <span className="ms-vec-steppers-name" aria-hidden="true">
          {mover.visible}
        </span>
        {AXES.map((axis, at) => (
          <AxisStepper
            key={axis}
            name={stepperGroupName(state, axis)}
            value={numberText(state.arrows[state.mover][at])}
            buttonName={(direction) => stepperName(state, axis, direction)}
            refusedByNote={(direction) => (stepRefusal(state, axis, direction) ? noteId(axis, direction) : null)}
            onStep={(direction) => onStep(axis, direction)}
          />
        ))}
      </div>
      {notes.map(({ id, line }) => (
        <RefusalNote key={id} id={id}>
          <SpokenText line={line} />
        </RefusalNote>
      ))}
    </div>
  );
}
