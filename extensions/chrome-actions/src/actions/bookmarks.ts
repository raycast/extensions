import { readFile } from "fs/promises";
import { join } from "path";
import { getUserDataDir } from "./browser";
import { listProfiles } from "./profiles";

export interface Bookmark {
  id: string;
  title: string;
  url: string;
  /** Folder path, e.g. "Bookmarks Bar / Work". */
  folder: string;
  profile: string;
}

interface BookmarkNode {
  id?: string;
  type?: string;
  name?: string;
  url?: string;
  children?: BookmarkNode[];
}

function collect(node: BookmarkNode, path: string[], profile: string, out: Bookmark[]) {
  if (node.type === "url" && node.url) {
    out.push({
      id: `${profile}:${node.id ?? node.url}`,
      title: node.name || node.url,
      url: node.url,
      folder: path.join(" / "),
      profile,
    });
    return;
  }
  const next = node.name ? [...path, node.name] : path;
  for (const child of node.children ?? []) {
    collect(child, next, profile, out);
  }
}

/**
 * Reads bookmarks from every profile. Signed-in profiles keep synced bookmarks in
 * AccountBookmarks and local ones in Bookmarks, so both files are read when present.
 */
export async function listBookmarks(): Promise<Bookmark[]> {
  const profiles = await listProfiles();
  const bookmarks: Bookmark[] = [];

  for (const profile of profiles) {
    for (const file of ["Bookmarks", "AccountBookmarks"]) {
      try {
        const json = JSON.parse(await readFile(join(getUserDataDir(), profile.dir, file), "utf8"));
        for (const root of Object.values((json.roots ?? {}) as Record<string, BookmarkNode>)) {
          if (root && typeof root === "object") {
            collect(root, [], profile.name, bookmarks);
          }
        }
      } catch {
        // The profile has no such file.
      }
    }
  }

  // The same bookmark can appear in both files of a profile.
  const seen = new Set<string>();
  return bookmarks.filter((bookmark) => {
    const key = `${bookmark.profile}\n${bookmark.url}\n${bookmark.title}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
