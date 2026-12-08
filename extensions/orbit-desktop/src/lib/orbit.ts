import { withOrbit, type OrbitCall, type Connection } from "./client.ts";
import { parseProjectDetails, type ProjectDetails } from "./projects.ts";
export type { Connection } from "./client.ts";

export interface Project {
  id: string;
  name: string;
  status: string;
  description: string | null;
  has_local_copy: boolean;
  icon?: string;
  details?: ProjectDetails;
  detailError?: string;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseProjects(value: unknown): Project[] {
  if (
    !Array.isArray(value) ||
    !value.every(
      (project) =>
        isObject(project) &&
        typeof project.id === "string" &&
        uuid.test(project.id) &&
        typeof project.name === "string" &&
        typeof project.status === "string" &&
        (project.description === null ||
          typeof project.description === "string") &&
        typeof project.has_local_copy === "boolean",
    )
  ) {
    throw new Error(
      "Orbit returned an unexpected project list. Update Orbit and try again.",
    );
  }

  return value;
}

export type ProjectTarget =
  | { kind: "task" | "document"; id: string }
  | { kind: "scratchpad" }
  | { kind: "dependencies"; filter?: "attention" | "security" | "outdated" };

export function projectDeepLink(
  projectId: string,
  target?: ProjectTarget,
): string {
  if (
    !uuid.test(projectId) ||
    (target && "id" in target && !uuid.test(target.id))
  )
    throw new Error("The project link is invalid.");
  const parameters = new URLSearchParams();
  if (target?.kind === "task") {
    parameters.set("tab", "board");
    parameters.set("task", target.id);
  }
  if (target?.kind === "document") {
    parameters.set("tab", "documents");
    parameters.set("document", target.id);
  }
  if (target?.kind === "scratchpad") {
    parameters.set("tab", "overview");
    parameters.set("scratchpad", "1");
  }
  if (target?.kind === "dependencies") {
    parameters.set("tab", "dependencies");
    if (target.filter) parameters.set("filter", target.filter);
  }
  return `orbit://projects/${projectId}${parameters.size ? `?${parameters}` : ""}`;
}

async function readProjectIcon(
  call: OrbitCall,
  details: ProjectDetails,
): Promise<string | undefined> {
  if (details.icon_type === "emoji" && details.icon_emoji)
    return details.icon_emoji;
  if (details.icon_type !== "image") return;

  const chunks: Buffer[] = [];
  let offset = 0;
  let size: number | undefined;
  let mime: string | undefined;
  do {
    const chunk = await call("read-asset-tool", {
      project_id: details.id,
      kind: "icon",
      offset,
      length: 65536,
    });
    if (
      !isObject(chunk) ||
      !Number.isSafeInteger(chunk.size) ||
      typeof chunk.size !== "number" ||
      chunk.size < 1 ||
      chunk.size > 5 * 1024 * 1024 ||
      chunk.offset !== offset ||
      typeof chunk.mime_type !== "string" ||
      ![
        "image/png",
        "image/jpeg",
        "image/gif",
        "image/webp",
        "image/svg+xml",
      ].includes(chunk.mime_type) ||
      (size !== undefined &&
        (chunk.size !== size || chunk.mime_type !== mime)) ||
      typeof chunk.content !== "string" ||
      !["base64", "utf8"].includes(String(chunk.encoding))
    )
      throw new Error("Orbit returned an invalid icon chunk.");

    const bytes = Buffer.from(
      chunk.content,
      chunk.encoding === "base64" ? "base64" : "utf8",
    );
    size = chunk.size;
    mime = chunk.mime_type;
    if (
      bytes.length < 1 ||
      bytes.length > 65536 ||
      offset + bytes.length > size
    )
      throw new Error("Orbit returned an invalid icon length.");
    offset += bytes.length;
    if (chunk.next_offset !== (offset === size ? null : offset))
      throw new Error("Orbit returned an invalid icon offset.");
    chunks.push(bytes);
  } while (offset < size);

  return `data:${mime};base64,${Buffer.concat(chunks).toString("base64")}`;
}

export async function readWorkspace(
  connection: Connection,
  signal?: AbortSignal,
  onProjects?: (projects: Project[]) => void,
): Promise<Project[]> {
  return withOrbit(
    connection,
    async (call) => {
      const projects = parseProjects(await call("read-workspace-tool", {}));
      onProjects?.(projects);
      for (let index = 0; index < projects.length; index += 4) {
        signal?.throwIfAborted();
        await Promise.all(
          projects.slice(index, index + 4).map(async (project) => {
            try {
              project.details = parseProjectDetails(
                await call("read-project-tool", { project_id: project.id }),
                project.id,
              );
            } catch {
              signal?.throwIfAborted();
              project.detailError =
                "Could not read this project's content. Refresh and try again.";
              return;
            }
            try {
              project.icon = await readProjectIcon(call, project.details);
            } catch {
              signal?.throwIfAborted();
              // A missing or unreadable icon keeps the project's initials.
            }
          }),
        );
        onProjects?.([...projects]);
      }
      return projects;
    },
    signal,
  );
}
