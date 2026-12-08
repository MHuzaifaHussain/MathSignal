import { useId } from "react";
import { RefusalNote, refusedBy } from "./refusal.tsx";

interface GuessCheckProps {
  /** Button text from the board's own copy. */
  label: string;
  /** Why Check is refused until a guess is picked, drawn under it and named by `aria-describedby`. */
  reason: string;
  picked: boolean;
  onCheck: () => void;
}

/**
 * A one-shot guess's Check (decision 0027): any pick reveals, so there is no "Show the answer". Before a pick it stays
 * pressable and points at its reason, so the board refuses with words.
 */
export default function GuessCheck({ label, reason, picked, onCheck }: GuessCheckProps) {
  const reasonId = useId();
  return (
    <>
      <button type="button" className="ms-board-button ms-board-button-primary" {...refusedBy(picked ? null : reasonId)} onClick={onCheck}>
        {label}
      </button>
      {!picked && <RefusalNote id={reasonId}>{reason}</RefusalNote>}
    </>
  );
}
