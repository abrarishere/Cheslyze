import { useEffect, useState } from "react";
import NumberInput from "../../shared/NumberInput";
import {
  createCustomTimeControl,
  type GameMode,
  type TimeControl,
} from "./engineGameTypes";
import type { UciOptionSpec, UciOptionValue } from "./engineLibrary";

type Props = {
  connected: boolean;
  comparisonConnected: boolean;
  primaryEngineName: string;
  comparisonEngineName: string | null;
  defaultSearchMode: "depth" | "nodes";
  defaultNodeLimit: number;
  strengthOptions: Array<{ spec: UciOptionSpec; value: string }>;
  primaryIsWhite: boolean;
  onPrimaryIsWhiteChange: (primaryIsWhite: boolean) => void;
  gameActive: boolean;
  preferredSide: "w" | "b" | null;
  onEndGame: () => void;
  onStartGame?: (
    mode: GameMode,
    playerColor: "w" | "b",
    timeControl: TimeControl,
    engineDepthLimit: number | null,
    engineNodeLimit: number | null,
    strengthOptions: UciOptionValue[],
    whiteName?: string,
    blackName?: string,
  ) => void;
};

export default function EngineGameControls({
  connected,
  comparisonConnected,
  primaryEngineName,
  comparisonEngineName,
  defaultSearchMode,
  defaultNodeLimit,
  strengthOptions,
  primaryIsWhite,
  onPrimaryIsWhiteChange,
  gameActive,
  preferredSide,
  onEndGame,
  onStartGame,
}: Props) {
  const [selectedGameMode, setSelectedGameMode] = useState<GameMode>("engine");
  const [gameSide, setGameSide] = useState<"w" | "b">("w");
  const [clockPreset, setClockPreset] = useState("custom");
  const [engineLimitMode, setEngineLimitMode] =
    useState<"depth" | "nodes">(defaultSearchMode);
  const [engineDepthLimit, setEngineDepthLimit] = useState(12);
  const [engineNodeLimit, setEngineNodeLimit] = useState(defaultNodeLimit);
  const [gameStrengthOptions, setGameStrengthOptions] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      strengthOptions.map(({ spec, value }) => [spec.name, value]),
    ),
  );
  const [customMinutes, setCustomMinutes] = useState(10);
  const [customSeconds, setCustomSeconds] = useState(0);
  const [customIncrement, setCustomIncrement] = useState(5);

  useEffect(() => {
    if (!gameActive) setGameSide(preferredSide ?? "w");
  }, [gameActive, preferredSide]);

  useEffect(() => {
    setGameStrengthOptions(
      Object.fromEntries(
        strengthOptions.map(({ spec, value }) => [spec.name, value]),
      ),
    );
  }, [strengthOptions]);

  useEffect(() => {
    setEngineNodeLimit(defaultNodeLimit);
  }, [defaultNodeLimit]);

  useEffect(() => {
    setEngineLimitMode(defaultSearchMode);
  }, [defaultSearchMode]);

  function startGame() {
    if (!onStartGame) return;
    const timeControl =
      clockPreset === "none"
        ? { initialMilliseconds: null, incrementMilliseconds: 0 }
        : createCustomTimeControl(
            customMinutes,
            customSeconds,
            customIncrement,
          );
    if (timeControl) {
      const selectedStrengthOptions = strengthOptions.flatMap(({ spec }) => {
        const value = gameStrengthOptions[spec.name];
        return value === undefined ? [] : [{ name: spec.name, value }];
      });
      onStartGame(
        selectedGameMode,
        gameSide,
        timeControl,
        selectedGameMode === "engine" && engineLimitMode === "depth"
          ? engineDepthLimit
          : null,
        selectedGameMode === "engine" && engineLimitMode === "nodes"
          ? engineNodeLimit
          : null,
        selectedGameMode === "engine" ? selectedStrengthOptions : [],
        selectedGameMode === "engineEngine"
          ? primaryIsWhite
            ? primaryEngineName
            : comparisonEngineName ?? "Second engine"
          : undefined,
        selectedGameMode === "engineEngine"
          ? primaryIsWhite
            ? comparisonEngineName ?? "Second engine"
            : primaryEngineName
          : undefined,
      );
    }
  }

  const invalidCustomClock =
    clockPreset === "custom" &&
    !createCustomTimeControl(customMinutes, customSeconds, customIncrement);

  return (
    <section className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card-subtle)] p-3">
      <h3 className="text-[10px] font-semibold text-[var(--text-main)]">
        Play from this position
      </h3>
      <label className="block text-[9px] text-[var(--text-secondary)]">
        Game mode
        <select
          aria-label="Game mode"
          value={selectedGameMode}
          disabled={gameActive}
          onChange={(event) => setSelectedGameMode(event.target.value as GameMode)}
          className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
        >
          <option value="human">Player vs player (local)</option>
          <option value="engine">Player vs engine</option>
          <option value="engineEngine">Engine vs engine</option>
        </select>
      </label>
      {selectedGameMode === "engineEngine" && (
        <div className="space-y-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
          <label className="block text-[9px] text-[var(--text-secondary)]">
            White engine
            <select
              aria-label="White engine"
              value={primaryIsWhite ? "primary" : "comparison"}
              disabled={gameActive}
              onChange={(event) =>
                onPrimaryIsWhiteChange(event.target.value === "primary")
              }
              className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
            >
              <option value="primary">{primaryEngineName}</option>
              <option value="comparison">
                {comparisonEngineName ?? "Second engine"}
              </option>
            </select>
          </label>
          <p className="text-[9px] text-[var(--text-muted)]">
            Black: {primaryIsWhite
              ? comparisonEngineName ?? "Second engine"
              : primaryEngineName}
          </p>
        </div>
      )}
      <label className="block text-[9px] text-[var(--text-secondary)]">
        Your side / board view
        <select
          aria-label="Your side for game"
          value={gameSide}
          disabled={gameActive}
          onChange={(event) => setGameSide(event.target.value as "w" | "b")}
          className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
        >
          <option value="w">White</option>
          <option value="b">Black</option>
        </select>
      </label>
      {selectedGameMode === "engine" && (
        <div className="space-y-1.5">
          <label className="block text-[9px] text-[var(--text-secondary)]">
            Engine search limit
            <select
              aria-label="Engine game search limit"
              value={engineLimitMode}
              disabled={gameActive}
              onChange={(event) =>
                setEngineLimitMode(event.target.value as "depth" | "nodes")
              }
              className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
            >
              <option value="depth">Depth</option>
              <option value="nodes">Nodes</option>
            </select>
          </label>
          {engineLimitMode === "depth" ? (
            <label className="block text-[9px] text-[var(--text-secondary)]">
              Engine depth (1–64)
              <NumberInput
                label="Engine game depth"
                value={engineDepthLimit}
                min={1}
                max={64}
                disabled={gameActive}
                onChange={setEngineDepthLimit}
                className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
              />
            </label>
          ) : (
            <label className="block text-[9px] text-[var(--text-secondary)]">
              Nodes per move
              <NumberInput
                label="Engine game node limit"
                value={engineNodeLimit}
                min={1}
                max={Number.MAX_SAFE_INTEGER}
                disabled={gameActive}
                onChange={setEngineNodeLimit}
                className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
              />
            </label>
          )}
          {strengthOptions.length > 0 && (
            <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
              <p className="text-[9px] font-medium text-[var(--text-secondary)]">
                Engine strength
              </p>
              {strengthOptions.map(({ spec }) => {
                const value =
                  gameStrengthOptions[spec.name] ?? spec.defaultValue ?? "";
                if (spec.kind === "check") {
                  return (
                    <label
                      key={spec.name}
                      className="flex items-center gap-2 text-[9px] text-[var(--text-secondary)]"
                    >
                      <input
                        type="checkbox"
                        aria-label={spec.name}
                        checked={value === "true"}
                        disabled={gameActive}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setGameStrengthOptions((current) => ({
                            ...current,
                            [spec.name]: checked ? "true" : "false",
                          }));
                        }}
                        className="accent-[var(--accent-engine)]"
                      />
                      {spec.name}
                    </label>
                  );
                }
                if (spec.kind === "spin") {
                  const min = spec.min ?? 0;
                  const max = spec.max ?? 100;
                  const numericValue = Number(value);
                  const safeValue =
                    Number.isInteger(numericValue) &&
                    numericValue >= min &&
                    numericValue <= max
                      ? numericValue
                      : min;
                  return (
                    <label
                      key={spec.name}
                      className="block text-[9px] text-[var(--text-secondary)]"
                    >
                      {spec.name} ({min}–{max})
                      <NumberInput
                        label={`Game ${spec.name}`}
                        value={safeValue}
                        min={min}
                        max={max}
                        disabled={gameActive}
                        onChange={(next) =>
                          setGameStrengthOptions((current) => ({
                            ...current,
                            [spec.name]: String(next),
                          }))
                        }
                        className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
                      />
                    </label>
                  );
                }
                if (spec.kind === "combo" && spec.choices.length > 0) {
                  return (
                    <label
                      key={spec.name}
                      className="block text-[9px] text-[var(--text-secondary)]"
                    >
                      {spec.name}
                      <select
                        aria-label={spec.name}
                        value={spec.choices.includes(value) ? value : spec.choices[0]}
                        disabled={gameActive}
                        onChange={(event) => {
                          const selectedValue = event.currentTarget.value;
                          setGameStrengthOptions((current) => ({
                            ...current,
                            [spec.name]: selectedValue,
                          }));
                        }}
                        className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
                      >
                        {spec.choices.map((choice) => (
                          <option key={choice} value={choice}>
                            {choice}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }
                return null;
              })}
            </div>
          )}
        </div>
      )}
      <label className="block text-[9px] text-[var(--text-secondary)]">
        Time control
        <select
          aria-label="Game time control"
          value={clockPreset}
          disabled={gameActive}
          onChange={(event) => setClockPreset(event.target.value)}
          className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
        >
          <option value="none">No clock</option>
          <option value="custom">Custom</option>
        </select>
      </label>
      {clockPreset === "custom" && (
        <div className="grid grid-cols-3 gap-2">
          <label className="text-[9px] text-[var(--text-secondary)]">
            Minutes (0–180)
            <NumberInput
              label="Custom game minutes"
              value={customMinutes}
              min={0}
              max={180}
              disabled={gameActive}
              onChange={setCustomMinutes}
              className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
            />
          </label>
          <label className="text-[9px] text-[var(--text-secondary)]">
            Seconds (0–59)
            <NumberInput
              label="Custom game seconds"
              value={customSeconds}
              min={0}
              max={59}
              disabled={gameActive}
              onChange={setCustomSeconds}
              className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
            />
          </label>
          <label className="text-[9px] text-[var(--text-secondary)]">
            Increment sec (0–60)
            <NumberInput
              label="Custom game increment"
              value={customIncrement}
              min={0}
              max={60}
              disabled={gameActive}
              onChange={setCustomIncrement}
              className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
            />
          </label>
        </div>
      )}
      {gameActive ? (
        <div className="space-y-2">
          <p role="status" className="text-center text-[9px] text-[var(--text-muted)]">
            Moves are added to the move list automatically.
          </p>
          <button
            type="button"
            onClick={onEndGame}
            className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[10px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
          >
            End game
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={startGame}
          disabled={
            !onStartGame ||
            (selectedGameMode !== "human" && !connected) ||
            (selectedGameMode === "engineEngine" && !comparisonConnected) ||
            (clockPreset === "custom" && invalidCustomClock)
          }
          className="h-8 w-full rounded-md border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] text-[10px] font-semibold text-[var(--accent-engine)] hover:bg-[var(--accent-engine)]/20 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Start game
        </button>
      )}
      {selectedGameMode !== "human" && !connected && (
        <p className="text-[9px] text-[var(--text-muted)]">
          Start the required engine session first.
        </p>
      )}
      {selectedGameMode === "engineEngine" && !comparisonConnected && (
        <p className="text-[9px] text-[var(--text-muted)]">
          Start both engines before launching engine vs engine.
        </p>
      )}
    </section>
  );
}
