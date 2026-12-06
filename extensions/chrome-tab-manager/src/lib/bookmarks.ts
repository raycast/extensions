import { runAppleScript } from "@raycast/utils";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

export type Bookmark = {
  key: string;
  title: string;
  url: string;
  /** 例: "ブックマーク バー / 仕事" */
  folder: string;
  profileDir: string;
  profileName: string;
};

type Node = { type: "url" | "folder"; name: string; id: string; url?: string; children?: Node[] };

const CHROME_DIR = join(homedir(), "Library/Application Support/Google/Chrome");

async function listProfiles(): Promise<{ dir: string; name: string }[]> {
  try {
    const state = JSON.parse(await readFile(join(CHROME_DIR, "Local State"), "utf8"));
    const cache: Record<string, { name?: string }> = state?.profile?.info_cache ?? {};
    return Object.entries(cache).map(([dir, info]) => ({ dir, name: info.name ?? dir }));
  } catch (error) {
    // 読めない理由が権限なら、Default を試しても同じなのでそのまま伝える
    if (isPermissionError(error)) throw error;
    return [{ dir: "Default", name: "Default" }];
  }
}

function isPermissionError(error: unknown) {
  const code = (error as NodeJS.ErrnoException)?.code;
  return code === "EPERM" || code === "EACCES";
}

export const FULL_DISK_ACCESS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles";

// フルディスクアクセスがなくても使えるよう、タブ検索と同じ Automation 権限で Chrome から読む。
// Chrome の AppleScript は、いま使っているプロファイルのブックマークしか返さない
const LIST_BOOKMARKS = `
function run() {
  const chrome = Application("Google Chrome");
  if (!chrome.running()) throw new Error("Open Google Chrome, then try again");
  const out = [];
  function walk(folder, path) {
    const items = folder.bookmarkItems;
    const ids = items.id();
    const titles = items.title();
    const urls = items.url();
    ids.forEach((id, i) => out.push({ id: String(id), title: titles[i], url: urls[i], folder: path.join(" / ") }));
    const subs = folder.bookmarkFolders();
    const names = folder.bookmarkFolders.title();
    subs.forEach((sub, i) => walk(sub, path.concat([names[i]])));
  }
  const roots = chrome.bookmarkFolders();
  const rootNames = chrome.bookmarkFolders.title();
  roots.forEach((root, i) => walk(root, [rootNames[i]]));
  return JSON.stringify(out);
}
`;

async function listBookmarksFromChrome(): Promise<BookmarkList> {
  const items: { id: string; title: string; url: string; folder: string }[] = JSON.parse(
    await runAppleScript(LIST_BOOKMARKS, { language: "JavaScript", timeout: 30000 }),
  );
  const bookmarks = items.map((item) => ({
    key: `chrome:${item.id}`,
    title: item.title,
    url: item.url,
    folder: item.folder,
    profileDir: "",
    profileName: "",
  }));
  return { bookmarks, profileCount: 1, limited: true };
}

const BOOKMARK_FILES = ["Bookmarks", "AccountBookmarks"];

function walk(node: Node, path: string[], out: Bookmark[], profile: { dir: string; name: string }, file: string) {
  if (node.type === "url" && node.url) {
    out.push({
      key: `${profile.dir}:${file}:${node.id}`,
      title: node.name,
      url: node.url,
      folder: path.join(" / "),
      profileDir: profile.dir,
      profileName: profile.name,
    });
    return;
  }
  for (const child of node.children ?? []) walk(child, [...path, node.name], out, profile, file);
}

export type BookmarkList = {
  bookmarks: Bookmark[];
  profileCount: number;
  /** フルディスクアクセスがなく、いま使っているプロファイルしか読めていない */
  limited: boolean;
};

export async function listBookmarks(): Promise<BookmarkList> {
  try {
    return await listBookmarksFromFiles();
  } catch (error) {
    if (isPermissionError(error)) return listBookmarksFromChrome();
    throw error;
  }
}

async function listBookmarksFromFiles(): Promise<BookmarkList> {
  const profiles = await listProfiles();
  const bookmarks: Bookmark[] = [];
  let profileCount = 0;
  let firstError: unknown;
  for (const profile of profiles) {
    // ログイン中のアカウントのブックマークは AccountBookmarks に分かれて入る
    let loaded = false;
    const seen = new Set<string>();
    for (const file of BOOKMARK_FILES) {
      let data: { roots: Record<string, Node> };
      try {
        data = JSON.parse(await readFile(join(CHROME_DIR, profile.dir, file), "utf8"));
      } catch (error) {
        // ファイルがないのは普通なので飛ばす。それ以外の失敗は、全部失敗したときに伝える
        if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") firstError ??= error;
        continue;
      }
      loaded = true;
      const found: Bookmark[] = [];
      for (const root of Object.values(data.roots)) {
        if (root && typeof root === "object" && root.type === "folder") {
          for (const child of root.children ?? []) walk(child, [root.name], found, profile, file);
        }
      }
      // 2 つのファイルに同じものがあれば 1 件にする
      for (const bookmark of found) {
        const key = `${bookmark.url}\n${bookmark.folder}`;
        if (seen.has(key)) continue;
        seen.add(key);
        bookmarks.push(bookmark);
      }
    }
    if (loaded) profileCount++;
  }
  if (profileCount === 0 && firstError) throw firstError;
  return { bookmarks, profileCount, limited: false };
}

/** ブックマークのプロファイルで開く。Chrome が起動中なら既存のプロセスに新しいタブとして渡される */
export async function openInProfile(url: string, profileDir: string) {
  if (!profileDir) {
    await promisify(execFile)("open", ["-a", "Google Chrome", url]);
    return;
  }
  await promisify(execFile)("open", ["-na", "Google Chrome", "--args", `--profile-directory=${profileDir}`, url]);
}
