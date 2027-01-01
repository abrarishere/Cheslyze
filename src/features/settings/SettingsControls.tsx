import type { ReactNode } from "react";
import PanelCard from "../../shared/ui/PanelCard";

export function SectionButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      title={label}
      className={[
        "flex h-10 w-full items-center justify-center gap-2.5 rounded-lg text-left text-sm font-medium transition sm:justify-start sm:px-3",
        active
          ? "bg-[var(--accent-engine-subtle)] text-[var(--accent-engine)] font-semibold"
          : "text-[var(--text-secondary)] hover:bg-white/[0.05] hover:text-[var(--text-main)]",
      ].join(" ")}
    >
      <span className={active ? "text-[var(--accent-engine)]" : "text-[var(--text-muted)]"}>
        {icon}
      </span>
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

export function RangeControl({
  label,
  value,
  min,
  max,
  step,
  valueLabel,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  valueLabel: string;
  onChange: (value: number) => void;
}) {
  return (
    <PanelCard as="label" className="block">
      <span className="mb-2 flex items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
        <span>{label}</span>
        <output className="font-mono text-[var(--accent-engine)]">
          {valueLabel}
        </output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[var(--bg-input)] accent-[var(--accent-engine)]"
      />
    </PanelCard>
  );
}

export function ToggleRow({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-[var(--text-main)]">
          {label}
        </div>
        <div className="text-xs text-[var(--text-muted)]">{desc}</div>
      </div>
      <ToggleSwitch checked={checked} onChange={onChange} ariaLabel={label} />
    </div>
  );
}

export function CheckboxRow({
  label,
  desc,
  checked,
  disabled,
  customSound,
  soundChoice,
  soundOptions,
  onImport,
  onClear,
  onSoundChoiceChange,
  onChange,
  onTest,
}: {
  label: string;
  desc: string;
  checked: boolean;
  disabled?: boolean;
  customSound: string | null;
  soundChoice: string;
  soundOptions: readonly { id: string; label: string }[];
  onImport: (file: File | undefined) => void;
  onClear: () => void;
  onSoundChoiceChange: (choice: string) => void;
  onChange: (checked: boolean) => void;
  onTest: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          className="size-3.5 rounded border-white/20 bg-[var(--bg-input)] text-[var(--accent-engine)] focus:ring-0 disabled:opacity-40"
        />
        <div className="min-w-0">
          <div className="text-xs font-medium text-[var(--text-main)]">
            {label}
          </div>
          <div className="text-[0.6875rem] text-[var(--text-muted)]">
            {customSound ? "Custom sound loaded" : desc}
          </div>
        </div>
      </label>
      <div className="flex shrink-0 items-center gap-1">
        {soundOptions.length > 1 && (
          <select
            aria-label={`Built-in ${label.toLowerCase()} sound`}
            title="Built-in sound used when no custom sound is loaded"
            value={soundChoice}
            onChange={(event) => onSoundChoiceChange(event.target.value)}
            className="h-7 max-w-24 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 text-[0.6875rem] text-[var(--text-secondary)] outline-none focus:border-[var(--accent-engine)]"
          >
            {soundOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        )}
        <label className="flex h-7 cursor-pointer items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[0.6875rem] text-[var(--text-secondary)] hover:border-[var(--accent-engine)] hover:text-[var(--accent-engine)]">
          {customSound ? "Change" : "Choose sound"}
          <input
            type="file"
            accept=".wav,.mp3,.ogg,audio/wav,audio/mpeg,audio/ogg"
            className="sr-only"
            onChange={(event) => {
              onImport(event.target.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
        </label>
        {customSound && (
          <button
            type="button"
            onClick={onClear}
            aria-label={`Use built-in ${label.toLowerCase()} sound`}
            className="h-7 rounded px-1.5 text-[0.6875rem] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
          >
            Built-in
          </button>
        )}
        <button
          type="button"
          disabled={disabled || !checked}
          onClick={onTest}
          aria-label={`Test ${label} sound`}
          className="h-7 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[0.6875rem] text-[var(--text-secondary)] transition hover:border-[var(--accent-engine)] hover:text-[var(--accent-engine)] disabled:opacity-30"
        >
          Test
        </button>
      </div>
    </div>
  );
}

export function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={[
        "relative h-6 w-11 shrink-0 rounded-full border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]",
        checked
          ? "border-[var(--accent-engine)] bg-[var(--accent-engine)]"
          : "border-white/20 bg-white/10",
      ].join(" ")}
    >
      <span
        aria-hidden="true"
        className={[
          "pointer-events-none absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-5" : "translate-x-0",
        ].join(" ")}
      />
    </button>
  );
}

export function ColorControl({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-w-0 items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
      <span className="truncate">{label}</span>
      <input
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        className="size-8 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0.5"
      />
    </label>
  );
}
