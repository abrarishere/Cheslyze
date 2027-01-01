import { Chess } from "chess.js";

export type OpeningReference = {
  eco: string;
  name: string;
  line: string;
};

export type OpeningContinuation = {
  eco: string;
  name: string;
  san: string;
};

type CatalogReference = OpeningReference & { position: string };
type CatalogContinuation = Pick<OpeningContinuation, "eco" | "name" | "san"> & {
  position: string;
};
type CatalogVolume = { default: CatalogReference[] };
type CatalogShard = { default: CatalogContinuation[] };
type CatalogShardRange = {
  file: string;
  firstPosition: string;
  lastPosition: string;
};

const volumeLoaders: Array<() => Promise<CatalogVolume>> = [
  () => import("./data/a.json"),
  () => import("./data/b.json"),
  () => import("./data/c.json"),
  () => import("./data/d.json"),
  () => import("./data/e.json"),
];
const continuationShardLoaders = new Map(
  Object.entries(import.meta.glob<CatalogShard>("./data/continuations-*.json")),
);
const continuationRangeLoader = () =>
  import("./data/continuation-ranges.json");
let referenceIndex: Promise<Map<string, OpeningReference[]>> | undefined;
let continuationRanges: Promise<CatalogShardRange[]> | undefined;
const continuationShardCache = new Map<string, Promise<CatalogShard>>();
let ecoNameIndex: Promise<Map<string, string>> | undefined;

export async function findOpeningNameByEco(eco: string): Promise<string | null> {
  const code = eco.trim().toUpperCase();
  if (!/^[A-E]\d{2}$/.test(code)) return null;

  if (!ecoNameIndex) {
    ecoNameIndex = Promise.all(volumeLoaders.map((load) => load())).then(
      (volumes) => {
        const counts = new Map<string, Map<string, number>>();
        for (const volume of volumes) {
          for (const entry of volume.default) {
            const family = entry.name.split(":")[0].trim();
            const names = counts.get(entry.eco) ?? new Map<string, number>();
            names.set(family, (names.get(family) ?? 0) + 1);
            counts.set(entry.eco, names);
          }
        }

        return new Map(
          [...counts].map(([ecoCode, names]) => [
            ecoCode,
            [...names].sort(
              ([leftName, leftCount], [rightName, rightCount]) =>
                rightCount - leftCount ||
                leftName.length - rightName.length ||
                leftName.localeCompare(rightName),
            )[0][0],
          ]),
        );
      },
    );
  }

  return (await ecoNameIndex).get(code) ?? null;
}

export async function findOpeningReferences(
  fen: string,
): Promise<OpeningReference[]> {
  const key = positionKey(new Chess(fen).fen());
  const index = await getReferenceIndex();
  return (index.get(key) ?? []).map((match) => ({ ...match }));
}

export async function findOpeningEcosByName(search: string): Promise<string[]> {
  const query = search.trim().toLocaleLowerCase();
  if (!query) return [];

  const index = await getReferenceIndex();
  const ecos = new Set<string>();
  for (const references of index.values()) {
    for (const reference of references) {
      if (reference.name.toLocaleLowerCase().includes(query)) {
        ecos.add(reference.eco.toUpperCase());
      }
    }
  }
  return [...ecos].sort();
}

export async function findOpeningNameFromPgn(
  pgn: string,
  eco: string,
): Promise<string | null> {
  const code = eco.trim().toUpperCase();
  if (!/^[A-E]\d{2}$/.test(code)) return null;

  const game = new Chess();
  game.loadPgn(pgn);
  const moves = game.history();
  while (game.undo()) {
    // Rewind to the PGN's starting position before matching its main line.
  }

  let openingName: string | null = null;
  for (const move of moves.slice(0, 40)) {
    game.move(move);
    const match = (await findOpeningReferences(game.fen())).find(
      (reference) => reference.eco.toUpperCase() === code,
    );
    if (match) openingName = match.name;
  }
  return openingName;
}

export async function findOpeningContinuations(
  fen: string,
): Promise<OpeningContinuation[]> {
  const key = positionKey(new Chess(fen).fen());
  const ranges = await getContinuationRanges();
  const matchingRanges = ranges.filter(
    ({ firstPosition, lastPosition }) =>
      key.localeCompare(firstPosition) >= 0 &&
      key.localeCompare(lastPosition) <= 0,
  );
  const shards = await Promise.all(
    matchingRanges.map(({ file }) => loadContinuationShard(file)),
  );
  return shards
    .flatMap(({ default: entries }) =>
      entries
        .filter((entry) => entry.position === key)
        .map(({ eco, name, san }) => ({ eco, name, san })),
    )
    .sort(
      (left, right) =>
        left.san.localeCompare(right.san) ||
        left.name.localeCompare(right.name) ||
        left.eco.localeCompare(right.eco),
    );
}

export async function findOpeningContinuation(
  fen: string,
  san: string,
): Promise<OpeningContinuation | null> {
  return (
    (await findOpeningContinuations(fen)).find(
      (continuation) => continuation.san === san,
    ) ?? null
  );
}

function getReferenceIndex(): Promise<Map<string, OpeningReference[]>> {
  if (!referenceIndex) {
    referenceIndex = Promise.all(volumeLoaders.map((load) => load())).then(
      (volumes) => {
        const index = new Map<string, OpeningReference[]>();
        for (const volume of volumes) {
          for (const entry of volume.default) {
            const matches = index.get(entry.position) ?? [];
            matches.push({
              eco: entry.eco,
              name: entry.name,
              line: entry.line,
            });
            index.set(entry.position, matches);
          }
        }
        for (const matches of index.values()) {
          matches.sort(
            (left, right) =>
              left.name.localeCompare(right.name) ||
              left.eco.localeCompare(right.eco),
          );
        }
        return index;
      },
    );
  }
  return referenceIndex;
}

function getContinuationRanges(): Promise<CatalogShardRange[]> {
  if (!continuationRanges) {
    continuationRanges = continuationRangeLoader().then(
      ({ default: ranges }) => ranges,
    );
  }
  return continuationRanges;
}

function loadContinuationShard(file: string): Promise<CatalogShard> {
  const path = `./data/${file}`;
  const load = continuationShardLoaders.get(path);
  if (!load) throw new Error(`Opening continuation shard is missing: ${file}`);

  let shard = continuationShardCache.get(file);
  if (!shard) {
    shard = load().catch((reason: unknown) => {
      continuationShardCache.delete(file);
      throw reason;
    });
    continuationShardCache.set(file, shard);
  }
  return shard;
}

function positionKey(fen: string): string {
  return fen.split(" ").slice(0, 4).join(" ");
}
