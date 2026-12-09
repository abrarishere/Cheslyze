export type EngineScore = {
  kind: "cp" | "mate";
  value: number;
};

export type EngineAnalysisEvent = {
  engineId: string;
  searchId: number;
  depth: number | null;
  nps?: number | null;
  multiPv: number | null;
  score: EngineScore | null;
  pv: string[];
  bestMove: string | null;
};

export type EngineDebugEvent = {
  engineId: string;
  operation: "engine" | "review";
  direction: "in" | "out";
  line: string;
};

export type EngineLogEntry = EngineDebugEvent & {
  receivedAt: number;
};

export type EnginePrincipalVariation = {
  multiPv: number;
  firstMove: string;
  score?: EngineScore | null;
};

export type EngineBoardAnalysis = {
  fen: string;
  searchId: number;
  sourceKey?: string;
  score: EngineScore | null;
  bestMove: string | null;
  principalVariations: EnginePrincipalVariation[];
  isSearching: boolean;
  depth?: number | null;
};
