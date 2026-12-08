interface SpreadSwitchProps {
  /** Whether μ ± σ shows now. */
  on: boolean;
  label: string;
  onToggle: (on: boolean) => void;
}

/** The "Show the spread" switch of the count and sums boards (decision 0027): a button that says its state, on or off. */
export default function SpreadSwitch({ on, label, onToggle }: SpreadSwitchProps) {
  return (
    <button type="button" role="switch" aria-checked={on} className="ms-board-button ms-board-switch" onClick={() => onToggle(!on)}>
      {label}
    </button>
  );
}
