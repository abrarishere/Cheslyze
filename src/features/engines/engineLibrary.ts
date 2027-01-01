export type UciOptionSpec = {
  name: string;
  kind: "check" | "spin" | "combo" | "button" | "string" | "filename";
  defaultValue: string | null;
  min: number | null;
  max: number | null;
  choices: string[];
};

export type UciOptionValue = {
  name: string;
  value: string;
};

const UCI_OPTION_KINDS = [
  "check",
  "spin",
  "combo",
  "button",
  "string",
  "filename",
] as const;

export type EngineProfile = {
  id: string;
  name: string;
  executablePath: string;
  threads: number;
  hashMb: number;
  analysisPreferences: EngineAnalysisPreferences;
  uciOptions: UciOptionSpec[];
  optionValues: Record<string, string>;
};

export type EngineLibrary = {
  profiles: EngineProfile[];
  selectedProfileId: string | null;
  comparisonProfileId: string | null;
  additionalProfileIds: string[];
  maxActiveEngines: number;
  analysisPreferences: EngineAnalysisPreferences;
  threads: number;
  hashMb: number;
};

export type EngineAnalysisPreferences = {
  depth: number;
  multiPv: number;
  searchMode: "depth" | "time" | "nodes" | "infinite";
  timeLimitMs: number;
  nodeLimit: number;
};

const DEFAULT_ANALYSIS_PREFERENCES: EngineAnalysisPreferences = {
  depth: 18,
  multiPv: 2,
  searchMode: "depth",
  timeLimitMs: 5000,
  nodeLimit: 1_000_000,
};

export const MAX_ACTIVE_ENGINE_LIMIT = 255;
const STORAGE_KEY = "chess-engine-library";
export const ENGINE_LIBRARY_CHANGED_EVENT = "chess-engine-library-changed";

export const EMPTY_ENGINE_LIBRARY: EngineLibrary = {
  profiles: [],
  selectedProfileId: null,
  comparisonProfileId: null,
  additionalProfileIds: [],
  maxActiveEngines: 2,
  analysisPreferences: DEFAULT_ANALYSIS_PREFERENCES,
  threads: 1,
  hashMb: 64,
};

export function loadEngineLibrary(): EngineLibrary {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeEngineLibrary(JSON.parse(raw)) : EMPTY_ENGINE_LIBRARY;
  } catch {
    return EMPTY_ENGINE_LIBRARY;
  }
}

export function saveEngineLibrary(library: EngineLibrary) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
  window.dispatchEvent(new Event(ENGINE_LIBRARY_CHANGED_EVENT));
}

export function normalizeEngineLibrary(value: unknown): EngineLibrary {
  if (!isRecord(value) || !Array.isArray(value.profiles)) {
    return EMPTY_ENGINE_LIBRARY;
  }

  const threads = boundedInteger(value.threads, 1, 64, EMPTY_ENGINE_LIBRARY.threads);
  const hashMb = boundedInteger(value.hashMb, 16, 4096, EMPTY_ENGINE_LIBRARY.hashMb);
  const analysisPreferences = normalizeAnalysisPreferences(
    value.analysisPreferences,
  );
  const profiles: EngineProfile[] = [];
  const ids = new Set<string>();
  for (const candidate of value.profiles) {
    if (!isRecord(candidate)) continue;
    const id = nonEmptyString(candidate.id, 100);
    const name = nonEmptyString(candidate.name, 100);
    const executablePath = nonEmptyString(candidate.executablePath, 2048);
    if (!id || !name || !executablePath || ids.has(id)) continue;
    ids.add(id);
    const uciOptions = normalizeUciOptions(candidate.uciOptions);
    profiles.push({
      id,
      name,
      executablePath,
      threads: boundedInteger(candidate.threads, 1, 64, threads),
      hashMb: boundedInteger(candidate.hashMb, 16, 4096, hashMb),
      analysisPreferences: normalizeAnalysisPreferences(
        candidate.analysisPreferences,
        analysisPreferences,
      ),
      uciOptions,
      optionValues: normalizeOptionValues(candidate.optionValues, uciOptions),
    });
  }

  const selectedProfileId =
    typeof value.selectedProfileId === "string" &&
    profiles.some((profile) => profile.id === value.selectedProfileId)
      ? value.selectedProfileId
      : (profiles[0]?.id ?? null);
  const comparisonProfileId =
    typeof value.comparisonProfileId === "string" &&
    profiles.some(
      (profile) =>
        profile.id === value.comparisonProfileId &&
        profile.id !== selectedProfileId,
    )
      ? value.comparisonProfileId
      : null;
  const maxActiveEngines = boundedInteger(
    value.maxActiveEngines,
    1,
    MAX_ACTIVE_ENGINE_LIMIT,
    2,
  );
  const configuredAdditionalIds = Array.isArray(value.additionalProfileIds)
    ? value.additionalProfileIds
    : [];
  const usedProfileIds = new Set(
    [selectedProfileId, comparisonProfileId].filter(
      (id): id is string => id !== null,
    ),
  );
  const additionalProfileIds: string[] = [];
  for (const id of configuredAdditionalIds) {
    if (
        typeof id === "string" &&
        profiles.some((profile) => profile.id === id) &&
        !usedProfileIds.has(id) &&
        additionalProfileIds.length < MAX_ACTIVE_ENGINE_LIMIT - 2
    ) {
      usedProfileIds.add(id);
      additionalProfileIds.push(id);
    }
  }
  return {
    profiles,
    selectedProfileId,
    comparisonProfileId,
    additionalProfileIds,
    maxActiveEngines,
    analysisPreferences,
    threads,
    hashMb,
  };
}

export function getProfileUciOptionValues(
  profile: EngineProfile,
): UciOptionValue[] {
  const reserved = new Set(["threads", "hash", "multipv", "syzygypath"]);
  return profile.uciOptions
    .filter(
      (option) =>
        option.kind !== "button" &&
        !reserved.has(option.name.toLocaleLowerCase()),
    )
    .flatMap((option) => {
      const value = profile.optionValues[option.name] ?? option.defaultValue;
      return value === null || value === undefined
        ? []
        : [{ name: option.name, value }];
    });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length > 0 && normalized.length <= maxLength
    ? normalized
    : null;
}

function boundedInteger(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" &&
      Number.isInteger(value) &&
      value >= min &&
      value <= max
    ? value
    : fallback;
}

function normalizeAnalysisPreferences(
  value: unknown,
  fallback: EngineAnalysisPreferences = DEFAULT_ANALYSIS_PREFERENCES,
): EngineAnalysisPreferences {
  if (!isRecord(value)) return fallback;
  const searchMode =
    value.searchMode === "depth" ||
    value.searchMode === "time" ||
    value.searchMode === "nodes" ||
    value.searchMode === "infinite"
      ? value.searchMode
      : fallback.searchMode;
  return {
    depth: boundedInteger(value.depth, 1, 255, fallback.depth),
    multiPv: boundedInteger(
      value.multiPv,
      1,
      255,
      fallback.multiPv,
    ),
    searchMode,
    timeLimitMs: boundedInteger(
      value.timeLimitMs,
      1,
      65535,
      fallback.timeLimitMs,
    ),
    nodeLimit: boundedInteger(
      value.nodeLimit,
      1,
      Number.MAX_SAFE_INTEGER,
      fallback.nodeLimit,
    ),
  };
}

function normalizeUciOptions(value: unknown): UciOptionSpec[] {
  if (!Array.isArray(value)) return [];
  const options: UciOptionSpec[] = [];
  const names = new Set<string>();
  for (const candidate of value) {
    if (!isRecord(candidate)) continue;
    const name = nonEmptyString(candidate.name, 128);
    const kind = candidate.kind;
    if (!name || names.has(name) || !isUciOptionKind(kind)) {
      continue;
    }

    const min = nullableInteger(candidate.min);
    const max = nullableInteger(candidate.max);
    if (kind === "spin" && (min === null || max === null || min > max)) continue;
    const choices = Array.isArray(candidate.choices)
      ? candidate.choices
          .slice(0, 256)
          .filter(
            (choice): choice is string =>
              typeof choice === "string" &&
              choice.length <= 256 &&
              !choice.includes("\n") &&
              !choice.includes("\r"),
          )
      : [];
    const rawDefaultValue =
      typeof candidate.defaultValue === "string" &&
      candidate.defaultValue.length <= 1024 &&
      !candidate.defaultValue.includes("\n") &&
      !candidate.defaultValue.includes("\r")
        ? candidate.defaultValue
        : null;
    const option: UciOptionSpec = {
      name,
      kind,
      defaultValue: null,
      min,
      max,
      choices,
    };
    option.defaultValue =
      rawDefaultValue !== null && isOptionValueValid(option, rawDefaultValue)
        ? rawDefaultValue
        : null;
    options.push(option);
    names.add(name);
    if (options.length >= 256) break;
  }
  return options;
}

function normalizeOptionValues(
  value: unknown,
  options: UciOptionSpec[],
): Record<string, string> {
  if (!isRecord(value)) return {};
  const values: Record<string, string> = {};
  for (const option of options) {
    const candidate = value[option.name];
    if (
      typeof candidate !== "string" ||
      candidate.length > 1024 ||
      candidate.includes("\n") ||
      candidate.includes("\r")
    ) {
      continue;
    }
    if (!isOptionValueValid(option, candidate)) continue;
    values[option.name] = candidate;
  }
  return values;
}

function nullableInteger(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value)
    ? value
    : null;
}

function isUciOptionKind(value: unknown): value is UciOptionSpec["kind"] {
  return (
    typeof value === "string" &&
    UCI_OPTION_KINDS.some((kind) => kind === value)
  );
}

function isOptionValueValid(option: UciOptionSpec, value: string): boolean {
  if (option.kind === "check") return value === "true" || value === "false";
  if (option.kind === "spin") {
    const number = Number(value);
    return (
      Number.isSafeInteger(number) &&
      number >= (option.min ?? Number.MIN_SAFE_INTEGER) &&
      number <= (option.max ?? Number.MAX_SAFE_INTEGER)
    );
  }
  if (option.kind === "combo") return option.choices.includes(value);
  return option.kind !== "button";
}
