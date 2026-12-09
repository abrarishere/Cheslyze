import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { PencilLine } from "lucide-react";
import type { PositionNode, PositionTree } from "../logic/types";
import {
  formatMoveElapsedTime,
  getMoveElapsedMilliseconds,
} from "../logic/pgnClock";
import {
  type ReviewClassification,
} from "../logic/gameReview";
import { ROOT_POSITION_ID } from "../logic/navigation";
import { formatNag } from "../logic/pgn";
import type { MoveSequencePreview } from "../logic/movePreview";
import type { OpeningReference } from "../../openings/openingCatalog";
import MoveQualityBadge from "./MoveQualityBadge";
import useDismissableLayer from "../../../shared/ui/useDismissableLayer";

type MoveSide = "White" | "Black";
type OpeningLabel = Pick<OpeningReference, "eco" | "name">;
type MoveRow = {
  moveNumber: number;
  whiteNode: PositionNode | null;
  blackNode: PositionNode | null;
};

type Props = {
  tree: PositionTree;
  currentNodeId: string;
  reviewClassifications: Record<string, ReviewClassification> | null;
  timeControl: string | null;
  readOnly?: boolean;
  onOpeningMoveIdsChange: (nodeIds: string[]) => void;
  onNavigate: (nodeId: string) => void;
  onDeleteMove: (nodeId: string) => void;
  onPromoteMove: (nodeId: string) => void;
  onPreviewMoves: (preview: MoveSequencePreview | null) => void;
};

type MoveAlternativeView = {
  node: PositionNode;
  isCurrent: boolean;
  elapsedTime: string | null;
  openingReference: OpeningLabel | null;
};

type MoveRowsProps = {
  rows: MoveRow[];
  tree: PositionTree;
  currentNodeId: string;
  deletePreviewNodeIds: Set<string>;
  timeControl: string | null;
  reviewClassifications: Record<string, ReviewClassification> | null;
  openingLabels: Record<string, OpeningLabel | null>;
  onNavigate: (nodeId: string) => void;
  onOpenMoveMenu: (nodeId: string, x: number, y: number) => void;
  onPreviewMoves: (preview: MoveSequencePreview | null) => void;
  readOnly: boolean;
};

type MoveCellProps = {
  node: PositionNode;
  alternatives: MoveAlternativeView[];
  isCurrent: boolean;
  isDeletePreview: boolean;
  deletePreviewNodeIds: Set<string>;
  elapsedTime: string | null;
  reviewClassification: ReviewClassification | null;
  moveNumber: number;
  side: MoveSide;
  openingReference: OpeningLabel | null;
  onNavigate: (nodeId: string) => void;
  onOpenMoveMenu: (nodeId: string, x: number, y: number) => void;
  onPreviewMoves: (preview: MoveSequencePreview | null) => void;
  readOnly: boolean;
};


type MoveContextMenu = {
  nodeId: string;
  x: number;
  y: number;
};

function openingLookupId(nodeId: string, positionKey: string) {
  return `${nodeId}:${positionKey}`;
}

function getBranchNodeIds(tree: PositionTree, rootNodeId: string) {
  const nodeIds = new Set<string>();
  const pending = [rootNodeId];

  while (pending.length > 0) {
    const nodeId = pending.pop();
    if (!nodeId || nodeIds.has(nodeId)) continue;
    nodeIds.add(nodeId);
    const node = tree[nodeId];
    if (node) pending.push(...node.children);
  }

  return nodeIds;
}

export default function MoveList({
  tree,
  currentNodeId,
  reviewClassifications,
  timeControl,
  readOnly = false,
  onOpeningMoveIdsChange,
  onNavigate,
  onDeleteMove,
  onPromoteMove,
  onPreviewMoves,
}: Props) {
  const [openingLabels, setOpeningLabels] = useState<
    Record<string, OpeningLabel | null>
  >({});
  const [openingLookupError, setOpeningLookupError] = useState<string | null>(
    null,
  );
  const [moveContextMenu, setMoveContextMenu] = useState<MoveContextMenu | null>(
    null,
  );
  const [deletePreviewNodeIds, setDeletePreviewNodeIds] = useState<Set<string>>(
    () => new Set(),
  );
  const moveContextMenuRef = useRef<HTMLDivElement>(null);
  const requestedOpeningLookups = useRef(new Set<string>());
  const mounted = useRef(false);
  const lastOpeningMoveIds = useRef<string[] | null>(null);
  const onNavigateRef = useRef(onNavigate);
  const onDeleteMoveRef = useRef(onDeleteMove);
  const onPromoteMoveRef = useRef(onPromoteMove);
  onNavigateRef.current = onNavigate;
  onDeleteMoveRef.current = onDeleteMove;
  onPromoteMoveRef.current = onPromoteMove;
  const navigateMove = useCallback(
    (nodeId: string) => onNavigateRef.current(nodeId),
    [],
  );
  const deleteMove = useCallback(
    (nodeId: string) => onDeleteMoveRef.current(nodeId),
    [],
  );
  const promoteMove = useCallback(
    (nodeId: string) => onPromoteMoveRef.current(nodeId),
    [],
  );
  const openMoveContextMenu = useCallback(
    (nodeId: string, x: number, y: number) => {
      if (readOnly) return;
      setDeletePreviewNodeIds(new Set());
      setMoveContextMenu({
        nodeId,
        x: Math.max(8, Math.min(x, window.innerWidth - 200)),
        y: Math.max(8, Math.min(y, window.innerHeight - 80)),
      });
    },
    [readOnly],
  );
  useDismissableLayer({
    enabled: Boolean(moveContextMenu),
    containerRef: moveContextMenuRef,
    onDismiss: () => {
      setDeletePreviewNodeIds(new Set());
      setMoveContextMenu(null);
    },
  });
  useEffect(() => {
    if (!moveContextMenu) return;
    moveContextMenuRef.current?.querySelector("button")?.focus();
  }, [moveContextMenu]);
  const current = tree[currentNodeId];
  const mainline = useMemo(() => {
    const nodes: PositionNode[] = [];
    const nodeIds = new Set<string>([ROOT_POSITION_ID]);
    let node = tree[ROOT_POSITION_ID];
    while (node?.children.length) {
      const next = tree[node.children[0]];
      if (!next) break;
      nodes.push(next);
      nodeIds.add(next.id);
      node = next;
    }
    return { nodes, nodeIds };
  }, [tree]);

  const line = useMemo(() => {
    if (mainline.nodeIds.has(currentNodeId)) return mainline.nodes;
    if (!current) return [];
    const path: PositionNode[] = [];
    let node = current;

    while (node?.parentId) {
      path.push(node);
      node = tree[node.parentId];
    }
    path.reverse();

    const result = [...path];
    let tail = current;
    while (tail.children.length > 0) {
      const next = tree[tail.children[0]];
      if (!next) break;
      result.push(next);
      tail = next;
    }
    return result;
  }, [current, currentNodeId, mainline, tree]);

  const rows = useMemo(() => {
    const result: MoveRow[] = [];
    const rowsByNumber = new Map<number, MoveRow>();
    for (const move of line) {
      if (!move.parentId) continue;
      const parent = tree[move.parentId];
      if (!parent) continue;
      const [, turn, , , , fullmoveNumber] = parent.fen.split(" ");
      const moveNumber = Number(fullmoveNumber);
      if (!Number.isInteger(moveNumber) || moveNumber < 1) continue;

      let row = rowsByNumber.get(moveNumber);
      if (!row) {
        row = { moveNumber, whiteNode: null, blackNode: null };
        rowsByNumber.set(moveNumber, row);
        result.push(row);
      }

      if (turn === "w") row.whiteNode = move;
      else row.blackNode = move;
    }
    return result;
  }, [line, tree]);

  const openingNodes = useMemo(() => {
    const nodes = new Map<
      string,
      { node: PositionNode; parent: PositionNode; positionKey: string }
    >();
    for (const move of line) {
      if (Number(move.fen.split(" ")[5]) > 20) break;
      if (!move.parentId) continue;
      const parent = tree[move.parentId];
      if (!parent) continue;
      for (const candidateId of parent.children) {
        const candidate = tree[candidateId];
        if (!candidate) continue;
        const positionKey = candidate.fen.split(" ").slice(0, 4).join(" ");
        nodes.set(candidate.id, { node: candidate, parent, positionKey });
      }
    }
    return nodes;
  }, [line, tree]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const activeLookupIds = new Set(
      [...openingNodes.values()].map(({ node, positionKey }) =>
        openingLookupId(node.id, positionKey),
      ),
    );
    setOpeningLabels((previous) => {
      const retained = Object.entries(previous).filter(([id]) =>
        activeLookupIds.has(id),
      );
      return retained.length === Object.keys(previous).length
        ? previous
        : Object.fromEntries(retained);
    });

    const missingNodes = [...openingNodes.values()].filter(
      ({ node, positionKey }) => {
        const lookupId = openingLookupId(node.id, positionKey);
        return (
          !Object.prototype.hasOwnProperty.call(openingLabels, lookupId) &&
          !requestedOpeningLookups.current.has(lookupId)
        );
      },
    );
    if (missingNodes.length === 0) return;

    const requestIds = missingNodes.map(({ node, positionKey }) =>
      openingLookupId(node.id, positionKey),
    );
    requestIds.forEach((id) => requestedOpeningLookups.current.add(id));
    setOpeningLookupError(null);

    import("../../openings/openingCatalog")
      .then(async ({ findOpeningContinuation, findOpeningReferences }) => {
        const labels = await Promise.all(
          missingNodes.map(async ({ node, parent, positionKey }) => {
            const reference =
              (await findOpeningReferences(node.fen))[0] ??
              (node.san
                ? await findOpeningContinuation(parent.fen, node.san)
                : null);
            return {
              lookupId: openingLookupId(node.id, positionKey),
              reference,
            };
          }),
        );
        requestIds.forEach((id) => requestedOpeningLookups.current.delete(id));
        if (!mounted.current) return;
        setOpeningLabels((previous) => {
          let next = previous;
          for (const { lookupId, reference } of labels) {
            if (
              !Object.prototype.hasOwnProperty.call(previous, lookupId) ||
              previous[lookupId] !== reference
            ) {
              if (next === previous) next = { ...previous };
              next[lookupId] = reference;
            }
          }
          return next;
        });
      })
      .catch((reason: unknown) => {
        requestIds.forEach((id) => requestedOpeningLookups.current.delete(id));
        if (mounted.current) {
          setOpeningLookupError(
            reason instanceof Error ? reason.message : String(reason),
          );
        }
      });
  }, [openingLabels, openingNodes]);

  const openingMoveIds = useMemo(
    () =>
      [...openingNodes.values()]
        .filter(
          ({ node, positionKey }) =>
            openingLabels[openingLookupId(node.id, positionKey)] !== null &&
            openingLabels[openingLookupId(node.id, positionKey)] !== undefined,
        )
        .map(({ node }) => node.id),
    [openingLabels, openingNodes],
  );
  useEffect(() => {
    if (
      lastOpeningMoveIds.current !== null &&
      openingMoveIds.length === lastOpeningMoveIds.current.length &&
      openingMoveIds.every(
        (id, index) => id === lastOpeningMoveIds.current?.[index],
      )
    ) {
      return;
    }
    lastOpeningMoveIds.current = openingMoveIds;
    onOpeningMoveIdsChange(openingMoveIds);
  }, [onOpeningMoveIdsChange, openingMoveIds]);

  if (!current) return null;

  if (line.length === 0) {
    return (
      <div className="min-h-0 flex-1 p-1.5">
        <div className="flex min-h-[160px] flex-col items-center justify-center gap-2 px-6 py-6 text-center text-[10px] text-[var(--text-muted)]">
          <div className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-[var(--accent-engine)] shadow-sm">
            ♞
          </div>
          <strong className="text-xs font-semibold text-[var(--text-main)]">No moves yet</strong>
          <span>Make a move on the board to begin analysis.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1">
      {openingLookupError && (
        <p role="status" className="mb-1.5 text-[10px] text-[var(--text-muted)]">
          Opening labels are unavailable: {openingLookupError}
        </p>
      )}
      <MoveRows
        rows={rows}
        tree={tree}
        currentNodeId={currentNodeId}
        deletePreviewNodeIds={deletePreviewNodeIds}
        timeControl={timeControl}
        reviewClassifications={reviewClassifications}
        openingLabels={openingLabels}
        onNavigate={navigateMove}
        onOpenMoveMenu={openMoveContextMenu}
        onPreviewMoves={onPreviewMoves}
        readOnly={readOnly}
      />
      {moveContextMenu && !readOnly && tree[moveContextMenu.nodeId] && (
        <div
          ref={moveContextMenuRef}
          role="menu"
          aria-label="Move actions"
          onContextMenu={(event) => event.preventDefault()}
          className="fixed z-50 min-w-44 rounded-md border border-white/10 bg-[var(--bg-card)] p-1 shadow-xl"
          style={{ left: moveContextMenu.x, top: moveContextMenu.y }}
        >
          {!mainline.nodeIds.has(moveContextMenu.nodeId) && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                promoteMove(moveContextMenu.nodeId);
                setMoveContextMenu(null);
              }}
              className="w-full rounded px-2 py-1.5 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]"
            >
              Promote variation to main line
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onMouseEnter={() =>
              setDeletePreviewNodeIds(
                getBranchNodeIds(tree, moveContextMenu.nodeId),
              )
            }
            onMouseLeave={() => setDeletePreviewNodeIds(new Set())}
            onFocus={() =>
              setDeletePreviewNodeIds(
                getBranchNodeIds(tree, moveContextMenu.nodeId),
              )
            }
            onBlur={() => setDeletePreviewNodeIds(new Set())}
            onClick={() => {
              deleteMove(moveContextMenu.nodeId);
              setDeletePreviewNodeIds(new Set());
              setMoveContextMenu(null);
            }}
            className="w-full rounded px-2 py-1.5 text-left text-xs text-[var(--accent-danger)] hover:bg-[var(--bg-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-danger)]"
          >
            Delete move and continuation
          </button>
        </div>
      )}
    </div>
  );
}

export const MoveRows = memo(function MoveRows({
  rows,
  tree,
  currentNodeId,
  deletePreviewNodeIds,
  timeControl,
  reviewClassifications,
  openingLabels,
  onNavigate,
  onOpenMoveMenu,
  onPreviewMoves,
  readOnly,
}: MoveRowsProps) {
  const elapsedTimes = useRef(
    new WeakMap<PositionNode, { timeControl: string | null; label: string | null }>(),
  );

  function elapsedTimeFor(node: PositionNode) {
    const cached = elapsedTimes.current.get(node);
    if (cached?.timeControl === timeControl) return cached.label;
    const milliseconds = getMoveElapsedMilliseconds(tree, node, timeControl);
    const label =
      milliseconds === null ? null : formatMoveElapsedTime(milliseconds);
    elapsedTimes.current.set(node, { timeControl, label });
    return label;
  }

  function alternativeViews(nodeId: string): MoveAlternativeView[] {
    const item = tree[nodeId];
    if (!item?.parentId) return [];
    const parent = tree[item.parentId];
    if (!parent) return [];

    return parent.children
      .filter((id) => id !== nodeId)
      .map((id) => tree[id])
      .filter((node): node is PositionNode => Boolean(node))
      .map((node) => ({
        node,
        isCurrent: currentNodeId === node.id,
        elapsedTime: elapsedTimeFor(node),
        openingReference: getOpeningReference(node, openingLabels),
      }));
  }

  return (
    <>
      {rows.map(({ moveNumber, whiteNode, blackNode }) => {
        const renderMove = (node: PositionNode, side: MoveSide) => (
          <MoveCell
            node={node}
            reviewClassification={reviewClassifications?.[node.id] ?? null}
            alternatives={alternativeViews(node.id)}
            isCurrent={currentNodeId === node.id}
            isDeletePreview={deletePreviewNodeIds.has(node.id)}
            deletePreviewNodeIds={deletePreviewNodeIds}
            elapsedTime={elapsedTimeFor(node)}
            moveNumber={moveNumber}
            side={side}
            openingReference={getOpeningReference(node, openingLabels)}
            onNavigate={onNavigate}
            onOpenMoveMenu={onOpenMoveMenu}
            onPreviewMoves={onPreviewMoves}
            readOnly={readOnly}
          />
        );

        const moveNumberLabel = (label: string) => (
          <span className="pr-1 pt-2 text-right font-mono text-[9.5px] tabular-nums text-[var(--text-faint)]">
            {label}
          </span>
        );

        const moveRow = (node: PositionNode, side: MoveSide) => (
          <div
            key={node.id}
            className="grid grid-cols-[30px_minmax(0,1fr)_minmax(0,1fr)] items-start gap-1"
          >
            {moveNumberLabel(
              side === "White" ? `${moveNumber}.` : `${moveNumber}...`,
            )}
            {side === "White" ? (
              <>
                {renderMove(node, side)}
                <span aria-hidden="true" />
              </>
            ) : (
              <>
                <span aria-hidden="true" />
                {renderMove(node, side)}
              </>
            )}
          </div>
        );

        const commentRow = (node: PositionNode) =>
          node.comment ? (
            <div
              key={`${node.id}-comment`}
              className="grid grid-cols-[30px_minmax(0,1fr)_minmax(0,1fr)] gap-1"
            >
              <span aria-hidden="true" />
              <p className="col-span-2 mt-0.5 max-h-24 overflow-y-auto whitespace-pre-wrap break-words px-1.5 text-[10px] leading-4 text-[var(--accent-engine)] [overflow-wrap:anywhere]">
                {node.comment}
              </p>
            </div>
          ) : null;

        const hasComments = Boolean(whiteNode?.comment || blackNode?.comment);

        return (
          <div
            key={moveNumber}
            className="group border-b border-white/[0.045] px-1.5 py-1 transition-colors odd:bg-white/[0.012] hover:bg-white/[0.025] last:border-b-0"
            style={{
              contentVisibility: "auto",
              containIntrinsicSize: "auto 40px",
            }}
          >
            {hasComments ? (
              <>
                {whiteNode && (
                  <>
                    {moveRow(whiteNode, "White")}
                    {commentRow(whiteNode)}
                  </>
                )}
                {blackNode && (
                  <>
                    {moveRow(blackNode, "Black")}
                    {commentRow(blackNode)}
                  </>
                )}
              </>
            ) : (
              <div className="grid grid-cols-[30px_minmax(0,1fr)_minmax(0,1fr)] items-start gap-1">
                {moveNumberLabel(
                  whiteNode ? `${moveNumber}.` : `${moveNumber}...`,
                )}
                {whiteNode ? (
                  renderMove(whiteNode, "White")
                ) : (
                  <span aria-hidden="true" />
                )}
                {blackNode ? (
                  renderMove(blackNode, "Black")
                ) : (
                  <span
                    aria-label="Black move not played"
                    className="px-2 py-2 text-[10px] text-[var(--text-faint)]"
                  >
                    —
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
});

function getMoveClassification(
  reviewClassification: ReviewClassification | null,
  openingReference: OpeningLabel | null,
) {
  return reviewClassification ?? (openingReference ? "book" : null);
}

const MoveCell = memo(function MoveCell({
  node,
  alternatives,
  isCurrent,
  isDeletePreview,
  deletePreviewNodeIds,
  elapsedTime,
  reviewClassification,
  moveNumber,
  side,
  openingReference,
  onNavigate,
  onOpenMoveMenu,
  onPreviewMoves,
  readOnly,
}: MoveCellProps) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (isCurrent) {
      const button = buttonRef.current;
      const scrollArea = button?.closest(".app-scroll-area");
      if (!button) return;
      if (!scrollArea) {
        button.scrollIntoView({
          block: "nearest",
          inline: "nearest",
          behavior: "auto",
        });
        return;
      }
      const buttonBounds = button.getBoundingClientRect();
      const scrollBounds = scrollArea.getBoundingClientRect();
      if (
        buttonBounds.top < scrollBounds.top ||
        buttonBounds.bottom > scrollBounds.bottom
      ) {
        button.scrollIntoView({
          block: "nearest",
          inline: "nearest",
          behavior: "auto",
        });
      }
    }
  }, [isCurrent]);

  const san = node.san ?? "—";
  const annotations = (node.annotations ?? []).map(formatNag);
  const displayedClassification = getMoveClassification(
    reviewClassification,
    openingReference,
  );
  const hasBoardAnnotations =
    (node.arrows?.length ?? 0) > 0 || (node.highlights?.length ?? 0) > 0;
  const accessibleDetails = [
    annotations.length > 0 ? `annotations ${annotations.join(", ")}` : "",
    displayedClassification ? `${displayedClassification} move` : "",
    node.comment ? "has a comment" : "",
    hasBoardAnnotations ? "has board annotations" : "",
    elapsedTime ? `time ${elapsedTime}` : "",
  ].filter(Boolean).join(", ");

  return (
    <div className="min-w-0">
      <div className="flex items-start gap-0.5">
        <button
          ref={buttonRef}
          type="button"
          disabled={readOnly}
          onClick={() => onNavigate(node.id)}
          onContextMenu={(event) => {
            if (readOnly) return;
            event.preventDefault();
            onOpenMoveMenu(node.id, event.clientX, event.clientY);
          }}
          onMouseEnter={() => {
            if (!isCurrent) onPreviewMoves({ fen: node.fen, moves: [] });
          }}
          onMouseLeave={() => {
            if (!isCurrent) onPreviewMoves(null);
          }}
          aria-label={`${side} move ${moveNumber}: ${san}${isCurrent ? ", current" : ""}${accessibleDetails ? `, ${accessibleDetails}` : ""}`}
          aria-current={isCurrent ? "step" : undefined}
          className={[
            "flex min-h-7 min-w-0 flex-1 items-center gap-1 rounded-md border-l-2 px-1.5 py-1 text-left text-[11px] font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]",
            readOnly ? "cursor-default" : "",
            isDeletePreview
              ? "border-l-[var(--accent-danger)] bg-[color-mix(in_srgb,var(--accent-danger)_16%,transparent)] text-[var(--accent-danger)] ring-1 ring-inset ring-[var(--accent-danger)]/30"
              : "",
            isCurrent
              ? "border-l-[var(--accent-engine)] bg-[var(--accent-engine-subtle)] text-[var(--text-main)] font-semibold shadow-sm"
              : "border-l-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]",
          ].join(" ")}
        >
          {displayedClassification && (
            <MoveQualityBadge
              classification={displayedClassification}
              className="scale-[0.8] origin-left"
            />
          )}
          <span className="min-w-0 truncate">{san}</span>
          {annotations.map((annotation, index) => (
            <span
              key={`${node.id}-annotation-${index}`}
              aria-hidden="true"
              className="shrink-0 text-[9px] font-bold text-[var(--accent-primary)]"
            >
              {annotation}
            </span>
          ))}
          {hasBoardAnnotations && (
            <PencilLine
              size={11}
              aria-hidden="true"
              className="shrink-0 text-[var(--accent-engine)]"
            />
          )}
          {elapsedTime && (
            <span
              aria-hidden="true"
              className="ml-auto shrink-0 font-mono text-[9px] tabular-nums text-[var(--text-muted)]"
            >
              {elapsedTime}
            </span>
          )}
        </button>
      </div>
      {openingReference && (
        <div
          title={openingReference.name}
          className="truncate px-1.5 ui-text-micro leading-tight text-[var(--text-muted)]"
        >
          {openingReference.name}
        </div>
      )}
      {alternatives.length > 0 && (
        <div className="ml-1.5 mt-0.5 border-l border-white/10 py-0.5 pl-1.5">
          <div className="flex flex-wrap gap-0.5">
            {alternatives.map((alternativeView) => {
              const {
                node: alternative,
                isCurrent: isAlternativeCurrent,
                elapsedTime: alternativeTime,
              } = alternativeView;
              const isAlternativeDeletePreview =
                deletePreviewNodeIds.has(alternative.id);

              return (
                <button
                  key={alternative.id}
                  type="button"
                  disabled={readOnly}
                  onClick={() => onNavigate(alternative.id)}
                  onContextMenu={(event) => {
                    if (readOnly) return;
                    event.preventDefault();
                    onOpenMoveMenu(alternative.id, event.clientX, event.clientY);
                  }}
                  onMouseEnter={() => {
                    if (!isAlternativeCurrent) {
                      onPreviewMoves({ fen: alternative.fen, moves: [] });
                    }
                  }}
                  onMouseLeave={() => {
                    if (!isAlternativeCurrent) onPreviewMoves(null);
                  }}
                  aria-label={`${side} alternative ${alternative.san ?? "move"}${isAlternativeCurrent ? ", current" : ""}`}
                  aria-current={isAlternativeCurrent ? "step" : undefined}
                  className={[
                    "max-w-full rounded border px-1 py-0.5 text-left text-[9px] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]",
                    readOnly ? "cursor-default" : "",
                    isAlternativeDeletePreview
                      ? "border-[var(--accent-danger)]/60 bg-[color-mix(in_srgb,var(--accent-danger)_16%,transparent)] text-[var(--accent-danger)] ring-1 ring-inset ring-[var(--accent-danger)]/30"
                      : "",
                    isAlternativeCurrent
                      ? "border-[var(--accent-engine)]/60 bg-[var(--accent-engine-subtle)] text-[var(--text-main)] font-semibold"
                      : "border-white/10 bg-white/[0.03] text-[var(--text-secondary)] hover:border-[var(--accent-engine)]/50 hover:text-[var(--text-main)]",
                  ].join(" ")}
                >
                  {alternative.san ?? "—"}
                  {alternativeTime && (
                    <span className="ml-1 font-mono ui-text-micro tabular-nums text-[var(--text-muted)]">
                      {alternativeTime}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}, areMoveCellPropsEqual);

function getOpeningReference(
  node: PositionNode,
  openingLabels: Record<string, OpeningLabel | null>,
) {
  return openingLabels[`${node.id}:${node.fen.split(" ").slice(0, 4).join(" ")}`] ?? null;
}

function areMoveCellPropsEqual(
  previous: MoveCellProps,
  next: MoveCellProps,
) {
  return (
    previous.node === next.node &&
    previous.readOnly === next.readOnly &&
    previous.isCurrent === next.isCurrent &&
    previous.isDeletePreview === next.isDeletePreview &&
    previous.elapsedTime === next.elapsedTime &&
    previous.reviewClassification === next.reviewClassification &&
    previous.moveNumber === next.moveNumber &&
    previous.side === next.side &&
    previous.openingReference === next.openingReference &&
    previous.alternatives.length === next.alternatives.length &&
    previous.alternatives.every((alternative, index) => {
      const nextAlternative = next.alternatives[index];
      return (
        alternative.node === nextAlternative.node &&
        alternative.isCurrent === nextAlternative.isCurrent &&
        alternative.elapsedTime === nextAlternative.elapsedTime &&
        alternative.openingReference === nextAlternative.openingReference
      );
    })
  );
}
