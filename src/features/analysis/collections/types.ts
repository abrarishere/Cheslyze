import type { PgnHeaders } from "../logic/pgn";
import type { PositionTree } from "../logic/types";

export type CollectionSummary = {
  id: number;
  name: string;
  gameCount: number;
};

export type CollectionGame = {
  id: number;
  position: number;
  white: string;
  black: string;
  event: string;
  gameDate: string | null;
  result: string;
  opening: string | null;
  eco: string | null;
  timeControl: string | null;
  whiteElo: number | null;
  blackElo: number | null;
};

export type EditingGame = {
  game: CollectionGame;
  collectionId: number;
  headers: PgnHeaders;
  tree: PositionTree;
};

export type SelectedCollection = Pick<CollectionSummary, "id" | "name"> | null;
