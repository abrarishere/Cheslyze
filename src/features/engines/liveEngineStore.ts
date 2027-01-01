import { useCallback, useSyncExternalStore } from "react";
import type { EngineAnalysisEvent, EngineBoardAnalysis } from "./types";

export type EngineSlot = "primary" | "comparison" | "additional";
type EngineStoreKey = "primary" | "comparison" | `additional:${string}`;

export type LiveEngineSnapshot = {
  engineId: string | null;
  fen: string;
  analysisLines: EngineAnalysisEvent[];
  boardAnalysis: EngineBoardAnalysis | null;
};

const EMPTY_SNAPSHOT: LiveEngineSnapshot = {
  engineId: null,
  fen: "",
  analysisLines: [],
  boardAnalysis: null,
};

const snapshots = new Map<EngineStoreKey, LiveEngineSnapshot>();
const listeners = new Map<EngineStoreKey, Set<() => void>>();

function getStoreKey(slot: EngineSlot, engineId?: string | null): EngineStoreKey {
  return slot === "additional"
    ? `additional:${engineId ?? "unselected"}`
    : slot;
}

export function getLiveEngineSnapshot(
  slot: EngineSlot,
  engineId?: string | null,
) {
  return snapshots.get(getStoreKey(slot, engineId)) ?? EMPTY_SNAPSHOT;
}

export function subscribeToLiveEngine(
  slot: EngineSlot,
  listener: () => void,
  engineId?: string | null,
) {
  const key = getStoreKey(slot, engineId);
  const slotListeners = listeners.get(key) ?? new Set();
  slotListeners.add(listener);
  listeners.set(key, slotListeners);
  return () => {
    slotListeners.delete(listener);
  };
}

export function publishLiveEngineSnapshot(
  slot: EngineSlot,
  snapshot: LiveEngineSnapshot,
  engineId?: string | null,
) {
  const key = getStoreKey(slot, engineId);
  const previous = snapshots.get(key) ?? EMPTY_SNAPSHOT;
  if (
    previous.engineId === snapshot.engineId &&
    previous.fen === snapshot.fen &&
    previous.analysisLines === snapshot.analysisLines &&
    previous.boardAnalysis === snapshot.boardAnalysis
  ) {
    return;
  }

  snapshots.set(key, snapshot);
  listeners.get(key)?.forEach((listener) => listener());
}

export function useLiveEngineSnapshot(
  slot: EngineSlot,
  engineId?: string | null,
) {
  const subscribe = useCallback(
    (listener: () => void) => subscribeToLiveEngine(slot, listener, engineId),
    [engineId, slot],
  );
  const getSnapshot = useCallback(
    () => getLiveEngineSnapshot(slot, engineId),
    [engineId, slot],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
