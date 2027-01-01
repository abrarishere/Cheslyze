import { useEffect, useRef } from "react";
import { playBrilliantMoveSound } from "../logic/chessAudio";

export default function BrilliantMoveEffect({
  playOnReplay,
  soundEnabled,
  soundVolume,
  soundFile,
  soundChoice,
}: {
  playOnReplay: boolean;
  soundEnabled: boolean;
  soundVolume: number;
  soundFile: string | null;
  soundChoice: string;
}) {
  const soundPlayed = useRef(false);

  useEffect(() => {
    if (!playOnReplay || soundPlayed.current) return;
    soundPlayed.current = true;
    playBrilliantMoveSound(
      soundEnabled,
      soundVolume / 100,
      soundFile,
      soundChoice,
    );
  }, [playOnReplay, soundChoice, soundEnabled, soundFile, soundVolume]);

  return (
    <span
      aria-hidden="true"
      className="brilliant-move-effect"
    >
      <span aria-hidden="true" className="brilliant-move-square" />
      <span aria-hidden="true" className="brilliant-move-symbol">
        !!
      </span>
      <span aria-hidden="true" className="brilliant-move-label">
        Brilliant!
      </span>
    </span>
  );
}
