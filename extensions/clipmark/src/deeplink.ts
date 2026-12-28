import { environment } from "@raycast/api";
import { createDeeplink } from "@raycast/utils";

type LinkContext =
  | { kind: "note" | "event"; id: string }
  | { kind: "track"; id: string; playlistId?: string }
  | { kind: "onedrive"; root: string; path: string }
  | { kind: "photo"; id: string; filename: string; taken: number | null };

export function linkingUrl(context: LinkContext) {
  return createDeeplink({ command: "copy-link", context });
}

export function contextFromUrl(text: string): unknown {
  if (/[\r\n]/.test(text)) return;
  const target = text.split("?", 1)[0];
  const parts = target.split("/");
  const command = parts.at(-1);
  const extensionName = parts.at(-2);
  if (!command || !["copy-link", "open-app-item", "open-photo"].includes(command)) return;
  if (!extensionName || ![environment.extensionName, "linking", "linking-copy-markdown-links"].includes(extensionName))
    return;
  try {
    // Older links used the default Raycast scheme even on other release channels.
    const expected = createDeeplink({ command, ownerOrAuthorName: environment.ownerOrAuthorName, extensionName });
    if (target !== expected && target !== expected.replace(/^[^:]+:/, "raycast:")) return;
    const contexts = new URL(text).searchParams.getAll("context");
    if (contexts.length !== 1) return;
    const context = JSON.parse(contexts[0]);
    if (!context || typeof context !== "object" || Array.isArray(context)) return;
    // Older photo URLs identified the target by command name alone.
    if (command === "open-photo") return { ...context, kind: "photo" };
    if (command === "open-app-item" && context.kind === "photo") return;
    return context;
  } catch {
    return;
  }
}
