import { Chess, DEFAULT_POSITION } from "chess.js";
import type { EngineScore } from "../../engines/types";
import type {
  AnnotationColor,
  BoardArrow,
  BoardHighlight,
  PgnEngineEvaluation,
  PositionNode,
  PositionTree,
} from "./types";
import { parsePgnClock } from "./pgnClock";

const ROOT_ID = "root";
const RESULT_MARKERS = new Set(["1-0", "0-1", "1/2-1/2", "*"]);
const TAG_ORDER = ["Event", "Site", "Date", "Round", "White", "Black", "Result"];
const SYMBOLIC_NAGS: Record<string, string> = {
  "!": "$1",
  "?": "$2",
  "!!": "$3",
  "??": "$4",
  "!?": "$5",
  "?!": "$6",
};
const NAG_SYMBOLS: Record<string, string> = Object.fromEntries(
  Object.entries(SYMBOLIC_NAGS).map(([symbol, code]) => [code, symbol]),
);
const ANNOTATION_CODES: Record<AnnotationColor, string> = {
  green: "G",
  yellow: "Y",
  red: "R",
  blue: "B",
};
const CODE_ANNOTATIONS: Record<string, AnnotationColor> = {
  G: "green",
  Y: "yellow",
  R: "red",
  B: "blue",
};

export type PgnHeaders = Record<string, string>;

export type ImportedPgn = {
  tree: PositionTree;
  headers: PgnHeaders;
};

export function formatNag(annotation: string): string {
  return NAG_SYMBOLS[annotation] ?? annotation;
}

type PgnToken =
  | { type: "header"; key: string; value: string }
  | { type: "comment"; value: string }
  | { type: "word"; value: string }
  | { type: "open" }
  | { type: "close" };

export function createDefaultPgnHeaders(startFen = DEFAULT_POSITION): PgnHeaders {
  const headers: PgnHeaders = {
    Event: "?",
    Site: "?",
    Date: "????.??.??",
    Round: "?",
    White: "?",
    Black: "?",
    Result: "*",
    Player: "White",
  };

  if (startFen !== DEFAULT_POSITION) {
    headers.SetUp = "1";
    headers.FEN = startFen;
  }

  return headers;
}

export function parsePgn(source: string): ImportedPgn {
  const tokens = tokenize(source);
  if (tokens.length === 0) throw new Error("Enter PGN text to import.");

  const parsedHeaders: PgnHeaders = {};
  const tree: PositionTree = {};
  const startFen = getStartFen(tokens, parsedHeaders);
  const startingGame = new Chess(startFen);
  tree[ROOT_ID] = {
    id: ROOT_ID,
    fen: startingGame.fen(),
    san: null,
    parentId: null,
    children: [],
  };

  const variations: Array<{ parentId: string; lastMoveId: string | null }> = [];
  let currentParentId = ROOT_ID;
  let lastMoveId: string | null = null;
  let nextId = 0;
  let hasMovetext = false;
  let resultMarker: string | null = null;

  for (const token of tokens) {
    if (token.type === "header") {
      if (hasMovetext) {
        throw new Error("Only one PGN game can be imported at a time.");
      }
      parsedHeaders[token.key] = token.value;
      continue;
    }

    if (token.type === "comment") {
      const target = tree[lastMoveId ?? currentParentId];
      const {
        comment,
        clock,
        arrows,
        highlights,
        engineEvaluations,
      } = parseCommentAnnotations(token.value);
      if (comment) {
        target.comment = target.comment
          ? `${target.comment}\n${comment}`
          : comment;
      }
      if (clock) target.clock = clock;
      if (engineEvaluations.length > 0) {
        target.engineEvaluations = [
          ...(target.engineEvaluations ?? []),
          ...engineEvaluations,
        ];
      }
      if (arrows.length > 0) {
        target.arrows = [...(target.arrows ?? []), ...arrows];
      }
      if (highlights.length > 0) {
        target.highlights = [...(target.highlights ?? []), ...highlights];
      }
      continue;
    }

    if (token.type === "open") {
      if (!lastMoveId) {
        throw new Error("A PGN variation must follow a move.");
      }
      const previousMove = tree[lastMoveId];
      if (!previousMove.parentId) {
        throw new Error("The PGN variation has no starting position.");
      }
      variations.push({ parentId: currentParentId, lastMoveId });
      currentParentId = previousMove.parentId;
      lastMoveId = null;
      continue;
    }

    if (token.type === "close") {
      const outerLine = variations.pop();
      if (!outerLine) throw new Error("PGN contains an unmatched closing parenthesis.");
      currentParentId = outerLine.parentId;
      lastMoveId = outerLine.lastMoveId;
      continue;
    }

    let word = token.value;
    if (/^\d+\.{1,3}$/.test(word) || word === "e.p." || word === "ep") {
      continue;
    }

    const numberedMove = word.match(/^\d+\.{1,3}(.*)$/);
    if (numberedMove) word = numberedMove[1];
    if (!word) continue;

    if (RESULT_MARKERS.has(word)) {
      if (variations.length === 0) resultMarker = word;
      continue;
    }

    const symbolicNag = SYMBOLIC_NAGS[word];
    if (symbolicNag) {
      if (!lastMoveId) throw new Error("A PGN annotation must follow a move.");
      const node = tree[lastMoveId];
      node.annotations = [...(node.annotations ?? []), symbolicNag];
      continue;
    }

    if (/^\$\d+$/.test(word)) {
      if (!lastMoveId) throw new Error("A PGN annotation must follow a move.");
      const node = tree[lastMoveId];
      node.annotations = [...(node.annotations ?? []), word];
      continue;
    }

    hasMovetext = true;
    const { san, annotations } = splitAnnotations(word);
    if (!san) throw new Error("PGN contains an empty move.");

    const parent = tree[currentParentId];
    let game: Chess;
    let played;
    try {
      game = new Chess(parent.fen);
      played = game.move(san, { strict: false });
    } catch (reason) {
      const detail = reason instanceof Error ? `: ${reason.message}` : "";
      throw new Error(`Invalid PGN move "${san}"${detail}`);
    }

    const id = `position-${++nextId}`;
    const node: PositionNode = {
      id,
      fen: game.fen(),
      san: played.san,
      parentId: currentParentId,
      children: [],
      ...(annotations.length > 0 ? { annotations } : {}),
    };
    tree[currentParentId].children.push(id);
    tree[id] = node;
    currentParentId = id;
    lastMoveId = id;
  }

  if (variations.length > 0) {
    throw new Error("PGN contains an unclosed variation.");
  }

  const headers = {
    ...createDefaultPgnHeaders(tree[ROOT_ID].fen),
    ...parsedHeaders,
  };
  if (resultMarker) headers.Result = resultMarker;
  if (!RESULT_MARKERS.has(headers.Result)) {
    throw new Error(`Invalid PGN result "${headers.Result}".`);
  }

  return { tree, headers };
}

export function removeMoveBranch(tree: PositionTree, nodeId: string): PositionTree {
  const node = tree[nodeId];
  if (!node?.parentId) return tree;

  const removed = new Set<string>();
  const pending = [nodeId];
  while (pending.length > 0) {
    const removedId = pending.pop();
    if (!removedId || removed.has(removedId)) continue;
    removed.add(removedId);
    pending.push(...(tree[removedId]?.children ?? []));
  }

  const nextTree: PositionTree = {};
  for (const [id, item] of Object.entries(tree)) {
    if (removed.has(id)) continue;
    nextTree[id] =
      id === node.parentId
        ? { ...item, children: item.children.filter((child) => child !== nodeId) }
        : item;
  }
  return nextTree;
}

export function serializePgn(tree: PositionTree, headers: PgnHeaders): string {
  const root = tree[ROOT_ID];
  if (!root || root.parentId !== null) {
    throw new Error("Cannot export PGN: the position tree has no root.");
  }

  const exportHeaders = {
    ...createDefaultPgnHeaders(root.fen),
    ...headers,
  };
  if (root.fen !== DEFAULT_POSITION) {
    exportHeaders.SetUp = "1";
    exportHeaders.FEN = root.fen;
  } else {
    delete exportHeaders.SetUp;
    delete exportHeaders.FEN;
  }
  if (!RESULT_MARKERS.has(exportHeaders.Result)) exportHeaders.Result = "*";

  const headerKeys = [
    ...TAG_ORDER.filter((key) => key in exportHeaders),
    ...Object.keys(exportHeaders).filter((key) => !TAG_ORDER.includes(key)),
  ];
  const headerLines = headerKeys.map((key) => {
    const value = exportHeaders[key].replace(/[\r\n]+/g, " ");
    const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return `[${key} "${escaped}"]`;
  });

  let movetext = "";
  const rootComment = nodeComment(root);
  if (rootComment) movetext = formatComment(rootComment);
  if (root.children.length > 0) {
    const [mainlineId, ...rootVariations] = root.children;
    movetext = [movetext, renderLine(mainlineId, rootVariations, tree)]
      .filter(Boolean)
      .join(" ");
  }
  movetext = [movetext, exportHeaders.Result].filter(Boolean).join(" ");

  return `${headerLines.join("\n")}\n\n${movetext}`;
}

function getStartFen(tokens: PgnToken[], headers: PgnHeaders): string {
  let hasMovetext = false;
  for (const token of tokens) {
    if (token.type === "header") {
      if (hasMovetext) {
        throw new Error("Only one PGN game can be imported at a time.");
      }
      headers[token.key] = token.value;
    } else if (token.type === "word" && !RESULT_MARKERS.has(token.value)) {
      if (!/^\d+\.{1,3}$/.test(token.value)) hasMovetext = true;
    }
  }

  if (headers.SetUp === "1" && !headers.FEN) {
    throw new Error('PGN tag "SetUp" requires a "FEN" tag.');
  }
  return headers.FEN || DEFAULT_POSITION;
}

function tokenize(source: string): PgnToken[] {
  const tokens: PgnToken[] = [];
  let index = 0;

  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    if (char === ";") {
      const end = source.indexOf("\n", index);
      const commentEnd = end === -1 ? source.length : end;
      tokens.push({ type: "comment", value: source.slice(index + 1, commentEnd).trim() });
      index = commentEnd;
      continue;
    }

    if (char === "{") {
      let value = "";
      index += 1;
      let closed = false;
      while (index < source.length) {
        if (source[index] === "\\" && source[index + 1] === "}") {
          value += "}";
          index += 2;
        } else if (source[index] === "}") {
          index += 1;
          closed = true;
          break;
        } else {
          value += source[index];
          index += 1;
        }
      }
      if (!closed) throw new Error("PGN contains an unclosed comment.");
      tokens.push({ type: "comment", value: value.trim() });
      continue;
    }

    if (char === "[") {
      if (
        source.slice(index, index + 10).toLowerCase() === "[%c_effect" &&
        /[\s\]]/.test(source[index + 10] ?? "]")
      ) {
        const end = source.indexOf("]", index + 10);
        if (end !== -1) {
          index = end + 1;
          continue;
        }
      }
      const { token, nextIndex } = readHeader(source, index);
      tokens.push(token);
      index = nextIndex;
      continue;
    }

    if (char === "(" || char === ")") {
      tokens.push({ type: char === "(" ? "open" : "close" });
      index += 1;
      continue;
    }

    const start = index;
    while (
      index < source.length &&
      !/\s/.test(source[index]) &&
      !";{}()[]".includes(source[index])
    ) {
      index += 1;
    }
    if (start === index) {
      throw new Error(`Unexpected character "${source[index]}" in PGN.`);
    }
    tokens.push({ type: "word", value: source.slice(start, index) });
  }

  return tokens;
}

function readHeader(source: string, start: number): {
  token: Extract<PgnToken, { type: "header" }>;
  nextIndex: number;
} {
  let index = start + 1;
  while (/\s/.test(source[index] ?? "")) index += 1;
  const keyStart = index;
  while (index < source.length && /[A-Za-z0-9_]/.test(source[index])) index += 1;
  const key = source.slice(keyStart, index);
  if (!key) throw new Error("PGN contains a tag with no name.");

  while (/\s/.test(source[index] ?? "")) index += 1;
  if (source[index] !== '"') throw new Error(`PGN tag "${key}" must have a quoted value.`);
  index += 1;

  let value = "";
  let closedValue = false;
  while (index < source.length) {
    const char = source[index];
    if (char === "\\" && index + 1 < source.length) {
      const next = source[index + 1];
      value += next === '"' || next === "\\" ? next : `\\${next}`;
      index += 2;
    } else if (char === '"') {
      index += 1;
      closedValue = true;
      break;
    } else {
      value += char;
      index += 1;
    }
  }
  if (!closedValue) throw new Error(`PGN tag "${key}" has an unclosed value.`);
  while (/\s/.test(source[index] ?? "")) index += 1;
  if (source[index] !== "]") throw new Error(`PGN tag "${key}" is missing a closing bracket.`);

  return {
    token: { type: "header", key, value },
    nextIndex: index + 1,
  };
}

function splitAnnotations(word: string): { san: string; annotations: string[] } {
  const annotations: string[] = [];
  let san = word;
  const suffixPattern = /(!!|\?\?|!\?|\?!|!|\?)$/;

  while (true) {
    const match = san.match(suffixPattern);
    if (!match) break;
    annotations.unshift(SYMBOLIC_NAGS[match[1]]);
    san = san.slice(0, -match[1].length);
  }

  return { san, annotations };
}

function renderLine(
  startId: string,
  initialVariations: string[],
  tree: PositionTree,
): string {
  const parts: string[] = [];
  let currentId: string | undefined = startId;
  let firstMove = true;

  while (currentId) {
    const node: PositionNode | undefined = tree[currentId];
    if (!node?.parentId) throw new Error(`Cannot export PGN: missing parent for "${currentId}".`);
    const parent = tree[node.parentId];
    if (!parent) throw new Error(`Cannot export PGN: missing position "${node.parentId}".`);

    const before = new Chess(parent.fen);
    if (before.turn() === "w") {
      parts.push(`${before.moveNumber()}.`);
    } else if (firstMove) {
      parts.push(`${before.moveNumber()}...`);
    }
    parts.push(node.san ?? "");
    for (const annotation of node.annotations ?? []) parts.push(annotation);
    const comment = nodeComment(node);
    if (comment) parts.push(formatComment(comment));

    const variations = firstMove
      ? initialVariations
      : parent.children.filter((id) => id !== currentId);
    for (const variationId of variations) {
      parts.push(`(${renderLine(variationId, [], tree)})`);
    }

    currentId = node.children[0];
    firstMove = false;
  }

  return parts.filter(Boolean).join(" ");
}

function formatComment(comment: string): string {
  const normalized = comment.replace(/\r\n?/g, "\n");
  if (!normalized.includes("}")) return `{${normalized}}`;
  return normalized
    .split("\n")
    .map((line) => `; ${line}`)
    .join("\n") + "\n";
}

function nodeComment(node: PositionNode): string {
  const parts: string[] = [];
  if (node.comment) parts.push(node.comment);
  for (const evaluation of node.engineEvaluations ?? []) {
    parts.push(
      [
        `[%eval ${formatPgnEvaluation(evaluation.score)}]`,
        ...(evaluation.depth ? [`[%depth ${evaluation.depth}]`] : []),
        ...(evaluation.engine ? [`[%engine ${evaluation.engine}]`] : []),
      ].join(" "),
    );
  }
  if (node.clock) parts.push(`[%clk ${node.clock}]`);
  if (node.arrows?.length) {
    parts.push(
      `[%cal ${node.arrows
        .map((arrow) => `${ANNOTATION_CODES[arrow.color]}${arrow.from}${arrow.to}`)
        .join(",")}]`,
    );
  }
  if (node.highlights?.length) {
    parts.push(
      `[%csl ${node.highlights
        .map((highlight) => `${ANNOTATION_CODES[highlight.color]}${highlight.square}`)
        .join(",")}]`,
    );
  }
  return parts.join(" ");
}

export function formatPgnEvaluation(score: EngineScore): string {
  if (score.kind === "mate") return `#${score.value}`;
  const pawns = (score.value / 100).toFixed(2);
  return score.value > 0 ? `+${pawns}` : pawns;
}

function parseCommentAnnotations(value: string): {
  comment: string;
  clock: string | null;
  arrows: BoardArrow[];
  highlights: BoardHighlight[];
  engineEvaluations: PgnEngineEvaluation[];
} {
  const arrows: BoardArrow[] = [];
  const highlights: BoardHighlight[] = [];
  const engineEvaluations: PgnEngineEvaluation[] = [];
  let clock: string | null = null;
  let comment = stripChessComEffectTags(stripPgnMoveTimingTags(value)).replace(
    /\[%clk\s+([^\]]+)\]/gi,
    (tag, content: string) => {
      const parsed = parsePgnClock(content);
      if (!parsed) return tag;
      clock = parsed;
      return "";
    },
  );
  comment = comment.replace(
    /\[%eval\s+([^\]]+)\](?:\s*\[%depth\s+([^\]]+)\])?(?:\s*\[%engine\s+([^\]]+)\])?/gi,
    (tag, rawScore: string, rawDepth?: string, rawEngine?: string) => {
      const score = parsePgnEvaluation(rawScore);
      if (!score) return tag;
      const parsedDepth = rawDepth ? Number(rawDepth.trim()) : null;
      engineEvaluations.push({
        score,
        depth:
          parsedDepth !== null &&
          Number.isSafeInteger(parsedDepth) &&
          parsedDepth > 0
            ? parsedDepth
            : null,
        engine: rawEngine?.trim() || null,
      });
      return "";
    },
  );
  comment = comment.replace(/\[%depth\s+[^\]]+\]|\[%engine\s+[^\]]+\]/gi, "");
  comment = comment.replace(/\[%cal\s+([^\]]+)\]/g, (tag, content: string) => {
    const parsed = content.split(",").map((item) => {
      const match = item.trim().match(/^([GYRB])([a-h][1-8])([a-h][1-8])$/);
      if (!match) return null;
      return {
        from: match[2] as BoardArrow["from"],
        to: match[3] as BoardArrow["to"],
        color: CODE_ANNOTATIONS[match[1]],
      };
    });
    const valid = parsed.filter((item): item is BoardArrow => item !== null);
    if (valid.length === 0 || valid.length !== parsed.length) return tag;
    arrows.push(...valid);
    return "";
  });
  comment = comment.replace(/\[%csl\s+([^\]]+)\]/g, (tag, content: string) => {
    const parsed = content.split(",").map((item) => {
      const match = item.trim().match(/^([GYRB])([a-h][1-8])$/);
      if (!match) return null;
      return {
        square: match[2] as BoardHighlight["square"],
        color: CODE_ANNOTATIONS[match[1]],
      };
    });
    const valid = parsed.filter((item): item is BoardHighlight => item !== null);
    if (valid.length === 0 || valid.length !== parsed.length) return tag;
    highlights.push(...valid);
    return "";
  });
  comment = comment
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/^[ \t]+|[ \t]+$/gm, "")
    .trim();
  return { comment, clock, arrows, highlights, engineEvaluations };
}

function parsePgnEvaluation(value: string): EngineScore | null {
  const normalized = value.trim();
  const mate = normalized.match(/^#([+-]?\d+)$/);
  if (mate) {
    const score = Number(mate[1]);
    return Number.isSafeInteger(score) ? { kind: "mate", value: score } : null;
  }
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const centipawns = Number(normalized) * 100;
  return Number.isFinite(centipawns)
    ? { kind: "cp", value: Math.round(centipawns) }
    : null;
}

function stripPgnMoveTimingTags(value: string): string {
  return value.replace(/\[%(?:timestamp|emt)\b[^\]]*\]/gi, "").trim();
}

function stripChessComEffectTags(value: string): string {
  return value.replace(/\[%c_effect\b[\s\S]*?\]/gi, "").trim();
}
