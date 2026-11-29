import { useId } from "react";
import SpokenText from "./guided/SpokenText.tsx";
import type { SpokenLine } from "./guided/spokenLine.ts";

interface TrayChoiceOption<T extends string> {
  value: T;
  /** Visible text, or a line whose symbols are spoken as words ("x = 4/3", "x equals 4 over 3"). */
  label: string | SpokenLine;
}

interface TrayChoiceProps<T extends string> {
  /** Visible name of the group, e.g. "Editing", or a line whose symbols are spoken as words ("a · b", "a dot b"). */
  legend: string | SpokenLine;
  options: readonly TrayChoiceOption<T>[];
  /** The selected option, or null while the reader hasn't picked one yet (a guess that must be made first). */
  value: T | null;
  onChange: (value: T) => void;
}

/**
 * A segmented choice for a board's tray: a fieldset of native radios, so arrow keys, screen readers and forms
 * all work without custom code. The selected option is shown by fill and weight, never by color alone.
 * Styles: .ms-choice in src/styles/components.css.
 */
export default function TrayChoice<T extends string>({ legend, options, value, onChange }: TrayChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="ms-choice">
      <legend className="ms-choice-legend">{typeof legend === "string" ? legend : <SpokenText line={legend} />}</legend>
      <div className="ms-choice-options">
        {options.map((option) => (
          <label key={option.value} className="ms-choice-option">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>{typeof option.label === "string" ? option.label : <SpokenText line={option.label} />}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
