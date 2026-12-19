export interface Connection {
  id: string;
  name: string;
  kind: string;
  environment: string | null;
  address: string;
  readOnly: boolean;
  tags: string[];
  default: boolean;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

export function parseConnections(stdout: string): Connection[] {
  let rows: unknown;
  try {
    rows = JSON.parse(stdout);
  } catch {
    throw new Error("l8db returned no valid connection list.");
  }
  if (!Array.isArray(rows)) throw new Error("l8db returned no valid connection list.");
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const id = text(item.id);
    const name = text(item.name);
    if (!id || !name) return [];
    return [
      {
        id,
        name,
        kind: text(item.kind),
        environment: text(item.environment) || null,
        address: text(item.address),
        readOnly: item.readOnly === true,
        tags: Array.isArray(item.tags) ? item.tags.filter((tag) => typeof tag === "string") : [],
        default: item.default === true,
      },
    ];
  });
}

export function keywords(connection: Connection): string[] {
  const parts = connection.address.split(/[^\p{L}\p{N}_-]+/u);
  const all = [connection.kind, connection.environment ?? "", ...connection.tags, ...parts];
  return [...new Set(all.filter(Boolean))];
}
