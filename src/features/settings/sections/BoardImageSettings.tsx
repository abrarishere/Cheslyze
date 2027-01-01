import { Upload, X } from "lucide-react";
import type { Square } from "chess.js";
import { boardMosaicBackgroundStyle } from "../../analysis/logic/boardMosaic";
import type { BoardSquareColor } from "../settingsModel";

type Props = {
  boardTextures: Record<BoardSquareColor, string | null>;
  boardMosaics: Record<BoardSquareColor, string | null>;
  onImportTexture: (
    color: BoardSquareColor,
    file: File | undefined,
  ) => Promise<void>;
  onClearTexture: (color: BoardSquareColor) => Promise<void>;
  onImportMosaic: (
    color: BoardSquareColor,
    file: File | undefined,
  ) => Promise<void>;
  onClearMosaic: (color: BoardSquareColor) => Promise<void>;
};

const COLORS: Array<{ id: BoardSquareColor; label: string }> = [
  { id: "light", label: "Light squares" },
  { id: "dark", label: "Dark squares" },
];

export default function BoardImageSettings({
  boardTextures,
  boardMosaics,
  onImportTexture,
  onClearTexture,
  onImportMosaic,
  onClearMosaic,
}: Props) {
  return (
    <div className="space-y-3">
      <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-[var(--text-main)]">
              Board image mosaic
            </h4>
            <p className="mt-1 max-w-md text-[10px] leading-relaxed text-[var(--text-muted)]">
              Square PNGs map across matching-color squares.
            </p>
          </div>
          <MosaicPreview
            boardTextures={boardTextures}
            boardMosaics={boardMosaics}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          {COLORS.map(({ id, label }) => {
            const image = boardMosaics[id];
            return (
              <div
                key={id}
                className="flex min-w-0 items-center gap-2 rounded-md border border-[var(--border-subtle)] p-2"
              >
                <div
                  aria-hidden="true"
                  className={[
                    "size-8 shrink-0 rounded border border-white/15",
                    id === "light"
                      ? "bg-[var(--board-light)]"
                      : "bg-[var(--board-dark)]",
                  ].join(" ")}
                  style={
                    image
                      ? boardMosaicBackgroundStyle(
                          image,
                          id === "light" ? "c4" : "d4",
                        )
                      : undefined
                  }
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[10px] font-medium text-[var(--text-main)]">
                    {label}
                  </div>
                  <label className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[9px] text-[var(--text-muted)] hover:text-[var(--text-main)]">
                    <Upload size={10} />
                    {image ? "Replace image" : "Upload image"}
                    <input
                      type="file"
                      accept="image/png,.png"
                      aria-label={`${label} mosaic PNG`}
                      className="sr-only"
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        void onImportMosaic(id, file);
                        event.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>
                {image && (
                  <button
                    type="button"
                    aria-label={`Remove ${label.toLowerCase()} mosaic`}
                    onClick={() => void onClearMosaic(id)}
                    className="grid size-7 shrink-0 place-items-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <p className="text-[9px] text-[var(--text-muted)]">
          Mosaics override repeated textures.
        </p>
      </section>

      <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-[var(--text-main)]">
            Repeated square textures
          </h4>
          <span className="text-[10px] text-[var(--text-muted)]">
            PNG · max 1 MB each
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {COLORS.map(({ id, label }) => {
            const texture = boardTextures[id];
            return (
              <div
                key={id}
                className="flex min-w-0 items-center gap-2 rounded-md border border-[var(--border-subtle)] p-2"
              >
                <div
                  aria-hidden="true"
                  className={[
                    "size-10 shrink-0 rounded border border-white/15 bg-cover bg-center",
                    id === "light"
                      ? "bg-[var(--board-light)]"
                      : "bg-[var(--board-dark)]",
                  ].join(" ")}
                  style={
                    texture ? { backgroundImage: `url("${texture}")` } : undefined
                  }
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-[var(--text-main)]">
                    {label}
                  </div>
                  <label className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[10px] text-[var(--text-muted)] hover:text-[var(--text-main)]">
                    <Upload size={11} />
                    {texture ? "Replace PNG" : "Upload PNG"}
                    <input
                      type="file"
                      accept="image/png,.png"
                      aria-label={`${label} PNG`}
                      className="sr-only"
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        void onImportTexture(id, file);
                        event.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>
                {texture && (
                  <button
                    type="button"
                    aria-label={`Remove ${label.toLowerCase()} texture`}
                    onClick={() => void onClearTexture(id)}
                    className="grid size-7 shrink-0 place-items-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function MosaicPreview({
  boardTextures,
  boardMosaics,
}: Pick<Props, "boardTextures" | "boardMosaics">) {
  return (
    <div
      role="img"
      aria-label="Preview of the light and dark board mosaics"
      className="grid size-16 shrink-0 grid-cols-8 grid-rows-8 overflow-hidden rounded border border-white/20 shadow-sm"
    >
      {Array.from({ length: 64 }, (_, index) => {
        const row = Math.floor(index / 8);
        const fileIndex = index % 8;
        const file = String.fromCharCode("a".charCodeAt(0) + fileIndex);
        const rank = 8 - row;
        const color: BoardSquareColor =
          (fileIndex + rank) % 2 === 0 ? "light" : "dark";
        const square = `${file}${rank}` as Square;
        const mosaic = boardMosaics[color];
        const texture = boardTextures[color];

        return (
          <div
            key={square}
            className={
              color === "light"
                ? "bg-[var(--board-light)]"
                : "bg-[var(--board-dark)]"
            }
            style={
              mosaic
                ? boardMosaicBackgroundStyle(mosaic, square)
                : texture
                  ? { backgroundImage: `url("${texture}")`, backgroundSize: "cover" }
                  : undefined
            }
          />
        );
      })}
    </div>
  );
}
