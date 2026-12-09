import { useEffect, useState } from "react";

type Props = {
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  label: string;
  className: string;
  onChange: (value: number) => void;
};

export function normalizeNumberInput(
  input: string,
  min: number,
  max: number,
  step = 1,
) {
  const parsed = input.trim() === "" ? Number.NaN : Number(input);
  const bounded = Number.isFinite(parsed)
    ? Math.max(min, Math.min(max, parsed))
    : min;
  const stepped = min + Math.round((bounded - min) / step) * step;
  return Math.max(min, Math.min(max, stepped));
}

export default function NumberInput({
  value,
  min,
  max,
  step = 1,
  disabled = false,
  label,
  className,
  onChange,
}: Props) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  function commit() {
    const next = normalizeNumberInput(draft, min, max, step);
    setDraft(String(next));
    onChange(next);
  }

  return (
    <input
      type="number"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={draft}
      disabled={disabled}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}
