"use client";

import { useId } from "react";

export type ChoiceOption = { id: string; label: string };

// A fieldset of radio buttons or checkboxes. Selection is a list of ids; for
// radios it holds one id. Choices always show their text, never colour alone.
export default function ChoiceGroup({
  legend,
  name,
  options,
  selected,
  onChange,
  type,
  hint,
  compact = false,
}: {
  legend: string;
  name: string;
  options: ChoiceOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  type: "radio" | "checkbox";
  hint?: string;
  compact?: boolean;
}) {
  const hintId = useId();
  return (
    <fieldset className="choice-group" aria-describedby={hint ? hintId : undefined}>
      <legend>{legend}</legend>
      {hint ? (
        <p id={hintId} className="hint">
          {hint}
        </p>
      ) : null}
      <div className={compact ? "choices compact" : "choices"}>
        {options.map((option) => {
          const checked = selected.includes(option.id);
          return (
            <label key={option.id} className="choice">
              <input
                type={type}
                name={name}
                value={option.id}
                checked={checked}
                onChange={() => {
                  if (type === "radio") {
                    onChange([option.id]);
                  } else {
                    onChange(
                      checked
                        ? selected.filter((id) => id !== option.id)
                        : [...selected, option.id],
                    );
                  }
                }}
              />
              <span>{option.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
