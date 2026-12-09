import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Chess, type Square } from "chess.js";
import type {
  AnnotationColor,
  BoardArrow,
  BoardHighlight,
  PromotionPiece,
  SetupPiece,
} from "../logic/types";
import { computeArrowGeometry, FILES, getSquareCenter } from "../logic/boardArrows";

type Props = {
  game: Chess;
  premoveColor: "w" | "b" | null;
  setupMode: boolean;
  flipped: boolean;
  onMove: (from: Square, to: Square, promotion?: PromotionPiece) => void;
  onPremove?: (from: Square, to: Square, promotion?: PromotionPiece) => void;
  autoQueen: boolean;
  dragToMove: boolean;
  clearAnnotationsOnLeftClick: boolean;
  arrows: BoardArrow[];
  highlights: BoardHighlight[];
  annotationColors: Record<AnnotationColor, string>;
  onSetupSquareClick: (square: Square) => void;
  onAnnotate: (annotations: {
    arrows: BoardArrow[];
    highlights: BoardHighlight[];
  }) => void;
  lastMoveKey: string | null;
};

type PendingPromotion = {
  from: Square;
  to: Square;
  color: "w" | "b";
  isPremove: boolean;
};

type DrawingStart = {
  square: Square;
  color: AnnotationColor;
};

type PieceDragStart = {
  square: Square;
  pointerId: number;
  clientX: number;
  clientY: number;
  piece: SetupPiece;
};

type PieceDragPreview = {
  square: Square;
  piece: SetupPiece;
};

const NO_LEGAL_TARGETS: ReadonlySet<Square> = new Set();

export default function useChessBoardInteraction({
  game,
  premoveColor,
  setupMode,
  flipped,
  onMove,
  onPremove,
  autoQueen,
  dragToMove,
  clearAnnotationsOnLeftClick,
  arrows,
  highlights,
  annotationColors,
  onSetupSquareClick,
  onAnnotate,
  lastMoveKey,
}: Props) {
  const premoveGame = useMemo(() => {
    if (!premoveColor || game.turn() === premoveColor) return null;
    const fen = game.fen().split(" ");
    fen[1] = premoveColor;
    try {
      return new Chess(fen.join(" "));
    } catch {
      return null;
    }
  }, [game, premoveColor]);
  const interactionGame = premoveGame ?? game;
  const isPremoveTurn = premoveGame !== null;
  const [selected, setSelected] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] =
    useState<PendingPromotion | null>(null);
  const [dragPreview, setDragPreview] = useState<PieceDragPreview | null>(null);
  const [dragTargetSquare, setDragTargetSquare] = useState<Square | null>(null);
  const [invalidDropSquare, setInvalidDropSquare] = useState<Square | null>(null);
  const [drawingPreviewVisible, setDrawingPreviewVisible] = useState(false);
  const invalidDropTimer = useRef<number | null>(null);
  const pointerFrom = useRef<Square | null>(null);
  const drawingStart = useRef<DrawingStart | null>(null);
  const drawingPointerId = useRef<number | null>(null);
  const dragStart = useRef<PieceDragStart | null>(null);
  const isDragging = useRef(false);
  const pointerPosition = useRef<{ x: number; y: number } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const boardBounds = useRef<DOMRect | null>(null);
  const dragPreviewRef = useRef<HTMLDivElement>(null);
  const dragPreviewFrame = useRef<number | null>(null);
  const annotationPreviewRef = useRef<SVGGElement>(null);
  const annotationPreviewSquareRef = useRef<SVGRectElement>(null);
  const annotationPreviewShaftRef = useRef<SVGPathElement>(null);
  const annotationPreviewHeadRef = useRef<SVGPathElement>(null);
  const suppressClick = useRef(false);
  const draggedMove = useRef<string | null>(null);

  useEffect(() => {
    const hadDragPreview = isDragging.current;
    setSelected(null);
    setPendingPromotion(null);
    drawingStart.current = null;
    drawingPointerId.current = null;
    dragStart.current = null;
    boardBounds.current = null;
    isDragging.current = false;
    if (hadDragPreview) setDragPreview(null);
    setDragTargetSquare(null);
    setInvalidDropSquare(null);
    if (invalidDropTimer.current !== null) {
      window.clearTimeout(invalidDropTimer.current);
      invalidDropTimer.current = null;
    }
    setDrawingPreviewVisible(false);
  }, [game]);

  useEffect(() => {
    function clearPointerState() {
      const hadDragPreview = isDragging.current;
      const hadDrawingPreview = drawingStart.current !== null;
      pointerFrom.current = null;
      drawingStart.current = null;
      drawingPointerId.current = null;
      dragStart.current = null;
      boardBounds.current = null;
      pointerPosition.current = null;
      isDragging.current = false;
      if (hadDragPreview) setDragPreview(null);
      setDragTargetSquare(null);
      if (hadDrawingPreview) setDrawingPreviewVisible(false);
    }

    window.addEventListener("pointerup", clearPointerState);
    window.addEventListener("pointercancel", clearPointerState);
    return () => {
      window.removeEventListener("pointerup", clearPointerState);
      window.removeEventListener("pointercancel", clearPointerState);
      if (dragPreviewFrame.current !== null) {
        window.cancelAnimationFrame(dragPreviewFrame.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!pendingPromotion) return;

    const fromSquare = pendingPromotion.from;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPendingPromotion(null);
        setSelected(fromSquare);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingPromotion]);

  useEffect(
    () => () => {
      if (invalidDropTimer.current !== null) {
        window.clearTimeout(invalidDropTimer.current);
      }
    },
    [],
  );

  const legalTargetsBySource = useMemo(() => {
    if (setupMode) return new Map<Square, Set<Square>>();

    const map = new Map<Square, Set<Square>>();
    for (const move of interactionGame.moves({ verbose: true })) {
      const targets = map.get(move.from) ?? new Set<Square>();
      targets.add(move.to);
      map.set(move.from, targets);
    }
    return map;
  }, [interactionGame, setupMode]);

  const legalTargets = useMemo(() => {
    const source = dragPreview?.square ?? selected;
    if (!source) return NO_LEGAL_TARGETS;
    return legalTargetsBySource.get(source) ?? NO_LEGAL_TARGETS;
  }, [dragPreview?.square, legalTargetsBySource, selected]);

  const positionDragPreview = useCallback((clientX: number, clientY: number) => {
    pointerPosition.current = { x: clientX, y: clientY };
    if (dragPreviewFrame.current !== null) return;

    dragPreviewFrame.current = window.requestAnimationFrame(() => {
      dragPreviewFrame.current = null;
      const board = boardRef.current;
      const preview = dragPreviewRef.current;
      const position = pointerPosition.current;
      if (!board || !preview || !position) return;

      const bounds = boardBounds.current ?? board.getBoundingClientRect();
      const size = bounds.width / 8;
      const dimension = `${size}px`;
      if (preview.style.width !== dimension) preview.style.width = dimension;
      if (preview.style.height !== dimension) preview.style.height = dimension;
      const centerX = Math.min(
        Math.max(position.x, bounds.left + size / 2),
        bounds.right - size / 2,
      );
      const centerY = Math.min(
        Math.max(position.y, bounds.top + size / 2),
        bounds.bottom - size / 2,
      );
      preview.style.transform = `translate3d(${centerX - bounds.left - size / 2}px, ${centerY - bounds.top - size / 2}px, 0) scale(1.05)`;
    });
  }, []);

  useLayoutEffect(() => {
    const position = pointerPosition.current;
    if (dragPreview && position) {
      positionDragPreview(position.x, position.y);
    }
  }, [dragPreview, positionDragPreview]);

  const submitMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (isPremoveTurn) onPremove?.(from, to, promotion);
      else onMove(from, to, promotion);
    },
    [isPremoveTurn, onMove, onPremove],
  );

  const requestMove = useCallback((from: Square, to: Square) => {
    const piece = game.get(from);
    const promotes =
      piece?.type === "p" &&
      ((piece.color === "w" && to.endsWith("8")) ||
        (piece.color === "b" && to.endsWith("1")));

    if (promotes && piece) {
      if (autoQueen) {
        submitMove(from, to, "q");
      } else {
        setPendingPromotion({
          from,
          to,
          color: piece.color,
          isPremove: isPremoveTurn,
        });
      }
    } else {
      submitMove(from, to);
    }

    setSelected(null);
  }, [autoQueen, game, isPremoveTurn, submitMove]);

  const choosePromotion = useCallback((promotion: PromotionPiece) => {
    if (!pendingPromotion) return;

    suppressClick.current = false;
    if (pendingPromotion.isPremove) {
      onPremove?.(pendingPromotion.from, pendingPromotion.to, promotion);
    } else {
      onMove(pendingPromotion.from, pendingPromotion.to, promotion);
    }
    setPendingPromotion(null);
  }, [onMove, onPremove, pendingPromotion]);

  const clickSquare = useCallback((square: Square) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }

    if (
      clearAnnotationsOnLeftClick &&
      (highlights.length > 0 || arrows.length > 0) &&
      !highlights.some((highlight) => highlight.square === square)
    ) {
      onAnnotate({ arrows: [], highlights: [] });
    }

    if (pendingPromotion) {
      setPendingPromotion(null);
      setSelected(null);
    }

    const piece = game.get(square);

    if (selected) {
      if (selected === square) {
        setSelected(null);
        return;
      }

      if (legalTargets.has(square)) {
        requestMove(selected, square);
        return;
      }

      if (piece?.color === interactionGame.turn()) {
        setSelected(square);
        return;
      }

      setSelected(null);
      return;
    }

    if (piece?.color === interactionGame.turn()) {
      setSelected(square);
    }
  }, [
    arrows,
    clearAnnotationsOnLeftClick,
    game,
    highlights,
    interactionGame,
    legalTargets,
    onAnnotate,
    pendingPromotion,
    requestMove,
    selected,
  ]);

  const handlePointerDown = useCallback((
    event: ReactPointerEvent<HTMLButtonElement>,
    square: Square,
  ) => {
    suppressClick.current = false;
    setDragTargetSquare(null);
    setInvalidDropSquare(null);
    if (invalidDropTimer.current !== null) {
      window.clearTimeout(invalidDropTimer.current);
      invalidDropTimer.current = null;
    }
    if (setupMode) return;
    if (event.button === 2) {
      event.preventDefault();
      boardBounds.current = boardRef.current?.getBoundingClientRect() ?? null;
      drawingStart.current = {
        square,
        color: annotationColor(event),
      };
      drawingPointerId.current = event.pointerId;
      setDrawingPreviewVisible(true);
      pointerFrom.current = null;
      return;
    }
    if (event.button !== 0) return;
    if (!dragToMove) return;
    const piece = game.get(square);
    pointerFrom.current = piece ? square : null;
    if (piece) {
      boardBounds.current = boardRef.current?.getBoundingClientRect() ?? null;
      dragStart.current = {
        square,
        pointerId: event.pointerId,
        clientX: event.clientX,
        clientY: event.clientY,
        piece: { color: piece.color, type: piece.type },
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }, [dragToMove, game, setupMode]);

  const squareAtPointer = useCallback((
    clientX: number,
    clientY: number,
  ): Square | null => {
    const bounds =
      boardBounds.current ?? boardRef.current?.getBoundingClientRect();
    if (
      !bounds ||
      clientX < bounds.left ||
      clientX >= bounds.right ||
      clientY < bounds.top ||
      clientY >= bounds.bottom
    ) {
      return null;
    }

    const col = Math.floor(((clientX - bounds.left) / bounds.width) * 8);
    const row = Math.floor(((clientY - bounds.top) / bounds.height) * 8);
    const file = FILES[flipped ? 7 - col : col];
    const rank = flipped ? row + 1 : 8 - row;
    return `${file}${rank}` as Square;
  }, [flipped]);

  const updateAnnotationPreview = useCallback((
    clientX: number,
    clientY: number,
  ) => {
    const drawing = drawingStart.current;
    const group = annotationPreviewRef.current;
    if (!drawing || !group) return;

    const target = squareAtPointer(clientX, clientY);
    if (!target) {
      group.style.display = "none";
      return;
    }

    group.style.display = "";
    const color = annotationColors[drawing.color];
    const squarePreview = annotationPreviewSquareRef.current;
    const shaft = annotationPreviewShaftRef.current;
    const head = annotationPreviewHeadRef.current;
    if (!squarePreview || !shaft || !head) return;

    if (target === drawing.square) {
      const center = getSquareCenter(target, flipped);
      squarePreview.setAttribute("x", String(center.x - 50));
      squarePreview.setAttribute("y", String(center.y - 50));
      squarePreview.setAttribute("fill", color);
      squarePreview.style.display = "";
      shaft.style.display = "none";
      head.style.display = "none";
      return;
    }

    const geometry = computeArrowGeometry(drawing.square, target, flipped);
    squarePreview.style.display = "none";
    shaft.setAttribute("d", geometry.shaftPath);
    shaft.setAttribute("stroke", color);
    shaft.style.display = "";
    head.setAttribute("d", geometry.headPath);
    head.setAttribute("fill", color);
    head.style.display = "";
  }, [annotationColors, flipped, squareAtPointer]);

  const handlePointerMove = useCallback((
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (
      drawingStart.current &&
      event.pointerId === drawingPointerId.current
    ) {
      updateAnnotationPreview(event.clientX, event.clientY);
      return;
    }

    const start = dragStart.current;
    if (!start || event.pointerId !== start.pointerId) return;

    if (!isDragging.current) {
      if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 4) {
        return;
      }

      isDragging.current = true;
      setDragPreview({ square: start.square, piece: start.piece });
    }

    positionDragPreview(event.clientX, event.clientY);
    const targetSquare = squareAtPointer(event.clientX, event.clientY);
    setDragTargetSquare((previous) =>
      previous === targetSquare ? previous : targetSquare,
    );
  }, [positionDragPreview, squareAtPointer, updateAnnotationPreview]);

  const handlePointerUp = useCallback((
    event: ReactPointerEvent<HTMLButtonElement>,
    square: Square,
  ) => {
    if (setupMode) return;
    if (isDragging.current) {
      const from = pointerFrom.current;
      const pointerSquare = squareAtPointer(event.clientX, event.clientY);
      const to = pointerSquare ?? square;
      pointerFrom.current = null;
      dragStart.current = null;
      isDragging.current = false;
      boardBounds.current = null;
      setDragPreview(null);
      setDragTargetSquare(null);
      suppressClick.current = true;

      if (from && from !== to && legalTargetsBySource.get(from)?.has(to)) {
        draggedMove.current = `${from}-${to}`;
        requestMove(from, to);
      } else if (from && from !== to && pointerSquare) {
        setInvalidDropSquare(pointerSquare);
        invalidDropTimer.current = window.setTimeout(() => {
          setInvalidDropSquare((current) =>
            current === pointerSquare ? null : current,
          );
          invalidDropTimer.current = null;
        }, 360);
        setSelected(from);
      } else if (from) {
        setSelected(from);
      }
      return;
    }

    const drawing = drawingStart.current;
    if (drawing) {
      drawingStart.current = null;
      drawingPointerId.current = null;
      setDrawingPreviewVisible(false);
      if (drawing.square === square) {
        const existing = highlights.find((highlight) => highlight.square === square);
        onAnnotate({
          arrows,
          highlights: existing?.color === drawing.color
            ? highlights.filter((highlight) => highlight.square !== square)
            : [
                ...highlights.filter((highlight) => highlight.square !== square),
                { square, color: drawing.color },
              ],
        });
      } else {
        const existing = arrows.find(
          (arrow) => arrow.from === drawing.square && arrow.to === square,
        );
        onAnnotate({
          highlights,
          arrows: existing?.color === drawing.color
            ? arrows.filter(
                (arrow) => arrow.from !== drawing.square || arrow.to !== square,
              )
            : [
                ...arrows.filter(
                  (arrow) => arrow.from !== drawing.square || arrow.to !== square,
                ),
                { from: drawing.square, to: square, color: drawing.color },
              ],
        });
      }
      return;
    }

    const from = pointerFrom.current;
    pointerFrom.current = null;

    if (!from || from === square) return;

    if (legalTargetsBySource.get(from)?.has(square)) {
      suppressClick.current = true;
      requestMove(from, square);
    }
  }, [
    arrows,
    highlights,
    legalTargetsBySource,
    onAnnotate,
    requestMove,
    setupMode,
    squareAtPointer,
  ]);

  const handleSquareClick = useCallback((square: Square) => {
    if (setupMode) onSetupSquareClick(square);
    else clickSquare(square);
  }, [clickSquare, onSetupSquareClick, setupMode]);

  const handlePointerCancel = useCallback(() => {
    pointerFrom.current = null;
    drawingStart.current = null;
    drawingPointerId.current = null;
    dragStart.current = null;
    isDragging.current = false;
    boardBounds.current = null;
    setDragPreview(null);
    setDragTargetSquare(null);
    setDrawingPreviewVisible(false);
  }, []);

  useEffect(() => {
    if (
      pendingPromotion === null &&
      draggedMove.current !== null &&
      draggedMove.current !== lastMoveKey
    ) {
      draggedMove.current = null;
    }
  }, [lastMoveKey, pendingPromotion]);

  return {
    selected,
    pendingPromotion,
    dragPreview,
    dragTargetSquare,
    invalidDropSquare,
    drawingPreviewVisible,
    legalTargets,
    boardRef,
    dragPreviewRef,
    annotationPreviewRef,
    annotationPreviewSquareRef,
    annotationPreviewShaftRef,
    annotationPreviewHeadRef,
    handlePointerMove,
    handlePointerDown,
    handlePointerUp,
    handlePointerCancel,
    handleSquareClick,
    choosePromotion,
    skipPieceMoveAnimation:
      lastMoveKey !== null && draggedMove.current === lastMoveKey,
  };
}

function annotationColor(
  event: ReactPointerEvent<HTMLButtonElement>,
): AnnotationColor {
  if (event.altKey) return "blue";
  if (event.ctrlKey || event.metaKey) return "red";
  if (event.shiftKey) return "yellow";
  return "green";
}
