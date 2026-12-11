// Reads NothingTable's connections from the app's own file, read-only. The file holds no secrets:
// passwords and keys live in the macOS keychain, which this extension never touches.

import { getPreferenceValues } from "@raycast/api";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type Engine = "postgres" | "mysql" | "mariadb" | "sqlite" | "d1" | "redis";
export type ConnectionColor = "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "violet" | "pink";
export type Environment = "local" | "development" | "staging" | "production";
export type SafeMode = "off" | "confirm" | "readonly";

/** One connection as the app stores it (only the fields used here). */
type StoredConnection = {
  id: string;
  name: string;
  kind: Engine;
  groupId?: string | null;
  color?: ConnectionColor | null;
  environment?: Environment | null;
  safeMode?: SafeMode;
  fields?: Record<string, unknown>;
};

type StoredGroup = { id: string; name: string };

export type Connection = {
  id: string;
  name: string;
  engine: Engine;
  color: ConnectionColor | null;
  environment: Environment | null;
  safeMode: SafeMode;
  /** host[:port], a file path, or a D1 database: the line the app's manager shows. */
  address: string;
  database: string | null;
  overSsh: boolean;
  groupId: string | null;
  groupName: string | null;
};

/** Connections without a group first, then each group, all in the app's order. */
export type Section = { id: string | null; name: string | null; connections: Connection[] };

export const ENGINES: Record<Engine, { name: string; mark: string; port: number | null }> = {
  postgres: { name: "PostgreSQL", mark: "PG", port: 5432 },
  mysql: { name: "MySQL", mark: "MY", port: 3306 },
  mariadb: { name: "MariaDB", mark: "MA", port: 3306 },
  sqlite: { name: "SQLite", mark: "SL", port: null },
  d1: { name: "Cloudflare D1", mark: "D1", port: null },
  redis: { name: "Redis", mark: "RD", port: 6379 },
};

export const DEFAULT_FILE = path.join(
  os.homedir(),
  "Library/Application Support/com.nothingtable.app/connections.json",
);

export class ConnectionsError extends Error {
  constructor(
    message: string,
    readonly kind: "missing" | "unreadable",
  ) {
    super(message);
  }
}

export function connectionsFile(): string {
  const { connectionsFile } = getPreferenceValues<Preferences>();
  const chosen = connectionsFile?.trim();
  if (!chosen) return DEFAULT_FILE;
  return chosen.startsWith("~") ? path.join(os.homedir(), chosen.slice(1)) : chosen;
}

function text(fields: Record<string, unknown>, key: string): string | null {
  const v = fields[key];
  if (typeof v === "string" && v.trim() !== "") return v;
  if (typeof v === "number") return String(v);
  return null;
}

function tildify(p: string): string {
  const home = os.homedir();
  return p === home || p.startsWith(home + path.sep) ? `~${p.slice(home.length)}` : p;
}

/** The same line the app's manager shows: host:port (port only when not the default), file, or D1 database. */
function address(c: StoredConnection): string {
  const f = c.fields ?? {};
  switch (c.kind) {
    case "sqlite":
      return tildify(text(f, "path") ?? "");
    case "d1":
      return text(f, "databaseName") ?? text(f, "database") ?? text(f, "account") ?? "";
    default: {
      const host = text(f, "host") ?? "";
      const port = text(f, "port");
      const standard = String(ENGINES[c.kind]?.port ?? "");
      return port && !host.startsWith("/") && port !== standard ? `${host}:${port}` : host;
    }
  }
}

function database(c: StoredConnection): string | null {
  const f = c.fields ?? {};
  if (c.kind === "redis") {
    const db = text(f, "db");
    return db && db !== "0" ? `db ${db}` : null;
  }
  if (c.kind === "sqlite" || c.kind === "d1") return null;
  return text(f, "database");
}

export function readSections(file = connectionsFile()): Section[] {
  if (!fs.existsSync(file)) {
    throw new ConnectionsError(
      `No connections file at ${tildify(file)}. Is NothingTable installed and opened once?`,
      "missing",
    );
  }
  let data: { groups?: StoredGroup[]; connections?: StoredConnection[] };
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new ConnectionsError(
      `Could not read ${tildify(file)}: ${e instanceof Error ? e.message : String(e)}`,
      "unreadable",
    );
  }
  const groups = (data.groups ?? []).filter((g) => g && typeof g.id === "string");
  const names = new Map(groups.map((g) => [g.id, g.name]));
  const connections: Connection[] = (data.connections ?? [])
    .filter((c) => c && typeof c.id === "string" && c.kind in ENGINES)
    .map((c) => {
      const groupId = c.groupId && names.has(c.groupId) ? c.groupId : null;
      return {
        id: c.id,
        name: c.name,
        engine: c.kind,
        color: c.color ?? null,
        environment: c.environment ?? null,
        safeMode: c.safeMode ?? "off",
        address: address(c),
        database: database(c),
        overSsh: c.fields?.["ssh.enabled"] === true,
        groupId,
        groupName: groupId ? (names.get(groupId) ?? null) : null,
      };
    });

  const sections: Section[] = [{ id: null, name: null, connections: connections.filter((c) => !c.groupId) }];
  for (const g of groups)
    sections.push({ id: g.id, name: g.name, connections: connections.filter((c) => c.groupId === g.id) });
  return sections.filter((s) => s.connections.length > 0);
}

export function allConnections(sections: Section[]): Connection[] {
  return sections.flatMap((s) => s.connections);
}

/** The line under a connection's name: address, then the database when there is one. */
export function subtitle(c: Connection): string {
  return [c.address, c.database].filter(Boolean).join(" / ");
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
