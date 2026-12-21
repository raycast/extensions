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
  const command = target.slice(target.lastIndexOf("/") + 1);
  if (!["copy-link", "open-app-item", "open-photo"].includes(command)) return;
  try {
    // The development version used the shorter extension name and the default Raycast scheme.
    const expected = createDeeplink({ command });
    const legacy = createDeeplink({
      command,
      ownerOrAuthorName: environment.ownerOrAuthorName,
      extensionName: "linking",
    });
    if (![expected, legacy].some((url) => target === url || target === url.replace(/^[^:]+:/, "raycast:"))) return;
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
