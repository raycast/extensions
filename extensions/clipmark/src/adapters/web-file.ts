import { PopToRootType, showHUD } from "@raycast/api";
import { constants } from "node:fs";
import { open, readdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { LinkingError } from "../link";
import { readWindow } from "./accessibility";
import { browserTab, highlightUrl } from "./browser";

// Only press a pinned extension button in browser chrome. A page can supply its own lookalike controls.
async function pressSingleFile(bundleId: string, url: string) {
  const result = await readWindow<"pressed" | "changed">(
    bundleId,
    String.raw`
      const queue = [{node: window, toolbar: false}];
      const matches = [];
      for (let count = 0; queue.length && count < 500; count++) {
        const {node, toolbar} = queue.shift();
        const role = text(node, "AXRole");
        if (["AXWebArea", "AXScrollArea", "AXMenu", "AXSheet"].includes(role)) continue;
        if (role === "AXToolbar" && /bookmarks|favorites/i.test(text(node, "AXDescription"))) continue;
        if (["AXButton", "AXMenuButton", "AXPopUpButton"].includes(role)) {
          if (!toolbar) continue;
          const label = ["AXTitle", "AXDescription", "AXHelp"].map(name => text(node, name)).join(" ");
          if (/\bSingleFile\b/i.test(label)) matches.push(node);
        } else {
          for (const child of children(node)) queue.push({node: child, toolbar: toolbar || role === "AXToolbar"});
        }
      }
      if (matches.length !== 1) return null;
      const browser = Application(argv[0]);
      const front = browser.windows[0];
      const tab = argv[0] === "com.apple.Safari" ? front.currentTab() : front.activeTab();
      if (tab.url() !== argv[1]) return "changed";
      // Safari can keep AXPress blocked until the user answers its download sheet.
      return press(matches[0], argv[0] === "com.apple.Safari" ? 0.4 : 0) ? "pressed" : null;`,
    true,
    url,
  );
  if (result === "changed") throw new LinkingError("The active tab changed. Open the original page and try again.");
  if (result !== "pressed") {
    throw new LinkingError(
      "Pin SingleFile in the browser toolbar and allow Raycast Accessibility access, or choose Webloc.",
    );
  }
}

async function downloadsIn(directory: string) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => {
    throw new LinkingError("Check the SingleFile download folder in command preferences and allow access to it.");
  });
  return entries
    .filter((entry) => entry.isFile() && !/^(?:\.|id_)/i.test(entry.name) && /\.html?$/i.test(entry.name))
    .map((entry) => join(directory, entry.name));
}

function samePage(header: string, url: string) {
  // A page can quote another snapshot in its body. Only the leading SingleFile comment identifies this file.
  const source =
    /^\s*(?:<!doctype\s+html\b[^>]*>\s*)?(?:<html\b[^>]*>\s*)?<!--\s*Page saved with SingleFile\s+url:[ \t]*([^\r\n]+)/i
      .exec(header)?.[1]
      .trim();
  if (!source || !URL.canParse(source)) return false;
  return highlightUrl(new URL(source).href, "") === highlightUrl(new URL(url).href, "");
}

async function saveHtml(bundleId: string, url: string, directory: string, path: string) {
  const previous = new Set(await downloadsIn(directory));
  const safari = bundleId === "com.apple.Safari";
  if (safari) {
    // Keep the command mounted while Safari takes focus for its per-site download prompt.
    await showHUD("Waiting for SingleFile. Check Safari for a download request.", {
      popToRootType: PopToRootType.Suspended,
    });
  }
  await pressSingleFile(bundleId, url);
  const waitSeconds = safari ? 120 : 60;
  const deadline = Date.now() + waitSeconds * 1000;
  while (Date.now() < deadline) {
    await delay(400);
    for (const candidate of await downloadsIn(directory)) {
      if (previous.has(candidate)) continue;
      const file = await open(candidate, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => undefined);
      if (!file) continue;
      try {
        const before = await file.stat();
        if (!before.isFile() || !before.size) continue;
        const header = Buffer.alloc(16384);
        const { bytesRead } = await file.read(header, 0, header.length, 0);
        // Browsers usually rename a completed download, but some expose the final name earlier.
        await delay(500);
        const after = await file.stat();
        if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) continue;
        if (!samePage(header.toString("utf8", 0, bytesRead), url)) {
          previous.add(candidate);
          continue;
        }
        const output = await open(path, "wx", 0o600);
        try {
          for await (const chunk of file.createReadStream({ autoClose: false })) await output.writeFile(chunk);
        } finally {
          await output.close();
        }
        const final = await file.stat();
        if (final.size !== after.size || final.mtimeMs !== after.mtimeMs) {
          throw new LinkingError("The SingleFile download changed while it was being copied. Please retry.");
        }
        return;
      } finally {
        await file.close();
      }
    }
  }
  throw new LinkingError(
    `No matching SingleFile HTML appeared in ${waitSeconds} seconds. Check download permissions and the download folder.`,
  );
}

export async function captureWebFile(bundleId: string, downloads?: string) {
  const { title, url } = await browserTab(bundleId);
  return {
    title,
    async write(path: string, format: "html" | "webloc") {
      if (format === "html") {
        const folder = downloads?.replace(/^~(?=\/|$)/, homedir()) || join(homedir(), "Downloads");
        return saveHtml(bundleId, url, folder, path);
      }
      const escaped = new URL(url).href.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>URL</key><string>${escaped}</string></dict></plist>
`;
      await writeFile(path, plist, { flag: "wx", mode: 0o600 });
    },
  };
}
