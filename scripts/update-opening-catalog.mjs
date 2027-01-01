import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";

const sourceRevision = "3ba6b20d31b2e6125cb0e6a2e792f400717d9d39";
const volumes = ["a", "b", "c", "d", "e"];
const sourceBase = `https://raw.githubusercontent.com/lichess-org/chess-openings/${sourceRevision}`;
const volumesCatalog = new Map();
const continuationsCatalog = new Map();
let sourceBytes = 0;
let rowCount = 0;

for (const volume of volumes) {
  const catalog = new Map();
  const response = await fetch(`${sourceBase}/${volume}.tsv`);
  if (!response.ok) {
    throw new Error(`Could not download ${volume}.tsv: HTTP ${response.status}`);
  }

  const source = await response.text();
  sourceBytes += new TextEncoder().encode(source).length;
  const [header, ...rows] = source.trimEnd().split(/\r?\n/);
  if (header !== "eco\tname\tpgn") {
    throw new Error(`Unexpected header in ${volume}.tsv.`);
  }

  for (const [rowIndex, row] of rows.entries()) {
    const [eco, name, line] = row.split("\t");
    if (!eco || !name || !line) {
      throw new Error(`Incomplete opening row in ${volume}.tsv:${rowIndex + 2}.`);
    }

    const game = new Chess();
    try {
      game.loadPgn(line);
    } catch (reason) {
      const detail = reason instanceof Error ? reason.message : String(reason);
      throw new Error(
        `Invalid opening line in ${volume}.tsv:${rowIndex + 2} (${eco} ${name}): ${detail}`,
      );
    }

    const position = game.fen().split(" ").slice(0, 4).join(" ");
    const key = `${position}\u0000${eco}\u0000${name}\u0000${line}`;
    if (!catalog.has(key)) {
      catalog.set(key, { position, eco, name, line });
    }

    const replay = new Chess();
    const sans = game.history();
    for (const san of sans) {
      const currentPosition = replay.fen().split(" ").slice(0, 4).join(" ");
      const continuation = {
        position: currentPosition,
        san,
        eco,
        name,
      };
      const continuationKey = `${currentPosition}\u0000${san}\u0000${eco}\u0000${name}`;
      if (!continuationsCatalog.has(continuationKey)) {
        continuationsCatalog.set(continuationKey, continuation);
      }
      replay.move(san);
    }
    rowCount += 1;
  }

  volumesCatalog.set(volume, [...catalog.values()].sort(
    (left, right) =>
      left.position.localeCompare(right.position) ||
      left.eco.localeCompare(right.eco) ||
      left.name.localeCompare(right.name),
  ));
}

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataDirectory = resolve(repositoryRoot, "src", "features", "openings", "data");
await mkdir(dataDirectory, { recursive: true });
let entryCount = 0;
const continuationRanges = [];
for (const volume of volumes) {
  const references = volumesCatalog.get(volume);
  entryCount += references.length;
  await writeFile(
    resolve(dataDirectory, `${volume}.json`),
    `${JSON.stringify(references)}\n`,
    "utf8",
  );
}

const continuations = [...continuationsCatalog.values()].sort(
  (left, right) =>
    left.position.localeCompare(right.position) ||
    left.san.localeCompare(right.san) ||
    left.eco.localeCompare(right.eco) ||
    left.name.localeCompare(right.name),
);
const shardSize = 3000;
const shardCount = Math.ceil(continuations.length / shardSize);
for (const existingName of await readdir(dataDirectory)) {
  const match = /^continuations-(\d{3})\.json$/.exec(existingName);
  if (match && Number(match[1]) >= shardCount) {
    await unlink(resolve(dataDirectory, existingName));
  }
}
for (let index = 0; index < shardCount; index += 1) {
  const shard = continuations.slice(index * shardSize, (index + 1) * shardSize);
  const name = `continuations-${String(index).padStart(3, "0")}.json`;
  continuationRanges.push({
    file: name,
    firstPosition: shard[0].position,
    lastPosition: shard[shard.length - 1].position,
  });
  await writeFile(
    resolve(dataDirectory, name),
    `${JSON.stringify(shard)}\n`,
    "utf8",
  );
}
await writeFile(
  resolve(dataDirectory, "continuation-ranges.json"),
  `${JSON.stringify(continuationRanges)}\n`,
  "utf8",
);
console.log(
  `Validated ${rowCount} opening lines from ${sourceBytes} source bytes; wrote ${entryCount} opening references and ${continuations.length} unique continuations.`,
);
