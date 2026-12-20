import { environment } from "@raycast/api";

type LinkContext =
  | { kind: "note" | "event"; id: string }
  | { kind: "track"; id: string; playlistId?: string }
  | { kind: "onedrive"; root: string; path: string }
  | { kind: "photo"; id: string; filename: string; taken: number | null };

const extensionUrl = `raycast://extensions/${environment.ownerOrAuthorName}/${environment.extensionName}`;

export function linkingUrl(context: LinkContext) {
  return `${extensionUrl}/copy-link?context=${encodeURIComponent(JSON.stringify(context))}`;
}

export function contextFromUrl(text: string): unknown {
  if (!text.startsWith(extensionUrl + "/") || /[\r\n]/.test(text)) return;
  const command = text.slice(extensionUrl.length + 1).split("?", 1)[0];
  if (!["copy-link", "open-app-item", "open-photo"].includes(command)) return;
  try {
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
