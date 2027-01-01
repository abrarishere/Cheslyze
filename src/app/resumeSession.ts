import type { PgnGameLocation } from "../features/analysis/logic/pgnLibrary";

const RESUME_SESSION_KEY = "cheslyze-resume-session";
const MAX_RESUME_PGN_CHARS = 1_500_000;

export type ResumeSessionSnapshot = {
  pgn: string;
  movePath: string[];
  savedWork: PgnGameLocation | null;
  isDirty: boolean;
  boardFlipped: boolean;
};

export function loadResumeSession(): ResumeSessionSnapshot | null {
  const raw = window.localStorage.getItem(RESUME_SESSION_KEY);
  if (raw === null) return null;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("The saved resume data is not valid JSON.");
  }

  if (
    !isRecord(value) ||
    typeof value.pgn !== "string" ||
    value.pgn.length > MAX_RESUME_PGN_CHARS ||
    !Array.isArray(value.movePath) ||
    !value.movePath.every((move): move is string => typeof move === "string") ||
    typeof value.isDirty !== "boolean" ||
    typeof value.boardFlipped !== "boolean" ||
    !(value.savedWork === null || isPgnGameLocation(value.savedWork))
  ) {
    throw new Error("The saved resume data has an invalid format.");
  }

  return {
    pgn: value.pgn,
    movePath: value.movePath,
    savedWork: value.savedWork,
    isDirty: value.isDirty,
    boardFlipped: value.boardFlipped,
  };
}

export function saveResumeSession(snapshot: ResumeSessionSnapshot) {
  if (snapshot.pgn.length > MAX_RESUME_PGN_CHARS) {
    throw new Error("This game is too large to keep as a resume snapshot.");
  }

  window.localStorage.setItem(
    RESUME_SESSION_KEY,
    JSON.stringify(snapshot),
  );
}

function isPgnGameLocation(value: unknown): value is PgnGameLocation {
  return (
    isRecord(value) &&
    Number.isInteger(value.gameId) &&
    Number.isInteger(value.collectionId) &&
    typeof value.collectionName === "string" &&
    Number.isInteger(value.position) &&
    (value.indexWarning === null || typeof value.indexWarning === "string")
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
