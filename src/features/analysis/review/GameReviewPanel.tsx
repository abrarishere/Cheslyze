import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { ChevronDown, ClipboardCheck, Cpu, Square } from "lucide-react";
import type { PgnHeaders } from "../logic/pgn";
import type { PositionTree } from "../logic/types";
import {
  buildReviewPositions,
  DEFAULT_REVIEW_OPTIONS,
  findBookMoveNodeIds,
  findNextReviewedMove,
  getReviewAccuracy,
  getReviewPositionIndices,
  isReviewLineExtended,
  isReviewLinePrefix,
  labelBookMoves,
  type ReviewClassification,
  type ReviewOptions,
  type ReviewedMove,
} from "../logic/gameReview";
import {
  getProfileUciOptionValues,
  loadEngineLibrary,
} from "../../engines/engineLibrary";
import type { EngineLogEntry } from "../../engines/types";
import EngineLogs from "../../engines/EngineLogs";
import MoveQualityBadge from "../components/MoveQualityBadge";
import VariationLine from "../components/VariationLine";
import ReviewEvaluationGraph from "./ReviewEvaluationGraph";
import NumberInput from "../../../shared/NumberInput";
import { Button, PanelCard } from "../../../shared/ui";
import type { MoveSequencePreview } from "../logic/movePreview";

type Props = {
  tree: PositionTree;
  currentFen: string;
  currentNodeId: string;
  headers: PgnHeaders;
  gameActive: boolean;
  active: boolean;
  engineLogs: EngineLogEntry[];
  engineLogsError: string | null;
  onNavigate: (nodeId: string) => void;
  onAddEngineVariation?: (
    moves: string[],
    fromNodeId?: string,
  ) => string | null;
  onPreviewMoves: (preview: MoveSequencePreview | null) => void;
  onClearEngineLogs: () => void;
  onConfigureEngine: () => void;
  onReviewClassifications: (
    classifications: Record<string, ReviewClassification> | null,
  ) => void;
  onReviewMoves: (moves: Record<string, ReviewedMove> | null) => void;
};

type ReviewProgress = {
  completedPositions: number;
  totalPositions: number;
};

const REVIEW_CLASSES = [
  "book",
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "inaccuracy",
  "miss",
  "mistake",
  "blunder",
] as const;

export default function GameReviewPanel({
  tree,
  currentFen,
  currentNodeId,
  headers,
  gameActive,
  active,
  engineLogs,
  engineLogsError,
  onNavigate,
  onAddEngineVariation,
  onPreviewMoves,
  onClearEngineLogs,
  onConfigureEngine,
  onReviewClassifications,
  onReviewMoves,
}: Props) {
  const [options, setOptions] = useState<ReviewOptions>(() => {
    const library = loadEngineLibrary();
    const profile = library.profiles.find(
      (item) => item.id === library.selectedProfileId,
    );
    return {
      ...DEFAULT_REVIEW_OPTIONS,
      threads: profile?.threads ?? library.threads,
      hashMb: profile?.hashMb ?? library.hashMb,
    };
  });
  const [progress, setProgress] = useState<ReviewProgress | null>(null);
  const [reviewPreparing, setReviewPreparing] = useState(false);
  const [review, setReview] = useState<ReviewedMove[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelRequested, setCancelRequested] = useState(false);
  const [reviewNeedsRefresh, setReviewNeedsRefresh] = useState(false);
  const cancelled = useRef(false);
  const reviewRunning = useRef(false);
  const reviewedTree = useRef<PositionTree | null>(null);
  const currentTree = useRef(tree);
  currentTree.current = tree;
  const [selectedProfile, setSelectedProfile] = useState(() => {
    const library = loadEngineLibrary();
    return library.profiles.find(
      (profile) => profile.id === library.selectedProfileId,
    );
  });
  useEffect(() => {
    if (!active) return;
    const library = loadEngineLibrary();
    const profile = library.profiles.find(
      (item) => item.id === library.selectedProfileId,
    );
    setSelectedProfile(profile);
    setOptions((current) => ({
      ...current,
      threads: profile?.threads ?? library.threads,
      hashMb: profile?.hashMb ?? library.hashMb,
    }));
  }, [active]);

  useEffect(() => {
    const previousTree = reviewedTree.current;
    if (!previousTree) return;
    if (isReviewLinePrefix(previousTree, tree)) {
      setReviewNeedsRefresh(isReviewLineExtended(previousTree, tree));
      return;
    }

    reviewedTree.current = null;
    setReview(null);
    setReviewNeedsRefresh(false);
    setError(null);
    if (!reviewRunning.current) return;
    cancelled.current = true;
    void invoke("cancel_game_review").catch((reason: unknown) => {
      const message = errorMessage(reason);
      if (message !== "No game review is running.") setError(message);
    });
  }, [tree]);

  useEffect(() => {
    onReviewClassifications(
      review
        ? Object.fromEntries(
          review.map(({ nodeId, classification }) => [
            nodeId,
            classification,
          ]),
        )
        : null,
    );
  }, [onReviewClassifications, review]);

  useEffect(() => {
    onReviewMoves(
      review ? Object.fromEntries(review.map((move) => [move.nodeId, move])) : null,
    );
  }, [onReviewMoves, review]);

  const variant = headers.Variant?.trim().toLowerCase();
  const unsupportedVariant =
    variant !== undefined && variant !== "" && variant !== "standard";

  async function startReview() {
    if (!isTauri()) {
      setError("Game review is available in the desktop app.");
      return;
    }
    if (gameActive) {
      setError("Stop the engine game before starting a review.");
      return;
    }
    if (reviewRunning.current) return;

    setError(null);
    setReview(null);
    setProgress(null);
    setReviewNeedsRefresh(false);
    setCancelRequested(false);
    cancelled.current = false;
    setReviewPreparing(true);
    reviewRunning.current = true;

    try {
      const positions = buildReviewPositions(tree);
      reviewedTree.current = tree;
      const bookMoveIds = await findBookMoveNodeIds(tree, positions);
      if (cancelled.current) return;
      setReviewPreparing(false);
      const reviewPositions = positions.map((position) => ({
        ...position,
        bookMove:
          options.skipBookMoves &&
          position.nodeId !== null &&
          bookMoveIds.has(position.nodeId),
      }));
      const analysisPositions = getReviewPositionIndices(reviewPositions);
      if (analysisPositions.length > 0 && !selectedProfile) {
        reviewedTree.current = null;
        setError("Configure a local UCI engine to analyze non-book moves.");
        return;
      }
      setProgress({
        completedPositions: 0,
        totalPositions: analysisPositions.length,
      });
      const channel = new Channel<ReviewProgress>();
      channel.onmessage = setProgress;
      const result = await invoke<ReviewedMove[]>("start_game_review", {
        executablePath: selectedProfile?.executablePath ?? "",
        positions: reviewPositions,
        depth: options.depth,
        threads: options.threads,
        hashMb: options.hashMb,
        uciOptions: selectedProfile
          ? getProfileUciOptionValues(selectedProfile)
          : [],
        moveTimeMs: options.moveTimeMs || null,
        reverseAnalysis: options.reverseAnalysis,
        showVariations: options.showVariations,
        progress: channel,
      });
      const labeledReview = labelBookMoves(result, bookMoveIds);
      if (
        !cancelled.current &&
        isReviewLinePrefix(tree, currentTree.current)
      ) {
        setReview(labeledReview);
      } else {
        reviewedTree.current = null;
      }
    } catch (reason) {
      reviewedTree.current = null;
      if (!cancelled.current) setError(errorMessage(reason));
    } finally {
      reviewRunning.current = false;
      setReviewPreparing(false);
      setProgress(null);
      setCancelRequested(false);
    }
  }

  async function cancelReview() {
    setCancelRequested(true);
    cancelled.current = true;
    try {
      await invoke("cancel_game_review");
      reviewedTree.current = null;
      setReviewNeedsRefresh(false);
    } catch (reason) {
      setCancelRequested(false);
      cancelled.current = false;
      setError(errorMessage(reason));
    }
  }

  const summary = useMemo(() => {
    const values = Object.fromEntries(
      REVIEW_CLASSES.map((classification) => [classification, 0]),
    ) as Record<ReviewClassification, number>;
    const sideCounts = {
      w: { ...values },
      b: { ...values },
    };
    review?.forEach(({ classification, side }) => {
      sideCounts[side][classification] += 1;
    });
    return { sideCounts };
  }, [review]);
  const root = useMemo(
    () => Object.values(tree).find((node) => node.parentId === null),
    [tree],
  );
  const evaluationPoints = useMemo(() => {
    if (!review || !root) return [];
    const points = new Map<
      string,
      {
        score: number;
        mate?: number | null;
        label?: string;
        classification?: ReviewClassification;
      }
    >();
    review.forEach((move) => {
      const node = tree[move.nodeId];
      const parentId = node?.parentId;
      if (parentId && move.beforeEvaluation !== null) {
        const previous = points.get(parentId);
        points.set(parentId, {
          ...previous,
          score: move.beforeEvaluation,
          mate: move.beforeMate,
        });
      }
      if (move.afterEvaluation !== null) {
        points.set(move.nodeId, {
          ...points.get(move.nodeId),
          score: move.afterEvaluation,
          mate: move.afterMate,
          label: `${move.moveNumber}${move.side === "b" ? "..." : "."} ${move.san}`,
          classification: move.classification,
        });
      }
    });
    return [...points].map(([nodeId, point]) => ({ nodeId, ...point }));
  }, [review, root, tree]);
  const reviewByNodeId = useMemo(
    () => new Map(review?.map((move) => [move.nodeId, move]) ?? []),
    [review],
  );
  const whiteAccuracy = useMemo(
    () => review ? getReviewAccuracy(review, "w") : null,
    [review],
  );
  const blackAccuracy = useMemo(
    () => review ? getReviewAccuracy(review, "b") : null,
    [review],
  );
  const selectedReviewMove = reviewByNodeId.get(currentNodeId) ?? null;
  const displayedReviewMove = selectedReviewMove;
  const selectedReviewParent = displayedReviewMove?.nodeId
    ? tree[tree[displayedReviewMove.nodeId]?.parentId ?? ""]
    : undefined;
  const bestLine =
    displayedReviewMove?.bestContinuation.length
      ? displayedReviewMove.bestContinuation
      : displayedReviewMove?.bestMove
        ? [displayedReviewMove.bestMove]
        : [];
  const alternativeLine = displayedReviewMove?.alternativeContinuation ?? [];
  function navigateToNext(classification: ReviewClassification, side?: "w" | "b") {
    const move = review
      ? findNextReviewedMove(review, currentNodeId, classification, side)
      : null;
    if (move) onNavigate(move.nodeId);
  }
  const reviewBusy = reviewPreparing || Boolean(progress);

  return (
    <section className="space-y-2 p-2">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[var(--text-main)]">
            Game review
          </h3>
          <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
            {selectedProfile?.name ?? "Local UCI engine"} · Main line
          </p>
        </div>
        {progress ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void cancelReview()}
            disabled={cancelRequested}
            className="shrink-0"
          >
            <Square size={11} />
            {cancelRequested ? "Stopping…" : "Stop"}
          </Button>
        ) : (
          <Button
            variant="primary"
            size="sm"
            onClick={() => void startReview()}
            disabled={gameActive || unsupportedVariant || reviewPreparing}
            className="shrink-0"
          >
            <ClipboardCheck size={13} />
            {reviewPreparing ? "Preparing…" : "Review"}
          </Button>
        )}
      </div>

      {!selectedProfile && (
        <div className="flex items-center justify-between gap-2 py-1">
          <span className="text-xs text-[var(--text-secondary)]">
            Engine needed for non-book moves.
          </span>
          <button
            type="button"
            onClick={onConfigureEngine}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-[var(--accent-engine)] transition hover:bg-[var(--accent-engine-subtle)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]"
          >
            <Cpu size={12} />
            Configure
          </button>
        </div>
      )}

      <details className="group border-y border-[var(--border-subtle)]">
        <summary className="flex cursor-pointer list-none items-center justify-between py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-main)]">
          Review settings
          <ChevronDown
            size={14}
            className="text-[var(--text-muted)] transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="space-y-2.5 py-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="min-w-0 text-xs text-[var(--text-secondary)]">
              Depth
              <NumberInput
                label="Game review depth (1–64)"
                value={options.depth}
                min={1}
                max={64}
                disabled={reviewBusy}
                onChange={(depth) =>
                  setOptions((previous) => ({ ...previous, depth }))
                }
                className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)] disabled:opacity-50"
              />
            </label>
            <div className="min-w-0">
              <label className="block text-xs text-[var(--text-secondary)]">
                Time / position (ms; 0 = depth)
                <NumberInput
                  label="Game review time per position in milliseconds"
                  value={options.moveTimeMs}
                  min={0}
                  max={60000}
                  disabled={reviewBusy}
                  onChange={(moveTimeMs) =>
                    setOptions((previous) => ({ ...previous, moveTimeMs }))
                  }
                  className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)] disabled:opacity-50"
                />
              </label>
            </div>
          </div>
          <label className="flex items-start gap-2 py-1 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={options.reverseAnalysis}
              disabled={reviewBusy}
              onChange={(event) =>
                setOptions((previous) => ({
                  ...previous,
                  reverseAnalysis: event.target.checked,
                }))
              }
              className="mt-0.5 accent-[var(--accent-engine)]"
            />
            <span>Analyze from the final position backward</span>
          </label>
          <label className="flex items-start gap-2 py-1 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={options.showVariations}
              disabled={reviewBusy}
              onChange={(event) =>
                setOptions((previous) => ({
                  ...previous,
                  showVariations: event.target.checked,
                }))
              }
              className="mt-0.5 accent-[var(--accent-engine)]"
            />
            <span>Show full review continuation</span>
          </label>
          <label className="flex items-start gap-2 py-1 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={options.skipBookMoves}
              disabled={reviewBusy}
              onChange={(event) =>
                setOptions((previous) => ({
                  ...previous,
                  skipBookMoves: event.target.checked,
                }))
              }
              className="mt-0.5 accent-[var(--accent-engine)]"
            />
            <span>
              <span className="block text-[var(--text-main)]">
                Skip engine analysis for book moves
              </span>
              <span className="mt-0.5 block text-[10px] text-[var(--text-muted)]">
                Mark recognized opening moves as book without searching them.
              </span>
            </span>
          </label>
        </div>
      </details>

      {gameActive && (
        <p role="status" className="text-[10px] text-[var(--text-muted)]">
          Finish the engine game first.
        </p>
      )}
      {unsupportedVariant && (
        <p role="status" className="text-[10px] text-[var(--text-warning)]">
          Standard chess only.
        </p>
      )}
      {reviewNeedsRefresh && (
        <p role="status" className="text-[10px] text-[var(--text-muted)]">
          New moves are not included in this review. Run it again to review the full game.
        </p>
      )}
      {error && (
        <p role="alert" className="text-[10px] leading-relaxed text-[var(--accent-danger)]">
          {error}
        </p>
      )}

      {progress && (
        <div>
          <div className="flex justify-between text-[10px] tabular-nums text-[var(--text-muted)]">
            <span>Analyzing positions</span>
            <span>
              {progress.completedPositions}/{progress.totalPositions}
            </span>
          </div>
          <progress
            className="mt-1 h-1 w-full accent-[var(--accent-engine)]"
            max={progress.totalPositions}
            value={progress.completedPositions}
            aria-label="Game review progress"
          />
        </div>
      )}
      {reviewPreparing && (
        <p role="status" className="text-[10px] text-[var(--text-muted)]">
          Checking opening book moves
        </p>
      )}

      {review && (
        <>
          <ReviewEvaluationGraph
            points={evaluationPoints}
            currentNodeId={currentNodeId}
            onNavigate={onNavigate}
          />

          <PanelCard density="normal">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-[var(--text-main)]">
                Move accuracy
              </h4>
              <span className="ui-text-micro rounded-full bg-[var(--bg-surface)] px-2 py-1 text-[var(--text-muted)]">
                Estimated
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                {
                  label: headers.White || "White",
                  accuracy: whiteAccuracy,
                },
                {
                  label: headers.Black || "Black",
                  accuracy: blackAccuracy,
                },
              ].map(({ label, accuracy }) => (
                <div
                  key={label}
                  className="min-w-0 rounded-lg bg-[var(--bg-surface)] px-3 py-2.5"
                >
                  <div className="truncate text-xs text-[var(--text-secondary)]">
                    {label}
                  </div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--text-main)]">
                    {accuracy ? `${accuracy.percentage.toFixed(1)}%` : "—"}
                  </div>
                  <div
                    role="meter"
                    aria-label={`${label} accuracy`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={accuracy?.percentage ?? 0}
                    className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--bg-panel)]"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--accent-engine)] transition-[width] duration-300"
                      style={{
                        width: `${Math.max(0, Math.min(100, accuracy?.percentage ?? 0))}%`,
                      }}
                    />
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {accuracy
                      ? `${accuracy.analyzedMoves} moves analyzed`
                      : "No analyzed moves"}
                  </div>
                </div>
              ))}
            </div>
          </PanelCard>

            {displayedReviewMove && (
              <PanelCard
                as="section"
                density="normal"
                className="space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] font-medium text-[var(--text-main)]">
                    Move details · {displayedReviewMove.moveNumber}
                    {displayedReviewMove.side === "b" ? "…" : "."}{" "}
                    {displayedReviewMove.san}
                  </div>
                  <MoveQualityBadge
                    classification={displayedReviewMove.classification}
                  />
                </div>
                {displayedReviewMove.classification === "book" ? (
                  <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                    Recognized as an opening-book move; engine analysis was skipped.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <ReviewDetail
                        label="Win chance lost"
                        value={
                          displayedReviewMove.winPercentageLoss === null
                            ? "Unavailable"
                            : `${displayedReviewMove.winPercentageLoss.toFixed(1)} pp`
                        }
                      />
                      <ReviewDetail
                        label="Centipawn loss"
                        value={
                          displayedReviewMove.centipawnLoss === null
                            ? "Unavailable for mate transition"
                            : `${displayedReviewMove.centipawnLoss} cp`
                        }
                      />
                      <ReviewDetail
                        label="Position before"
                        value={formatReviewEvaluation(
                          displayedReviewMove.beforeEvaluation,
                          displayedReviewMove.beforeMate,
                        )}
                      />
                      <ReviewDetail
                        label="Position after"
                        value={formatReviewEvaluation(
                          displayedReviewMove.afterEvaluation,
                          displayedReviewMove.afterMate,
                        )}
                      />
                    </div>
                    {bestLine.length > 0 && selectedReviewParent && (
                      <div className="border-t border-[var(--border-subtle)] pt-2">
                        <div className="text-xs text-[var(--text-muted)]">
                          Engine&apos;s best line
                        </div>
                        <VariationLine
                          fen={selectedReviewParent.fen}
                          moves={bestLine}
                          onPreviewMoves={onPreviewMoves}
                          previewSourceFen={currentFen}
                          onMoveClick={
                            onAddEngineVariation
                              ? (moves) =>
                                  onAddEngineVariation(
                                    moves,
                                    selectedReviewParent.id,
                                  )
                              : undefined
                          }
                          onAddLine={
                            onAddEngineVariation
                              ? (moves) =>
                                  onAddEngineVariation(
                                    moves,
                                    selectedReviewParent.id,
                                  )
                              : undefined
                          }
                          addLineLabel="Add line to moves"
                        />
                      </div>
                    )}
                    {alternativeLine.length > 0 && selectedReviewParent && (
                      <div className="border-t border-[var(--border-subtle)] pt-2">
                        <div className="text-xs text-[var(--text-muted)]">
                          Alternative engine line
                        </div>
                        <VariationLine
                          fen={selectedReviewParent.fen}
                          moves={alternativeLine}
                          onPreviewMoves={onPreviewMoves}
                          previewSourceFen={currentFen}
                          onMoveClick={
                            onAddEngineVariation
                              ? (moves) =>
                                  onAddEngineVariation(
                                    moves,
                                    selectedReviewParent.id,
                                  )
                              : undefined
                          }
                          onAddLine={
                            onAddEngineVariation
                              ? (moves) =>
                                  onAddEngineVariation(
                                    moves,
                                    selectedReviewParent.id,
                                  )
                              : undefined
                          }
                          addLineLabel="Add line to moves"
                        />
                      </div>
                    )}
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Engine nodes · before{" "}
                      {displayedReviewMove.beforeNodes?.toLocaleString() ?? "—"}{" "}
                      · after{" "}
                      {displayedReviewMove.afterNodes?.toLocaleString() ?? "—"}
                    </div>
                  </>
                )}
              </PanelCard>
            )}

          <details className="group border-y border-[var(--border-subtle)]">
            <summary className="flex cursor-pointer list-none items-center justify-between py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-main)]">
              Move classification counts
              <ChevronDown
                size={14}
                className="text-[var(--text-muted)] transition-transform group-open:rotate-180"
              />
            </summary>
            <div className="border-t border-[var(--border-subtle)] py-2">
              <div className="grid grid-cols-[1fr_52px_52px] items-center gap-2 pb-2 text-[10px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                <span>Classification</span>
                <span className="truncate text-center">{headers.White || "White"}</span>
                <span className="truncate text-center">{headers.Black || "Black"}</span>
              </div>

              <div className="space-y-0.5">
                {REVIEW_CLASSES.map((classification) => {
                  const whiteCount = summary.sideCounts.w[classification];
                  const blackCount = summary.sideCounts.b[classification];
                  const classificationShare = review?.length
                    ? ((whiteCount + blackCount) / review.length) * 100
                    : 0;

                  return (
                    <div
                      key={classification}
                      className="grid grid-cols-[1fr_52px_52px] items-center gap-2 rounded-md px-2 py-1.5 transition hover:bg-[var(--bg-hover)]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <MoveQualityBadge classification={classification} />
                        <button
                          type="button"
                          disabled={whiteCount + blackCount === 0}
                          aria-label={`Go to next ${classification} move`}
                          onClick={() => navigateToNext(classification)}
                          className="min-w-0 flex-1 rounded text-left text-xs capitalize text-[var(--text-secondary)] hover:text-[var(--text-main)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)] disabled:cursor-default disabled:opacity-70"
                        >
                          {classification}
                          <span className="mt-1 block h-0.5 overflow-hidden rounded-full bg-[var(--bg-panel)]">
                            <span
                              className="block h-full rounded-full bg-[var(--accent-engine)]/65"
                              style={{ width: `${classificationShare}%` }}
                            />
                          </span>
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={whiteCount === 0}
                        aria-label={`Go to next White ${classification} move`}
                        onClick={() => navigateToNext(classification, "w")}
                        className="rounded text-center font-mono text-xs tabular-nums text-[var(--text-main)] hover:bg-white/[0.06] disabled:cursor-default disabled:opacity-60"
                      >
                        {whiteCount}
                      </button>

                      <button
                        type="button"
                        disabled={blackCount === 0}
                        aria-label={`Go to next Black ${classification} move`}
                        onClick={() => navigateToNext(classification, "b")}
                        className="rounded text-center font-mono text-xs tabular-nums text-[var(--text-main)] hover:bg-white/[0.06] disabled:cursor-default disabled:opacity-60"
                      >
                        {blackCount}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </details>
        </>
      )}

      <EngineLogs
        logs={engineLogs}
        error={engineLogsError}
        onClear={onClearEngineLogs}
      />
    </section>
  );
}

function errorMessage(reason: unknown) {
  if (typeof reason === "string") return reason;
  if (reason instanceof Error) return reason.message;
  return "Could not review this game.";
}

function ReviewDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-md bg-[var(--bg-surface)] px-2.5 py-2">
      <div className="text-xs text-[var(--text-muted)]">{label}</div>
      <div className="mt-1 truncate font-mono text-xs tabular-nums text-[var(--text-main)]">
        {value}
      </div>
    </div>
  );
}

function formatReviewEvaluation(
  centipawns: number | null,
  mate: number | null | undefined,
): string {
  if (mate != null) {
    const sign = mate > 0 ? "+" : mate < 0 ? "-" : "";
    return `${sign}M${Math.abs(mate)}`;
  }
  if (centipawns === null) return "Unavailable";
  const pawns = centipawns / 100;
  return `${pawns > 0 ? "+" : ""}${pawns.toFixed(2)}`;
}

