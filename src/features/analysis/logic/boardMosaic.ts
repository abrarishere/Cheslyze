import type { CSSProperties } from "react";
import type { Square } from "chess.js";

export function boardMosaicBackgroundStyle(
  image: string,
  square: Square,
): CSSProperties {
  const file = square.charCodeAt(0) - "a".charCodeAt(0);
  const rank = Number(square[1]);

  return {
    backgroundImage: `url("${image}")`,
    backgroundSize: "800% 800%",
    backgroundPosition: `${(file / 7) * 100}% ${((8 - rank) / 7) * 100}%`,
  };
}
