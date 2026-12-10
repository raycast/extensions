import { withOrbit, type Connection } from "./client.ts";
import { readWorkspace, type Project } from "./orbit.ts";

export interface AttentionSummary {
  security: number;
  outdated: number;
  incomplete: boolean;
  hasRoots: boolean;
  checkedAt?: string;
}
export interface AttentionProject {
  project: Project;
  summary: AttentionSummary;
  error?: string;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
function records(value: unknown): Record<string, unknown>[] {
  const values = Array.isArray(value)
    ? value
    : Object.values(record(value) ?? {});
  return values.map(record).filter((item) => item !== undefined);
}

export function summarizeInspection(value: unknown): AttentionSummary {
  if (!Array.isArray(value))
    throw new Error("Orbit returned invalid dependency checks.");
  const security = new Set<string>();
  const outdated = new Set<string>();
  let incomplete = false;
  let hasRoots = false;
  let checkedAt: string | undefined;
  for (const folder of records(value)) {
    const roots = records(folder.package_roots);
    hasRoots ||= roots.length > 0;
    if (folder.availability !== "Available") {
      incomplete = true;
      continue;
    }
    for (const root of roots) {
      const snapshot = record(root.snapshot);
      if (
        !snapshot?.fingerprint ||
        !["Current", "Partial", "Queued", "Scanning"].includes(
          String(root.scan_state),
        ) ||
        root.scan_error ||
        !records(snapshot.files).some((file) => file.state !== "Missing file")
      ) {
        incomplete = true;
        continue;
      }
      for (const [kind, findings] of [
        ["security", security],
        ["outdated", outdated],
      ] as const) {
        const check = record(root[kind]);
        if (!check || check.fingerprint !== snapshot.fingerprint) {
          incomplete = true;
          continue;
        }
        if (Number(check.unavailable) > 0 || Number(check.skipped) > 0)
          incomplete = true;
        if (
          typeof check.checked_at === "string" &&
          (!checkedAt || check.checked_at < checkedAt)
        )
          checkedAt = check.checked_at;
        for (const item of records(check.packages)) {
          if (
            kind === "security"
              ? !Array.isArray(item.advisories) || item.advisories.length === 0
              : !item.latest
          )
            continue;
          if (
            typeof item.name !== "string" ||
            typeof item.ecosystem !== "string" ||
            typeof item.current !== "string"
          ) {
            incomplete = true;
            continue;
          }
          const name =
            item.ecosystem === "python"
              ? item.name.toLowerCase().replace(/[-_.]+/g, "-")
              : item.ecosystem === "nuget"
                ? item.name.toLowerCase()
                : item.name;
          findings.add(`${root.id}:${item.ecosystem}:${name}:${item.current}`);
        }
      }
    }
  }
  return {
    security: security.size,
    outdated: outdated.size,
    incomplete,
    hasRoots,
    checkedAt,
  };
}

export async function readAttention(
  connection: Connection,
  signal?: AbortSignal,
  onRows?: (rows: AttentionProject[]) => void,
): Promise<AttentionProject[]> {
  const projects = await readWorkspace(connection, signal);
  return withOrbit(
    connection,
    async (call) => {
      const rows: AttentionProject[] = [];
      const active = projects.filter(
        (project) => project.status !== "Archived",
      );
      for (let index = 0; index < active.length; index += 4) {
        signal?.throwIfAborted();
        const batch = await Promise.all(
          active
            .slice(index, index + 4)
            .map(async (project): Promise<AttentionProject> => {
              try {
                return {
                  project,
                  summary: summarizeInspection(
                    await call("read-project-tool", {
                      project_id: project.id,
                      section: "inspection",
                    }),
                  ),
                };
              } catch {
                signal?.throwIfAborted();
                return {
                  project,
                  summary: {
                    security: 0,
                    outdated: 0,
                    incomplete: true,
                    hasRoots: false,
                  },
                  error: "Could not read saved checks. Refresh and try again.",
                };
              }
            }),
        );
        rows.push(...batch);
        onRows?.([...rows]);
      }
      return rows;
    },
    signal,
  );
}
