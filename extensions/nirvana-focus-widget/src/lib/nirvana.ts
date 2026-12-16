import { readPreview, savePreview } from "./preview-cache";
import { getPreferenceValues, LocalStorage } from "@raycast/api";
import {
  defaults,
  validConfig,
  taskArgs,
  mergePages,
  type Changes,
  type Config,
  type Tag,
  type Page,
  type Snapshot,
  type View,
} from "./model";
import { ENDPOINT } from "./oauth-protocol";
import { getAccessToken, SIGN_IN_REQUIRED } from "./auth";
import { notifyChange } from "./revision";
const KEY = "nirvana-widget-config-v2:";
export const WEBSITE = "https://focus.nirvanahq.com/";
export const PRO_REQUIRED = "Editing existing items requires Nirvana Pro.";
export const DEVELOPERS = "https://mcp.nirvanahq.com/developers";
export function preferences<T extends Preferences = Preferences>() {
  return getPreferenceValues<T>();
}
export async function getConfig(slot: string, fallback: Config = defaults()) {
  const raw = await LocalStorage.getItem<string>(KEY + slot);
  try {
    return validConfig(raw ? JSON.parse(raw) : null, fallback);
  } catch {
    return fallback;
  }
}
export async function saveConfig(slot: string, c: Config) {
  await LocalStorage.setItem(KEY + slot, JSON.stringify(c));
}
function unwrap<T>(result: unknown): T {
  const r = result as {
    isError?: boolean;
    structuredContent?: unknown;
    content?: { type: string; text?: string }[];
  };
  if (r.isError) throw new Error("Nirvana rejected the request. Check your token or permissions.");
  if (r.structuredContent && typeof r.structuredContent === "object") {
    const v = r.structuredContent as Record<string, unknown>;
    if ("ok" in v || "groups" in v || "areas" in v || "tags" in v) return v as T;
    if (v.result && typeof v.result === "object") return v.result as T;
  }
  for (const c of r.content || []) {
    if (c.type === "text" && c.text) {
      try {
        return JSON.parse(c.text) as T;
      } catch {
        /* try next */
      }
    }
  }
  throw new Error("Unexpected Nirvana response. Check the MCP tool schema.");
}
async function connection(token: string, timeout: number, requestSignal?: AbortSignal) {
  const [{ Client }, { StreamableHTTPClientTransport }] = await Promise.all([
    import("@modelcontextprotocol/sdk/client/index.js"),
    import("@modelcontextprotocol/sdk/client/streamableHttp.js"),
  ]);
  const timer = AbortSignal.timeout(timeout);
  const signal = requestSignal ? AbortSignal.any([timer, requestSignal]) : timer;
  const transport = new StreamableHTTPClientTransport(new URL(ENDPOINT), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
    fetch: (input, init) =>
      fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal }),
  });
  const client = new Client({ name: "nirvana-focus-raycast", version: "3.2.0" });
  return { client, transport };
}

export type TaskChanges = Changes;
type WriteResult = {
  ok: boolean;
  tasks?: { id: string; completed?: string; state?: string; starred?: boolean }[];
  hints?: { code: string; text: string }[];
};

export async function readNirvana<T>(
  name: "get_tasks" | "get_areas_contexts_people" | "get_task_counts",
  args: Record<string, unknown>,
  retry = true,
): Promise<T> {
  const { client, transport } = await connection(await getAccessToken(!retry), 15000);
  try {
    await client.connect(transport);
    return unwrap<T>(await client.callTool({ name, arguments: args }, undefined, { timeout: 10000 }));
  } catch (error) {
    if (error instanceof Error && /401|unauthorized|invalid.token/i.test(error.message)) {
      if (retry) return readNirvana<T>(name, args, false);
      throw new Error(SIGN_IN_REQUIRED);
    }
    throw new Error("Could not read Nirvana. Check your query and connection in Browse Nirvana.");
  } finally {
    await client.close().catch(() => {});
  }
}

export async function writeItem(...args: Parameters<typeof writeItemResult>) {
  return (await writeItemResult(...args)).hint;
}

export async function writeItemResult(
  changes: Changes,
  id?: string,
  type: "task" | "project" = "task",
  requiredArea?: string,
) {
  const { client, transport } = await connection(await getAccessToken(), 14000);
  try {
    await client.connect(transport);
    if (requiredArea) {
      const result = unwrap<{ areas?: Tag[]; tags?: { type: string; name: string }[] }>(
        await client.callTool({ name: "get_areas_contexts_people", arguments: {} }),
      );
      const areas = result.areas || result.tags?.filter((t) => t.type === "area");
      if (!areas?.some((a) => a.name === requiredArea))
        throw new Error("Check Default Capture Area in settings.");
    }
    if (id) {
      const { tools } = await client.listTools(undefined, { timeout: 5000 });
      if (!tools.some((tool) => tool.name === "update_tasks")) throw new Error(PRO_REQUIRED);
    }
    const request = id
      ? { name: "update_tasks", arguments: { updates: [{ id, ...changes }] } }
      : { name: "create_tasks", arguments: { tasks: [{ type, ...changes }] } };
    const response = await client.callTool(request, undefined, { timeout: 10000 });
    if (
      id &&
      response.isError &&
      /requires? (?:a )?(?:Nirvana )?Pro|upgrade to (?:Nirvana )?Pro/i.test(JSON.stringify(response.content))
    ) {
      throw new Error(PRO_REQUIRED);
    }
    const result = unwrap<WriteResult>(response);
    const item = result.tasks?.[0];
    if (
      !result.ok ||
      !item?.id ||
      (id && id !== item.id) ||
      (changes.state === "trash" && item.state !== "trash") ||
      (changes.state === "next" && item.state !== "next") ||
      (changes.completed !== undefined && Boolean(item.completed) !== changes.completed)
    ) {
      throw new Error("Nirvana did not confirm the change. Refresh before retrying.");
    }
    await notifyChange();
    const hint = result.hints?.find(
      (h) => h.code === "possible_duplicate" || h.code === "start_in_past",
    )?.text;
    return { id: item.id, hint };
  } finally {
    await client.close().catch(() => {});
  }
}
type ViewOptions = {
  signal?: AbortSignal;
  referenceId?: string;
  marker?: string;
  onPreview?: (snapshot: Snapshot) => void;
};

export async function fetchView(
  view: View,
  withNotes = false,
  options?: ViewOptions,
  retry = true,
): Promise<Snapshot> {
  const token = await getAccessToken(!retry);
  options?.signal?.throwIfAborted();
  const cached = !options?.referenceId && options?.onPreview && readPreview(token, view, options.marker);
  if (cached) options?.onPreview?.(cached);
  const { client, transport } = await connection(token, 23000, options?.signal);
  let active = true;
  try {
    await client.connect(transport);
    const call = async <T>(name: string, args: Record<string, unknown>) =>
      unwrap<T>(await client.callTool({ name, arguments: args }, undefined, { timeout: 10000 }));
    const query = options?.referenceId ? { parentid: options.referenceId, limit: 200 } : taskArgs(view);
    const args = { ...query, ...(withNotes ? { include_notes: true } : {}) };
    const metadata = async () => {
      const { tools } = await client.listTools(undefined, { timeout: 8000 });
      const areaTool =
        tools.find((t) => t.name === "get_areas_contexts_people") || tools.find((t) => t.name === "get_tags");
      if (!areaTool) throw new Error("Nirvana Area tool is unavailable.");
      const areaResult = await call<{
        ok?: boolean;
        areas?: Tag[];
        contexts?: Tag[];
        people?: Tag[];
        tags?: { name: string; type: string }[];
      }>(areaTool.name, {});
      return { areaResult, canEdit: tools.some((t) => t.name === "update_tasks") };
    };
    const firstPage = async () => {
      const first = await call<Page>("get_tasks", args);
      if (!first.ok || !Array.isArray(first.groups)) throw new Error("Unable to read Nirvana list.");
      // Render the first page even if tag discovery or further pages are slow.
      if (active && options?.onPreview && !cached) {
        const tasks = mergePages([first]);
        if (tasks.length && tasks.every((t) => typeof t.name === "string" && Array.isArray(t.areas))) {
          options.onPreview({
            tasks,
            areas: [],
            contexts: [],
            people: [],
            today: first.today || "",
            preview: true,
          });
        }
      }
      return first;
    };
    const [first, { areaResult, canEdit }] = await Promise.all([firstPage(), metadata()]);
    if (areaResult.ok === false) throw new Error("Unable to read Nirvana tags.");
    const areas = areaResult.areas || areaResult.tags?.filter((t) => t.type === "area");
    if (!Array.isArray(areas)) throw new Error("Unexpected Area response.");
    const contexts = areaResult.contexts || areaResult.tags?.filter((t) => t.type === "context") || [];
    const people = areaResult.people || areaResult.tags?.filter((t) => t.type === "person") || [];
    const info = {
      areas,
      contexts,
      people,
      canEdit,
      today: first.today || new Date().toLocaleDateString("sv-SE"),
    };
    const pages = [first];
    const cursors = new Set<string>();
    let page = first;
    while (page.has_more) {
      const cursor = page.next_cursor;
      if (!cursor || cursors.has(cursor)) throw new Error("Invalid list pagination.");
      cursors.add(cursor);
      page = await call<Page>("get_tasks", { ...args, cursor });
      if (!page.ok || !Array.isArray(page.groups)) throw new Error("Unable to load all list items.");
      pages.push(page);
    }
    const tasks = mergePages(pages);
    if (tasks.some((t) => typeof t.name !== "string" || !Array.isArray(t.areas)))
      throw new Error("Unexpected task format.");
    const result = { ...info, tasks };
    if (options && !options.referenceId && !options.signal?.aborted)
      savePreview(result, token, view, options.marker);
    return result;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/401|unauthorized|invalid.token/i.test(msg)) {
      if (retry) return fetchView(view, withNotes, options, false);
      throw new Error(SIGN_IN_REQUIRED);
    }
    if (/403|forbidden/i.test(msg))
      throw new Error("Nirvana denied access. Sign in again or check your account permissions.");
    if (/^(Nirvana |Unable |Unexpected |Invalid list)/.test(msg)) throw e;
    throw new Error("Could not connect to Nirvana. Check the network and try refreshing.");
  } finally {
    active = false;
    await client.close().catch(() => {});
  }
}
