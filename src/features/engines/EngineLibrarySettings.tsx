import { useEffect, useState, type FormEvent } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen, Plus, Save, Trash2 } from "lucide-react";
import {
  loadEngineLibrary,
  MAX_ACTIVE_ENGINE_LIMIT,
  saveEngineLibrary,
  type EngineLibrary,
  type EngineProfile,
  type UciOptionSpec,
} from "./engineLibrary";
import NumberInput from "../../shared/NumberInput";
import EngineProfileOptions from "./EngineProfileOptions";

type UciEngineConfig = {
  name: string | null;
  options: UciOptionSpec[];
};

function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason);
}

export default function EngineLibrarySettings() {
  const [library, setLibrary] = useState<EngineLibrary>(loadEngineLibrary);
  const [profileName, setProfileName] = useState("");
  const [executablePath, setExecutablePath] = useState("");
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detectedOptions, setDetectedOptions] = useState<UciOptionSpec[]>([]);
  const [detectedPath, setDetectedPath] = useState<string | null>(null);
  const [probingOptions, setProbingOptions] = useState(false);
  const [profileThreads, setProfileThreads] = useState(1);
  const [profileHashMb, setProfileHashMb] = useState(64);
  const [profileOptionValues, setProfileOptionValues] =
    useState<Record<string, string>>({});

  const selectedProfile = library.profiles.find(
    (profile) => profile.id === library.selectedProfileId,
  );

  useEffect(() => {
    try {
      saveEngineLibrary(library);
    } catch (reason) {
      setError(`Could not save engine settings: ${errorMessage(reason)}`);
    }
  }, [library]);

  useEffect(() => {
    setProfileName(selectedProfile?.name ?? "");
    setExecutablePath(selectedProfile?.executablePath ?? "");
    setEditingProfileId(selectedProfile?.id ?? null);
    setProfileThreads(selectedProfile?.threads ?? library.threads);
    setProfileHashMb(selectedProfile?.hashMb ?? library.hashMb);
    setDetectedOptions(selectedProfile?.uciOptions ?? []);
    setDetectedPath(selectedProfile?.executablePath ?? null);
    setProfileOptionValues(selectedProfile?.optionValues ?? {});
  }, [selectedProfile]);

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = profileName.trim();
    const path = executablePath.trim();
    if (!name || !path) {
      setError("Enter an engine name and executable path.");
      return;
    }
    if (
      library.profiles.some(
        (profile) =>
          profile.id !== editingProfileId &&
          profile.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      setError("An engine profile with that name already exists.");
      return;
    }

    const id = editingProfileId ?? crypto.randomUUID();
    const previousProfile = library.profiles.find((profile) => profile.id === id);
    const uciOptions =
      detectedPath === path
        ? detectedOptions
        : previousProfile?.executablePath === path
          ? previousProfile.uciOptions
          : [];
    const validOptionNames = new Set(uciOptions.map((option) => option.name));
    const optionValues = Object.fromEntries(
      Object.entries(profileOptionValues).filter(([optionName]) =>
        validOptionNames.has(optionName),
      ),
    );
    const nextProfile: EngineProfile = {
      id,
      name,
      executablePath: path,
      threads: profileThreads,
      hashMb: profileHashMb,
      analysisPreferences:
        previousProfile?.analysisPreferences ?? library.analysisPreferences,
      uciOptions,
      optionValues,
    };
    setLibrary((current) => ({
      ...current,
      profiles: editingProfileId
        ? current.profiles.map((profile) =>
            profile.id === editingProfileId ? nextProfile : profile,
          )
        : [...current.profiles, nextProfile],
      selectedProfileId: id,
      comparisonProfileId:
        current.comparisonProfileId === id ? null : current.comparisonProfileId,
      additionalProfileIds: current.additionalProfileIds.filter(
        (profileId) => profileId !== id,
      ),
    }));
    setEditingProfileId(id);
    setError(null);
  }

  function selectProfile(id: string) {
    const profile = library.profiles.find((item) => item.id === id);
    setLibrary((current) => ({
      ...current,
      selectedProfileId: profile?.id ?? null,
      comparisonProfileId:
        current.comparisonProfileId === profile?.id
          ? null
          : current.comparisonProfileId,
      additionalProfileIds: current.additionalProfileIds.filter(
        (profileId) => profileId !== profile?.id,
      ),
    }));
    setEditingProfileId(profile?.id ?? null);
    setProfileName(profile?.name ?? "");
    setExecutablePath(profile?.executablePath ?? "");
    setProfileThreads(profile?.threads ?? library.threads);
    setProfileHashMb(profile?.hashMb ?? library.hashMb);
    setDetectedOptions(profile?.uciOptions ?? []);
    setDetectedPath(profile?.executablePath ?? null);
    setProfileOptionValues(profile?.optionValues ?? {});
    setError(null);
  }

  function createProfile() {
    setLibrary((current) => ({
      ...current,
      selectedProfileId: null,
      comparisonProfileId: null,
    }));
    setEditingProfileId(null);
    setProfileName("");
    setExecutablePath("");
    setProfileThreads(library.threads);
    setProfileHashMb(library.hashMb);
    setDetectedOptions([]);
    setDetectedPath(null);
    setProfileOptionValues({});
    setError(null);
  }

  function removeProfile() {
    if (!editingProfileId) return;
    const profiles = library.profiles.filter(
      (profile) => profile.id !== editingProfileId,
    );
    setLibrary({
      ...library,
      profiles,
      selectedProfileId: profiles[0]?.id ?? null,
      additionalProfileIds: library.additionalProfileIds.filter(
        (profileId) =>
          profileId !== editingProfileId && profileId !== profiles[0]?.id,
      ),
      comparisonProfileId:
        library.comparisonProfileId === editingProfileId ||
        library.comparisonProfileId === profiles[0]?.id
          ? null
          : library.comparisonProfileId,
    });
    setEditingProfileId(null);
    setProfileName("");
    setExecutablePath("");
    setDetectedOptions([]);
    setDetectedPath(null);
    setProfileOptionValues({});
    setError(null);
  }

  async function chooseExecutable() {
    if (!isTauri()) {
      setError("Choose local engine executables in the desktop app.");
      return;
    }
    try {
      const path = await open({
        multiple: false,
        filters: [{ name: "UCI engine executable", extensions: ["exe"] }],
      });
      if (typeof path === "string") {
        setExecutablePath(path);
        setDetectedPath(null);
        setDetectedOptions([]);
        setProfileOptionValues({});
        setError(null);
      }
    } catch (reason) {
      setError(`Could not choose an engine executable: ${errorMessage(reason)}`);
    }
  }

  async function readEngineOptions() {
    const path = executablePath.trim();
    if (!isTauri()) {
      setError("Read UCI engine options in the desktop app.");
      return;
    }
    if (!path) {
      setError("Choose an engine executable before reading its options.");
      return;
    }

    setProbingOptions(true);
    setError(null);
    try {
      const config = await invoke<UciEngineConfig>("engine_probe_config", {
        executablePath: path,
      });
      setDetectedOptions(config.options);
      setDetectedPath(path);
      setProfileOptionValues((current) =>
        Object.fromEntries(
          config.options.flatMap((option) => {
            const value =
              current[option.name] ??
              option.defaultValue ??
              (option.kind === "check" ? "false" : undefined);
            return value === undefined ? [] : [[option.name, value]];
          }),
        ),
      );
      if (!profileName.trim() && config.name) setProfileName(config.name);
    } catch (reason) {
      setError(`Could not read UCI engine options: ${errorMessage(reason)}`);
    } finally {
      setProbingOptions(false);
    }
  }

  return (
    <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
      <div>
        <h4 className="text-[11px] font-semibold text-[var(--text-main)]">
          Local UCI engines
        </h4>
        <p className="mt-1 text-[9px] leading-relaxed text-[var(--text-muted)]">
          Any UCI engine; profiles stay on this device.
        </p>
      </div>

      <div className="flex items-center gap-2">
        <label className="min-w-0 flex-1 text-[9px] font-medium text-[var(--text-secondary)]">
          Engine 1
          <select
            aria-label="Engine 1 profile"
            value={library.selectedProfileId ?? ""}
            onChange={(event) => selectProfile(event.target.value)}
            className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
          >
            <option value="">Choose an engine</option>
            {library.profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={createProfile}
          aria-label="Add engine profile"
          className="mt-4 grid size-8 shrink-0 place-items-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          <Plus size={13} />
        </button>
      </div>

      <form onSubmit={saveProfile} className="space-y-2">
        <label className="block text-[9px] font-medium text-[var(--text-secondary)]">
          Engine name
          <input
            value={profileName}
            onChange={(event) => setProfileName(event.target.value)}
            placeholder="My UCI engine"
            className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
          />
        </label>
        <label className="block text-[9px] font-medium text-[var(--text-secondary)]">
          Executable path
          <div className="mt-1 flex gap-2">
            <input
              value={executablePath}
              onChange={(event) => {
                const path = event.target.value;
                setExecutablePath(path);
                if (path.trim() !== detectedPath) {
                  setDetectedPath(null);
                  setDetectedOptions([]);
                  setProfileOptionValues({});
                }
              }}
              placeholder="C:\\Engines\\engine.exe"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              className="h-8 min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 font-mono text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
            />
            <button
              type="button"
              onClick={() => void chooseExecutable()}
              aria-label="Browse for engine executable"
              className="grid size-8 shrink-0 place-items-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <FolderOpen size={13} />
            </button>
          </div>
        </label>
        <button
          type="button"
          onClick={() => void readEngineOptions()}
          disabled={probingOptions || !executablePath.trim()}
          className="flex h-8 items-center justify-center rounded-md border border-[var(--border-subtle)] px-2.5 text-[9px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {probingOptions ? "Reading UCI options…" : "Read UCI options"}
        </button>
        {detectedPath === executablePath.trim() && detectedOptions.length > 0 && (
          <p role="status" className="ui-text-micro text-[var(--text-muted)]">
            Detected {detectedOptions.length} options
            {detectedOptions.some((option) => option.kind !== "button")
              ? " for this engine."
              : "; no editable options were advertised."}
          </p>
        )}
        {detectedPath === executablePath.trim() && detectedOptions.length === 0 && (
          <p role="status" className="ui-text-micro text-[var(--text-muted)]">
            This engine did not advertise editable UCI options.
          </p>
        )}
        {detectedPath && detectedPath !== executablePath.trim() && (
          <p className="ui-text-micro text-[var(--text-muted)]">
            Read the options again after changing the executable.
          </p>
        )}
        <EngineProfileOptions
          threads={profileThreads}
          hashMb={profileHashMb}
          options={
            detectedPath === executablePath.trim() ? detectedOptions : []
          }
          values={profileOptionValues}
          onThreadsChange={setProfileThreads}
          onHashChange={setProfileHashMb}
          onOptionChange={(name, value) =>
            setProfileOptionValues((current) => ({
              ...current,
              [name]: value,
            }))
          }
        />
        <div className="flex flex-wrap justify-end gap-2">
          {editingProfileId && (
            <button
              type="button"
              onClick={removeProfile}
              className="flex h-8 items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2 text-[9px] text-[var(--text-secondary)] hover:border-[var(--accent-danger)]/40 hover:text-[var(--accent-danger)]"
            >
              <Trash2 size={12} />
              Remove
            </button>
          )}
          <button
            type="submit"
            className="flex h-8 items-center gap-1 rounded-md border border-[var(--accent-engine)] bg-[var(--accent-engine-subtle)] px-2.5 text-[9px] font-semibold text-[var(--accent-engine)] hover:bg-[var(--accent-engine)]/20"
          >
            <Save size={12} />
            {editingProfileId ? "Save changes" : "Save profile"}
          </button>
        </div>
      </form>

      <section className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
        <h4 className="text-[10px] font-semibold text-[var(--text-main)]">
          Engine resource defaults
        </h4>
        <div className="grid grid-cols-2 gap-2">
        <label className="text-[9px] font-medium text-[var(--text-secondary)]">
          Threads
          <NumberInput
            label="Default threads for new profiles"
            value={library.threads}
            min={1}
            max={64}
            onChange={(threads) =>
              setLibrary((current) => ({ ...current, threads }))
            }
            className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
          />
        </label>
        <label className="text-[9px] font-medium text-[var(--text-secondary)]">
          Hash (MB)
          <NumberInput
            label="Default engine hash for new profiles in megabytes"
            value={library.hashMb}
            min={16}
            max={4096}
            step={16}
            onChange={(hashMb) =>
              setLibrary((current) => ({ ...current, hashMb }))
            }
            className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
          />
        </label>
        </div>
        <label className="block text-[9px] font-medium text-[var(--text-secondary)]">
          Maximum active engines
          <NumberInput
            label="Maximum number of active engine processes"
            value={library.maxActiveEngines}
            min={1}
            max={MAX_ACTIVE_ENGINE_LIMIT}
            onChange={(maxActiveEngines) =>
              setLibrary((current) => ({
                ...current,
                maxActiveEngines,
              }))
            }
            className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
          />
          <span className="mt-1 block ui-text-micro leading-relaxed text-[var(--text-muted)]">
            Up to {MAX_ACTIVE_ENGINE_LIMIT} sessions can be configured.
            Higher limits can exhaust system resources. Lowering this limit
            does not stop engines that are already running.
          </span>
        </label>
      </section>

      {error && (
        <p role="alert" className="text-[9px] leading-relaxed text-[var(--accent-danger)]">
          {error}
        </p>
      )}
    </section>
  );
}
