import { join } from "path";
import { promisify } from "util";
import { readFile } from "simple-plist";

const readPlist = promisify(readFile);

export const ORION_DEFAULT_PROFILE = "Defaults";

export type OrionProfile = {
  path: string;
  name: string;
};

export type OrionFavoriteItem = {
  id?: string;
  parentId?: string;
  title?: string;
  url?: string;
  type?: string;
  index?: number;
};

export type OrionProfilesPlist = {
  defaults?: {
    name?: string;
  };
  profiles?: Array<{
    identifier?: string;
    name?: string;
  }>;
};

export type OrionBookmark = {
  id: string;
  title: string;
  url: string;
  folder: string;
};

export type OrionFolder = {
  id: string;
  title: string;
  icon: string;
};

export type PlistReader = (filePath: string) => Promise<unknown>;

function isMissingFileError(error: unknown) {
  return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
}

function unwrapPlistObject<T>(raw: unknown): T | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && typeof value === "object" ? (value as T) : undefined;
}

export function parseOrionProfiles(raw: unknown): OrionProfile[] {
  const plist = unwrapPlistObject<OrionProfilesPlist>(raw);
  const defaultName = plist?.defaults?.name?.trim() || ORION_DEFAULT_PROFILE;
  const profiles: OrionProfile[] = [{ path: ORION_DEFAULT_PROFILE, name: defaultName }];
  const seen = new Set<string>([ORION_DEFAULT_PROFILE]);

  for (const profile of plist?.profiles ?? []) {
    const identifier = profile?.identifier?.trim();
    if (!identifier || seen.has(identifier)) {
      continue;
    }

    seen.add(identifier);
    profiles.push({
      path: identifier,
      name: profile?.name?.trim() || identifier,
    });
  }

  return profiles;
}

export function orionProfileToRead(profiles: OrionProfile[], currentProfile: string): string {
  if (currentProfile && profiles.some((profile) => profile.path === currentProfile)) {
    return currentProfile;
  }

  return profiles[0]?.path || ORION_DEFAULT_PROFILE;
}

export function extractOrionBookmarks(raw: unknown): { bookmarks: OrionBookmark[]; folders: OrionFolder[] } {
  const map = unwrapPlistObject<Record<string, OrionFavoriteItem>>(raw);
  if (!map) {
    return { bookmarks: [], folders: [] };
  }

  const items = Object.entries(map)
    .filter((entry): entry is [string, OrionFavoriteItem] => Boolean(entry[1] && typeof entry[1] === "object"))
    .map(([key, item]) => ({
      ...item,
      id: item.id?.trim() || key,
    }));

  const foldersById = new Map<string, OrionFavoriteItem & { id: string }>();
  for (const item of items) {
    if (item.type === "folder") {
      foldersById.set(item.id, item);
    }
  }

  const folderPathCache = new Map<string, string>();
  function getFolderPath(folderId?: string): string {
    if (!folderId) {
      return "";
    }

    const cached = folderPathCache.get(folderId);
    if (cached !== undefined) {
      return cached;
    }

    const segments: string[] = [];
    const visited = new Set<string>();
    let currentId: string | undefined = folderId;

    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const folder = foldersById.get(currentId);
      const title = folder?.title?.trim();
      if (!folder || !title) {
        break;
      }

      segments.push(title);
      currentId = folder.parentId;
    }

    const path = segments.reverse().join("/");
    folderPathCache.set(folderId, path);
    return path;
  }

  const folders: OrionFolder[] = [];
  for (const item of items) {
    if (item.type !== "folder") {
      continue;
    }

    const title = getFolderPath(item.id);
    if (!title) {
      continue;
    }

    folders.push({
      id: item.id,
      title,
      icon: "orion.png",
    });
  }

  const bookmarks: OrionBookmark[] = [];
  for (const item of items) {
    if (item.type !== "bookmark" || !item.url?.trim()) {
      continue;
    }

    const url = item.url.trim();
    bookmarks.push({
      id: item.id,
      title: item.title?.trim() || url,
      url,
      folder: getFolderPath(item.parentId),
    });
  }

  return { bookmarks, folders };
}

export async function readOrionProfiles(
  basePath: string,
  reader: PlistReader = (filePath) => readPlist(filePath),
): Promise<OrionProfile[]> {
  try {
    return parseOrionProfiles(await reader(join(basePath, "profiles")));
  } catch (error) {
    if (isMissingFileError(error)) {
      return [{ path: ORION_DEFAULT_PROFILE, name: ORION_DEFAULT_PROFILE }];
    }
    throw error;
  }
}

export async function readOrionBookmarks(
  basePath: string,
  profile: string,
  reader: PlistReader = (filePath) => readPlist(filePath),
): Promise<{ bookmarks: OrionBookmark[]; folders: OrionFolder[] }> {
  const resolvedProfile = profile || ORION_DEFAULT_PROFILE;

  try {
    return extractOrionBookmarks(await reader(join(basePath, resolvedProfile, "favourites.plist")));
  } catch (error) {
    if (isMissingFileError(error)) {
      return { bookmarks: [], folders: [] };
    }
    throw error;
  }
}
