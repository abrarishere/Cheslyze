import type { SelectedCollection } from "../collections/types";
import PositionExplorer from "./PositionExplorer";
import type { MoveSequencePreview } from "../logic/movePreview";

type Props = {
  collection: SelectedCollection;
  currentFen: string;
  indexing: boolean;
  onPlayMove: (san: string) => string | null;
  onPreviewMoves: (preview: MoveSequencePreview | null) => void;
};

export default function OpeningsPanel({
  collection,
  currentFen,
  indexing,
  onPlayMove,
  onPreviewMoves,
}: Props) {
  return (
    <div className="p-2">
      <PositionExplorer
        collectionId={collection?.id ?? null}
        currentFen={currentFen}
        indexing={indexing}
        onPlayMove={onPlayMove}
        onPreviewMoves={onPreviewMoves}
      />
    </div>
  );
}
