type Option<Value extends string> = {
  value: Value;
  label: string;
  disabled?: boolean;
};

type Props<Value extends string> = {
  label: string;
  value: Value;
  options: readonly Option<Value>[];
  onChange: (value: Value) => void;
  className?: string;
  behavior?: "toggle" | "tabs";
};

export default function SegmentedControl<Value extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
  behavior = "toggle",
}: Props<Value>) {
  return (
    <div
      role={behavior === "tabs" ? "tablist" : "group"}
      aria-label={label}
      className={["ui-segmented-control", className].filter(Boolean).join(" ")}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role={behavior === "tabs" ? "tab" : undefined}
          aria-selected={
            behavior === "tabs" ? value === option.value : undefined
          }
          aria-pressed={
            behavior === "toggle" ? value === option.value : undefined
          }
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
          className={[
            "ui-segmented-control__item",
            value === option.value ? "is-selected" : "",
          ].join(" ")}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
