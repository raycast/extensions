import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { Link, LinkingError } from "../link";
import { readWindow } from "./accessibility";

type Note = { title: string; vault: string; file: string };

// Obsidian's hook returns a Markdown link for the focused note, including its vault and full relative path.
const address = String.raw`
  const config = $.NSWorkspaceOpenConfiguration.configuration;
  config.activates = false;
  const hook = $.NSURL.URLWithString("obsidian://hook-get-address");
  const before = text(window, "AXTitle");
  function unchanged() {
    const current = attribute(app, "AXFocusedWindow") || attribute(app, "AXMainWindow");
    return current && window.isEqual(current) && before === text(current, "AXTitle");
  }
  let requestedAt;
  const note = withTemporaryClipboard(() => {
    requestedAt = $.NSPasteboard.generalPasteboard.changeCount;
    // JXA converts an NSURL inside a JavaScript array to a dictionary.
    // JXA also tries to call a null completion handler when AppKit replies.
    $.NSWorkspace.sharedWorkspace.openURLsWithApplicationAtURLConfigurationCompletionHandler(
      $.NSArray.arrayWithObject(hook), runningApp.bundleURL, config, () => {}
    );
  }, board => {
    if (Number(board.pasteboardItems.count) !== 1) return null;
    const value = ObjC.unwrap(board.stringForType($("public.utf8-plain-text"))) || "";
    const match = value.trim().match(/^\[(.+)\]\(obsidian:\/\/open\?vault=([^\s&#]+)&file=([^\s&#]+)\)$/);
    if (!match || match[1].includes("](") || !unchanged()) return null;
    try {
      const vault = decodeURIComponent(match[2]);
      const file = decodeURIComponent(match[3]);
      if (!vault.trim() || /[\/\\]/.test(vault) || /[\x00-\x1f\\]/.test(vault + file)) return null;
      const parts = file.split("/");
      if (parts.some(part => !part.trim() || part === "." || part === "..")) return null;
      const title = parts.pop().replace(/\.md$/i, "");
      if (!title.trim()) return null;
      return { title, vault, file };
    } catch (_) {
      return null;
    }
  });
  if (note) return note;
  // With URI callbacks disabled Obsidian silently ignores the request. Never fall back after a competing copy.
  return requestedAt === $.NSPasteboard.generalPasteboard.changeCount && unchanged() ? { caption: before } : null;
`;

async function noteFromCaption(caption: string): Promise<Note | undefined> {
  const label = caption.normalize().match(/^(.+) - Obsidian v?\d+(?:\.\d+)+$/)?.[1];
  if (!label) return;
  try {
    const registry = join(homedir(), "Library/Application Support/obsidian/obsidian.json");
    const { vaults }: { vaults: Record<string, { path: string; open?: boolean }> } = JSON.parse(
      await fs.readFile(registry, "utf8"),
    );
    // Both names can contain the separator. Match a registered suffix instead of splitting the title.
    const matches = Object.values(vaults).filter(
      (v) => isAbsolute(v.path) && label.endsWith(" - " + basename(v.path).normalize()),
    );
    if (matches.length !== 1 || !matches[0].open) return;
    const vault = basename(matches[0].path).normalize();
    const title = label.slice(0, -(" - " + vault).length);
    if (!title.trim() || /[/\\#\p{Cc}]/u.test(title) || title === "." || title === "..") return;
    return { title, vault, file: title };
  } catch {
    return;
  }
}

export async function obsidianLinks(): Promise<Link[]> {
  const result = await readWindow<Note | { caption: string }>("md.obsidian", address);
  const note = result && "caption" in result ? await noteFromCaption(result.caption) : result;
  if (!note) throw new LinkingError("Open a note in Obsidian. For full paths, enable Allow URI callbacks.");
  const url = `obsidian://open?vault=${encodeURIComponent(note.vault)}&file=${encodeURIComponent(note.file)}`;
  return [{ kind: "item", app: "Obsidian", title: note.title, url }];
}
