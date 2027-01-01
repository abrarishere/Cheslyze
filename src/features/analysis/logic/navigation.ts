import type { PositionTree } from "./types";

export const ROOT_POSITION_ID = "root";

export type NavigationDirection = "first" | "previous" | "next" | "last";

export function promoteMoveToMainLine(
  tree: PositionTree,
  nodeId: string,
): PositionTree {
  const path: string[] = [];
  const visited = new Set<string>();
  let node = tree[nodeId];
  if (!node) return tree;

  while (node.parentId) {
    if (visited.has(node.id)) return tree;
    visited.add(node.id);
    const parent = tree[node.parentId];
    if (!parent || !parent.children.includes(node.id)) return tree;
    path.push(node.id);
    node = parent;
  }

  let nextTree = tree;
  for (const childId of path) {
    const child = nextTree[childId];
    const parent = child?.parentId ? nextTree[child.parentId] : undefined;
    if (!child || !parent) return tree;
    if (parent.children[0] === childId) continue;

    nextTree = {
      ...nextTree,
      [parent.id]: {
        ...parent,
        children: [
          childId,
          ...parent.children.filter((siblingId) => siblingId !== childId),
        ],
      },
    };
  }

  return nextTree;
}

export function getMoveNavigationTarget(
  tree: PositionTree,
  currentNodeId: string,
  direction: NavigationDirection,
): string | null {
  const current = tree[currentNodeId];
  if (!current) return null;

  if (direction === "first") {
    return tree[ROOT_POSITION_ID] ? ROOT_POSITION_ID : null;
  }

  if (direction === "previous") {
    return current.parentId && tree[current.parentId] ? current.parentId : null;
  }

  if (direction === "next") {
    return current.children.find((childId) => Boolean(tree[childId])) ?? null;
  }

  let node = current;
  const visited = new Set([node.id]);

  while (true) {
    const nextId = node.children.find(
      (childId) => Boolean(tree[childId]) && !visited.has(childId),
    );
    if (!nextId) return node.id;
    node = tree[nextId];
    visited.add(node.id);
  }
}
