import NumberInput from "../../shared/NumberInput";
import type { UciOptionSpec } from "./engineLibrary";

type Props = {
  threads: number;
  hashMb: number;
  options: UciOptionSpec[];
  values: Record<string, string>;
  onThreadsChange: (value: number) => void;
  onHashChange: (value: number) => void;
  onOptionChange: (name: string, value: string) => void;
};

const RESERVED_OPTIONS = new Set(["threads", "hash", "multipv", "syzygypath"]);

export default function EngineProfileOptions({
  threads,
  hashMb,
  options,
  values,
  onThreadsChange,
  onHashChange,
  onOptionChange,
}: Props) {
  const editableOptions = options.filter(
    (option) =>
      option.kind !== "button" &&
      !RESERVED_OPTIONS.has(option.name.toLocaleLowerCase()),
  );

  return (
    <section className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
      <div>
        <h4 className="text-[10px] font-semibold text-[var(--text-main)]">
          Engine options
        </h4>
        <p className="mt-0.5 ui-text-micro leading-relaxed text-[var(--text-muted)]">
          Reconnect the engine to apply changes.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[9px] font-medium text-[var(--text-secondary)]">
          Threads
          <NumberInput
            label="Profile engine threads"
            value={threads}
            min={1}
            max={64}
            onChange={onThreadsChange}
            className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
          />
        </label>
        <label className="text-[9px] font-medium text-[var(--text-secondary)]">
          Hash (MB)
          <NumberInput
            label="Profile engine hash in megabytes"
            value={hashMb}
            min={16}
            max={4096}
            step={16}
            onChange={onHashChange}
            className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
          />
        </label>
      </div>

      {editableOptions.length === 0 ? (
        <p className="ui-text-micro leading-relaxed text-[var(--text-muted)]">
          No editable options detected.
        </p>
      ) : (
        <details className="rounded-md border border-[var(--border-subtle)] px-2 py-1.5">
          <summary className="cursor-pointer text-[9px] font-medium text-[var(--text-secondary)]">
            Advanced UCI options ({editableOptions.length})
          </summary>
          <div className="mt-2 space-y-2">
            {editableOptions.map((option) => {
              const value =
                values[option.name] ??
                option.defaultValue ??
                (option.kind === "check" ? "false" : "");

              if (option.kind === "check") {
                return (
                  <label
                    key={option.name}
                    className="flex items-center gap-2 text-[9px] text-[var(--text-secondary)]"
                  >
                    <input
                      type="checkbox"
                      checked={value === "true"}
                      onChange={(event) =>
                        onOptionChange(
                          option.name,
                          event.currentTarget.checked ? "true" : "false",
                        )
                      }
                      className="accent-[var(--accent-engine)]"
                    />
                    {option.name}
                  </label>
                );
              }

              if (option.kind === "spin") {
                const numericValue = Number(value);
                const min = option.min ?? 0;
                const max = option.max ?? 100000;
                const normalizedValue =
                  value !== "" &&
                  Number.isInteger(numericValue) &&
                  numericValue >= min &&
                  numericValue <= max
                    ? numericValue
                    : min;
                return (
                  <label
                    key={option.name}
                    className="block text-[9px] font-medium text-[var(--text-secondary)]"
                  >
                    {option.name}
                    <NumberInput
                      label={option.name}
                      value={normalizedValue}
                      min={min}
                      max={max}
                      onChange={(next) =>
                        onOptionChange(option.name, String(next))
                      }
                      className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
                    />
                  </label>
                );
              }

              if (option.kind === "combo" && option.choices.length > 0) {
                return (
                  <label
                    key={option.name}
                    className="block text-[9px] font-medium text-[var(--text-secondary)]"
                  >
                    {option.name}
                    <select
                      aria-label={option.name}
                      value={option.choices.includes(value) ? value : option.choices[0]}
                      onChange={(event) =>
                        onOptionChange(option.name, event.currentTarget.value)
                      }
                      className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
                    >
                      {option.choices.map((choice) => (
                        <option key={choice} value={choice}>
                          {choice}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              }

              return (
                <label
                  key={option.name}
                  className="block text-[9px] font-medium text-[var(--text-secondary)]"
                >
                  {option.name}
                  <input
                    aria-label={option.name}
                    value={value}
                    maxLength={1024}
                    onChange={(event) =>
                      onOptionChange(option.name, event.currentTarget.value)
                    }
                    className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
                  />
                </label>
              );
            })}
          </div>
        </details>
      )}
    </section>
  );
}
