import type { CapturedPieces } from "../features/analysis/logic/capturedPieces";
import { formatGameClock, type EngineGame } from "../features/engines/engineGame";

type BoardPlayerGame = Pick<
  EngineGame,
  | "mode"
  | "playerColor"
  | "flipped"
  | "whiteName"
  | "blackName"
  | "whiteClockMilliseconds"
  | "blackClockMilliseconds"
>;

type BoardPlayerPresentationInput = {
  engineGame: BoardPlayerGame | null;
  boardFlipped: boolean;
  whiteName: string | null;
  blackName: string | null;
  whiteRating: string | null;
  blackRating: string | null;
  whiteClock: string | null;
  blackClock: string | null;
  capturedPieces: CapturedPieces;
  materialBalance: number;
};

export function getBoardPlayerPresentation({
  engineGame,
  boardFlipped,
  whiteName,
  blackName,
  whiteRating,
  blackRating,
  whiteClock,
  blackClock,
  capturedPieces,
  materialBalance,
}: BoardPlayerPresentationInput) {
  const topIsWhite = engineGame?.flipped ?? boardFlipped;
  const topSide: "White" | "Black" = topIsWhite ? "White" : "Black";
  const bottomSide: "White" | "Black" = topIsWhite ? "Black" : "White";
  const whitePlayer = engineGame
    ? engineGame.mode === "human"
      ? "Player 1"
      : engineGame.mode === "engineEngine"
        ? engineGame.whiteName ?? "Engine"
        : engineGame.playerColor === "w"
          ? "You"
          : "Engine"
    : whiteName ?? "White";
  const blackPlayer = engineGame
    ? engineGame.mode === "human"
      ? "Player 2"
      : engineGame.mode === "engineEngine"
        ? engineGame.blackName ?? "Engine"
        : engineGame.playerColor === "b"
          ? "You"
          : "Engine"
    : blackName ?? "Black";
  const whiteMaterialAdvantage = materialBalance > 0 ? materialBalance : null;
  const blackMaterialAdvantage = materialBalance < 0 ? -materialBalance : null;

  return {
    topIsWhite,
    topSide,
    bottomSide,
    topName: topIsWhite ? whitePlayer : blackPlayer,
    bottomName: topIsWhite ? blackPlayer : whitePlayer,
    topRating: engineGame ? null : topIsWhite ? whiteRating : blackRating,
    bottomRating: engineGame ? null : topIsWhite ? blackRating : whiteRating,
    topClock: engineGame
      ? formatGameClock(
          topIsWhite
            ? engineGame.whiteClockMilliseconds
            : engineGame.blackClockMilliseconds,
        )
      : topIsWhite
        ? whiteClock
        : blackClock,
    bottomClock: engineGame
      ? formatGameClock(
          topIsWhite
            ? engineGame.blackClockMilliseconds
            : engineGame.whiteClockMilliseconds,
        )
      : topIsWhite
        ? blackClock
        : whiteClock,
    topCaptured: engineGame
      ? []
      : topIsWhite
        ? capturedPieces.white
        : capturedPieces.black,
    bottomCaptured: engineGame
      ? []
      : topIsWhite
        ? capturedPieces.black
        : capturedPieces.white,
    topMaterialAdvantage: topIsWhite
      ? whiteMaterialAdvantage
      : blackMaterialAdvantage,
    bottomMaterialAdvantage: topIsWhite
      ? blackMaterialAdvantage
      : whiteMaterialAdvantage,
  };
}
