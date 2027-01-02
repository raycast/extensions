import { UNLOCK_DATA_VERSION, UNLOCK_NODES, type UnlockKind, type UnlockNode } from "../data/unlock-paths";

const KIND_LABEL: Record<UnlockKind, string> = {
  quest: "Quest",
  mode: "Mode",
  area: "Area",
  system: "System",
  gate: "Gate",
  warframe: "Warframe",
  weapon: "Weapon",
  item: "Item",
};

const nodesById = new Map<string, UnlockNode>(UNLOCK_NODES.map((node) => [node.id, node]));

export { UNLOCK_DATA_VERSION };

/** Short label for list chrome, e.g. "Update 45: Tau". */
export function unlockDataVersionLabel(): string {
  return UNLOCK_DATA_VERSION.name;
}

/** Detail/metadata label including hotfix when present. */
export function unlockDataVersionDetail(): string {
  const { name, hotfix, asOf } = UNLOCK_DATA_VERSION;
  const hotfixPart = hotfix ? ` · Hotfix ${hotfix}` : "";
  return `${name}${hotfixPart} · verified ${asOf}`;
}

export function getUnlockNode(id: string): UnlockNode | undefined {
  return nodesById.get(id);
}

export function listSearchableUnlockNodes(): UnlockNode[] {
  return UNLOCK_NODES.filter((node) => node.searchable !== false);
}

export function unlockKindLabel(kind: UnlockKind): string {
  return KIND_LABEL[kind];
}

export function wikiUrlForUnlock(node: UnlockNode): string | undefined {
  if (!node.wikiSlug) {
    return undefined;
  }
  return `https://wiki.warframe.com/w/${encodeURIComponent(node.wikiSlug)}`;
}

export function unlockListAccessory(node: UnlockNode): string {
  const parts = [unlockKindLabel(node.kind)];
  if (typeof node.masteryRank === "number") {
    parts.push(`MR ${node.masteryRank}`);
  }
  return parts.join(" · ");
}

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchesUnlockQuery(node: UnlockNode, query: string): boolean {
  const q = normalizeSearch(query);
  if (!q) {
    return true;
  }

  const haystack = normalizeSearch(
    [node.name, node.id, node.kind, node.summary, ...(node.aliases ?? []), ...(node.notes ?? [])]
      .filter(Boolean)
      .join(" "),
  );

  return q.split(/\s+/).every((term) => haystack.includes(term));
}

export function filterUnlockNodes(
  nodes: UnlockNode[],
  options: { query?: string; kind?: UnlockKind | "all" } = {},
): UnlockNode[] {
  const kind = options.kind ?? "all";
  const query = options.query ?? "";

  return nodes
    .filter((node) => (kind === "all" ? true : node.kind === kind))
    .filter((node) => matchesUnlockQuery(node, query))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Collect all ancestors of `targetId` (including itself) via DFS, then return a
 * stable topological order so prerequisites appear before dependents.
 */
export function resolveUnlockPath(targetId: string): UnlockNode[] {
  const target = nodesById.get(targetId);
  if (!target) {
    return [];
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const ordered: UnlockNode[] = [];

  function visit(id: string) {
    if (visited.has(id)) {
      return;
    }
    if (visiting.has(id)) {
      throw new Error(`Cycle detected in unlock graph at "${id}"`);
    }

    const node = nodesById.get(id);
    if (!node) {
      throw new Error(`Unknown unlock node "${id}" (required by the graph)`);
    }

    visiting.add(id);
    for (const req of node.requires ?? []) {
      visit(req);
    }
    visiting.delete(id);
    visited.add(id);
    ordered.push(node);
  }

  visit(targetId);
  return ordered;
}

export function formatUnlockStepLine(node: UnlockNode, index: number): string {
  const kind = unlockKindLabel(node.kind);
  const mr = typeof node.masteryRank === "number" ? ` (MR ${node.masteryRank})` : "";
  return `${index + 1}. [${kind}] ${node.name}${mr}`;
}

export function unlockPathPlainText(path: UnlockNode[]): string {
  return path.map((node, index) => formatUnlockStepLine(node, index)).join("\n");
}

export function unlockPathMarkdown(destination: UnlockNode, path: UnlockNode[]): string {
  const lines: string[] = [`# ${destination.name}`, ""];

  if (destination.summary) {
    lines.push(destination.summary, "");
  }

  if (typeof destination.masteryRank === "number") {
    lines.push(`**Mastery Rank required:** ${destination.masteryRank}`, "");
  }

  if (destination.notes?.length) {
    lines.push("**Notes**");
    for (const note of destination.notes) {
      lines.push(`- ${note}`);
    }
    lines.push("");
  }

  lines.push("## Unlock path", "");

  if (path.length === 1) {
    lines.push("No prerequisites — this content is available from the start (or via Market purchase).", "");
  } else {
    for (let i = 0; i < path.length; i++) {
      const node = path[i];
      const isDestination = node.id === destination.id;
      const kind = unlockKindLabel(node.kind);
      const mr = typeof node.masteryRank === "number" ? ` · MR ${node.masteryRank}` : "";
      const marker = isDestination ? "**" : "";
      lines.push(`${i + 1}. ${marker}${node.name}${marker} _(${kind}${mr})_`);
      if (node.summary && !isDestination) {
        lines.push(`   ${node.summary}`);
      }
      if (node.notes?.length && !isDestination) {
        for (const note of node.notes) {
          lines.push(`   - ${note}`);
        }
      }
    }
    lines.push("");
  }

  lines.push(`_Data as of ${unlockDataVersionDetail()}._`);

  return lines.join("\n");
}
