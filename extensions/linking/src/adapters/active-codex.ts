import { homedir } from "node:os";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { Link } from "../link";
import { readWindow } from "./accessibility";
import { chatTitle, codexChats, localCodexDocument, localCodexId } from "./codex";

const bundle = "com.openai.codex";
export const deepLinkLabels = [
  "copy chat deep link",
  "copy thread deep link",
  "copy thread link",
  "复制聊天深度链接",
  "复制对话深度链接",
  "复制会话链接",
  "chat-deeplink kopieren",
];

const postShortcut = `
  function postShortcut() {
    ObjC.bindFunction("CGEventSourceCreate", ["id", ["int"]]);
    const source = $.CGEventSourceCreate(0);
    if (source.isNil()) return false;
    ObjC.bindFunction("CGEventCreateKeyboardEvent", ["id", ["id", "unsigned short", "bool"]]);
    ObjC.bindFunction("CGEventSetFlags", ["void", ["id", "unsigned long long"]]);
    ObjC.bindFunction("CGEventPostToPid", ["void", ["int", "id"]]);
    for (const down of [true, false]) {
      const event = $.CGEventCreateKeyboardEvent(source, 37, down);
      if (event.isNil()) return false;
      $.CGEventSetFlags(event, (1 << 20) | (1 << 19));
      $.CGEventPostToPid(runningApp.processIdentifier, event);
    }
    return true;
  }`;

export const chatShortcut = `${postShortcut}
  if (!runningApp.active) return null;
  return withTemporaryClipboard(() => runningApp.active && postShortcut(), copiedLink);
`;

// Raycast can have focus while the form is open. Only use the exact command in Codex's own menu.
const copyDeepLink = `${postShortcut}
  const labels = ${JSON.stringify([...deepLinkLabels, "copy deep link", "copy deeplink", "复制深度链接"])};
  const pathLabels = ["copy conversation path","copy chat path","复制对话路径","复制会话路径","konversationspfad kopieren"];
  let pathItem, shortcutUnavailable = false;
  const queue = children(attribute(app, "AXMenuBar")).slice(1);
  for (let i = 0; queue.length && i < 400; i++) {
    const entry = queue.shift();
    const label = text(entry, "AXTitle").toLowerCase();
    if (text(entry, "AXMenuItemCmdChar").toLowerCase() === "l" &&
        Number(ObjC.unwrap(attribute(entry, "AXMenuItemCmdModifiers"))) === 2) shortcutUnavailable = true;
    if (pathLabels.includes(label)) {
      const enabled = attribute(entry, "AXEnabled");
      if (enabled && ObjC.unwrap(enabled)) pathItem = entry;
      continue;
    }
    if (!labels.includes(label)) {
      queue.push(...children(entry));
      continue;
    }
    const enabled = attribute(entry, "AXEnabled");
    if (!enabled || !ObjC.unwrap(enabled)) { shortcutUnavailable = true; continue; }
    return withTemporaryClipboard(() => {
      if (press(entry)) return true;
      // Only a verified Command-Option-L binding can fall back to a process-targeted shortcut.
      if (text(entry, "AXMenuItemCmdChar").toLowerCase() !== "l" ||
          Number(ObjC.unwrap(attribute(entry, "AXMenuItemCmdModifiers"))) !== 2) return false;
      const front = ObjC.unwrap($.NSWorkspace.sharedWorkspace.frontmostApplication.bundleIdentifier);
      return (front === argv[0] || front === "com.raycast.macos") && postShortcut();
    }, copiedLink);
  }
  if (pathItem) return withTemporaryClipboard(() => press(pathItem), board => ({
    path: ObjC.unwrap(board.stringForType($("public.file-url"))) || copiedLink(board).url
  }));
  if (shortcutUnavailable || queue.length) return null;
  // Some Codex builds handle Copy Chat Deep Link without exposing a macOS menu entry.
  return withTemporaryClipboard(() => {
    const front = ObjC.unwrap($.NSWorkspace.sharedWorkspace.frontmostApplication.bundleIdentifier);
    if (!runningApp.active && front !== "com.raycast.macos") return false;
    return postShortcut();
  }, copiedLink);
`;

// The path is evidence of identity only. The exporter independently verifies the selected session.
function conversationId(value: string) {
  try {
    const file = value.startsWith("file:") ? fileURLToPath(value) : value.replace(/^~\//, homedir() + "/");
    if (!file.startsWith("/")) return;
    const path = relative(homedir(), file);
    const match =
      /^\.codex\/sessions\/(\d{4})\/(\d\d)\/(\d\d)\/rollout-\1-\2-\3T\d\d-\d\d-\d\d-([a-f\d-]{36})\.jsonl$/i.exec(path);
    if (match) return localCodexId("codex://threads/" + match[4]);
  } catch {
    return;
  }
}

type Surface = { title: string; url: string; selected?: boolean };

// Only inspect outer documents and selected navigation rows. Conversation text can contain unrelated links.
const currentWindow = String.raw`
  const surfaces = [];
  function record(node, selected) {
    const title = text(node, "AXTitle") || (selected ? text(node, "AXDescription") : "");
    const document = text(node, "AXDocument");
    const url = text(node, "AXURL");
    surfaces.push({ title, url: document || url, selected });
    if (url && document && url !== document) surfaces.push({ title, url, selected });
  }
  record(window, false);
  const queue = [{ node: window, navigation: false }];
  for (let i = 0; queue.length && i < 280; i++) {
    const {node, navigation} = queue.shift();
    const role = text(node, "AXRole");
    const subrole = text(node, "AXSubrole");
    if (["AXTextField", "AXTextArea", "AXStaticText", "AXMenu", "AXToolbar", "AXImage"].includes(role) ||
        ["AXLandmarkMain", "AXDocumentArticle"].includes(subrole)) continue;
    if (role === "AXWebArea") {
      const url = text(node, "AXURL");
      if (url && !/^(?:app|file|codex):/i.test(url)) continue;
      record(node, false);
    }
    const sidebar = navigation || subrole === "AXLandmarkNavigation" || subrole === "AXSourceList" ||
      /sidebar|(?:thread|chat|conversation)[-_]?list/i.test(text(node, "AXIdentifier") || text(node, "AXDOMIdentifier"));
    if (sidebar) {
      const selected = attribute(node, "AXSelected");
      const current = attribute(node, "AXARIACurrent");
      if ((selected && ObjC.unwrap(selected) === true) ||
          (current && ["page","true"].includes(String(ObjC.unwrap(current))))) {
        record(node, true);
        continue;
      }
      const rows = attribute(node, "AXSelectedRows") || attribute(node, "AXSelectedChildren");
      if (rows && Number(rows.count)) {
        if (Number(rows.count) !== 1) return null;
        record(rows.objectAtIndex(0), true);
        continue;
      }
    }
    if (!["AXButton", "AXLink", "AXRow"].includes(role)) {
      for (const child of children(node)) queue.push({node: child, navigation: sidebar});
    }
  }
  return surfaces;
`;

function normalizedTitle(title: string) {
  return title
    .normalize("NFC")
    .replace(/[\u200b\u200e\u200f\ufeff]/g, "")
    .replace(/\s+/gu, " ")
    .trim();
}

function windowTitle(surface: Surface) {
  let title = surface.title.trim();
  if (!surface.selected) {
    title = title
      .replace(/^(?:Codex|ChatGPT)\s*[-–—:·|]\s+/i, "")
      .replace(/\s+[-–—·|]\s*(?:Codex|ChatGPT)$/i, "")
      .trim();
  }
  if (/^(?:Codex|ChatGPT|Guardian review|New chat|New thread|Settings)$/i.test(title)) return "";
  if (/\.{3}$|…$/.test(title) || chatTitle(title) !== title) return "";
  return normalizedTitle(title);
}

function shell(input: string) {
  const url = localCodexDocument(input);
  if (!url || url.hash) return false;
  if (url.protocol === "app:" && url.hostname === "-") return ["", "/", "/index.html"].includes(url.pathname);
  return url.protocol === "file:" && url.pathname.endsWith("/index.html");
}

export async function currentCodexChat(): Promise<Link | undefined> {
  const surfaces = await readWindow<Surface[]>(bundle, currentWindow).catch(() => null);
  if (!surfaces?.length) return;
  const ids = new Set<string>();
  const titles = new Set(surfaces.map(windowTitle).filter(Boolean));
  for (const { url } of surfaces) {
    if (!url || shell(url)) continue;
    const id = localCodexId(url);
    if (!id) return;
    ids.add(id);
  }
  if (ids.size > 1) return;
  let [id] = ids;
  if (!id) {
    const copied = await readWindow<{ url: string } | { path: string }>(bundle, copyDeepLink).catch(() => null);
    if (copied) {
      const target = "path" in copied ? conversationId(copied.path) : localCodexId(copied.url);
      if (!target) return;
      id = target;
    }
  }
  if (!id && titles.size !== 1) return;
  const chats = await codexChats(true).catch(() => []);
  const [title] = titles;
  let link: Link;
  if (id) {
    const url = "codex://threads/" + id;
    const indexed = chats.find((chat) => chat.link.url.toLowerCase() === url);
    link = { kind: "item", app: "Codex", title: chatTitle(indexed?.link.title || title || "") || "Codex", url };
  } else {
    // A user can also name a chat with the same prefix or suffix as the application.
    const candidates = new Set([title]);
    for (const surface of surfaces) {
      if (windowTitle(surface)) candidates.add(normalizedTitle(surface.title));
    }
    const matches = chats.filter((chat) => candidates.has(normalizedTitle(chat.link.title)));
    if (matches.length !== 1) return;
    link = matches[0].link;
  }
  const latest = await readWindow<Surface[]>(bundle, currentWindow).catch(() => null);
  if (JSON.stringify(latest) === JSON.stringify(surfaces)) return link;
}
