import { getPreferenceValues } from "@raycast/api";
import { getOAuthToken } from "./googleAuth";

export enum QueryTypes {
  fileName = "fileName",
  fullText = "fullText",
  starred = "starred",
}

export enum ScopeTypes {
  user = "user",
  allDrives = "allDrives",
}

export type User = {
  displayName: string;
  emailAddress: string;
};

export type ImageMediaMetadata = {
  width: number;
  height: number;
  cameraMake?: string;
  cameraModel?: string;
  time?: string;
  location?: {
    latitude: number;
    longitude: number;
  };
};

export type VideoMediaMetadata = {
  width: number;
  height: number;
  durationMillis: number;
};

export type File = {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  webContentLink?: string;
  size?: string;
  modifiedTime: string;
  createdTime?: string;
  modifiedByMeTime?: string;
  viewedByMeTime?: string;
  sharedWithMeTime?: string;
  lastModifyingUser?: User;
  owners?: User[];
  shared?: boolean;
  copyRequiresWriterPermission?: boolean;
  imageMediaMetadata?: ImageMediaMetadata;
  videoMediaMetadata?: VideoMediaMetadata;
  thumbnailLink?: string;
  starred: boolean;
  parents?: string[];
  filePath?: string;
  capabilities?: {
    canTrash: boolean;
  };
};

type FileData = {
  id: string;
  name: string;
  parents: string[];
};

type DriveFilesResponse = {
  files?: File[];
  error?: {
    message?: string;
  };
};

// For the whole list of properties, look at: https://developers.google.com/drive/api/reference/rest/v3/files

const FILE_FIELDS =
  "id, name, mimeType, webViewLink, webContentLink, size, modifiedTime, createdTime, modifiedByMeTime, viewedByMeTime, sharedWithMeTime, lastModifyingUser(displayName,emailAddress), owners(displayName,emailAddress), shared, copyRequiresWriterPermission, imageMediaMetadata(width,height,cameraMake,cameraModel,time,location), videoMediaMetadata(width,height,durationMillis), thumbnailLink, starred, capabilities(canTrash), parents";

const EXTENSION_SEARCH_PARAMS = `files(${FILE_FIELDS})`;

const AI_EXTENSION_SEARCH_PARAMS =
  "files(id, name, mimeType, webViewLink, webContentLink, size, modifiedTime, thumbnailLink, starred, capabilities(canTrash), parents, " +
  // Additional fields useful for AI analysis:
  "description, fileExtension, fullFileExtension, contentHints/indexableText, " +
  "createdTime, modifiedTime, modifiedByMeTime, viewedByMeTime, sharedWithMeTime, " +
  "lastModifyingUser(displayName,emailAddress), " +
  "owners(displayName,emailAddress), " +
  "shared, copyRequiresWriterPermission, " +
  "spaces, folderColorRgb, " +
  "trashed, explicitlyTrashed, trashedTime, " +
  "properties, appProperties, " +
  "imageMediaMetadata(width,height,cameraMake,cameraModel,location,time,rotation), " +
  "videoMediaMetadata(width,height,durationMillis), " +
  "shortcutDetails(targetId,targetMimeType), " +
  "quotaBytesUsed, version, originalFilename, " +
  "exportLinks, iconLink, hasThumbnail)";

interface BaseGetFilesParams {
  scope: ScopeTypes;
  useAIParams?: boolean;
}

interface StandardGetFilesParams extends BaseGetFilesParams {
  queryType: QueryTypes;
  queryText?: string;
  parentId?: string;
}

interface AIGetFilesParams extends BaseGetFilesParams {
  query: string;
}

function getSearchParams({ scope, useAIParams = false, ...params }: StandardGetFilesParams | AIGetFilesParams) {
  const urlParams = new URLSearchParams();

  // Build the query string
  if ("queryType" in params) {
    const escapedText = params.queryText?.replace(/[\\']/g, "\\$&") ?? "";
    const hasSearchText = escapedText.length > 0;

    // When navigating (has parentId), always filter by parent
    // When searching (has query text), search everywhere
    // When neither, show only root files
    const parentClause =
      "parentId" in params && params.parentId
        ? `'${params.parentId}' in parents`
        : !hasSearchText && params.queryType !== QueryTypes.starred
          ? "'root' in parents"
          : null;

    // Default query
    let q = "trashed = false";

    if (params.queryType === QueryTypes.fileName) {
      q = escapedText ? `name contains '${escapedText}' and trashed = false` : "trashed = false";
    } else if (params.queryType === QueryTypes.fullText) {
      q = escapedText
        ? `(name contains '${escapedText}' or fullText contains '${escapedText}') and trashed = false`
        : "trashed = false";
    } else if (params.queryType === QueryTypes.starred) {
      q = "starred and trashed = false";
    } else {
      q = "trashed = false";
    }

    if (parentClause) {
      q = `${parentClause} and ${q}`;
    }

    urlParams.append("q", q);

    // Add sorting for specific query types
    if (params.queryType === QueryTypes.fileName || params.queryType === QueryTypes.starred) {
      urlParams.append("orderBy", "recency desc");
    }
  } else {
    urlParams.append("q", `${params.query} and trashed = false`);
  }

  // Common parameters
  urlParams.append("fields", useAIParams ? AI_EXTENSION_SEARCH_PARAMS : EXTENSION_SEARCH_PARAMS);

  if (scope === ScopeTypes.allDrives) {
    urlParams.append("corpora", "allDrives");
    urlParams.append("supportsAllDrives", "true");
    urlParams.append("includeItemsFromAllDrives", "true");
  }

  return urlParams.toString();
}

async function baseGetFiles(params: StandardGetFilesParams | AIGetFilesParams) {
  const url = `https://www.googleapis.com/drive/v3/files?${getSearchParams(params)}`;
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getOAuthToken()}`,
    },
  });
  const data = (await response.json()) as DriveFilesResponse;

  if (!response.ok) {
    throw new Error(data.error?.message ?? `Google Drive request failed: ${response.status} ${response.statusText}`);
  }

  if (!Array.isArray(data.files)) {
    throw new Error(data.error?.message ?? "Google Drive response did not include files.");
  }

  const { displayFilePath } = getPreferenceValues<Preferences>();
  if (displayFilePath) {
    await Promise.all(
      data.files.map(async (file) => {
        file.filePath = await getFilePath(file.id);
      }),
    );
  }

  return data as DriveFilesResponse & { files: File[] };
}

// Standard search using predefined query types
export async function getFiles(params: StandardGetFilesParams) {
  return baseGetFiles(params);
}

// Extracts the file or folder ID from a Google Drive/Docs link
export function getFileIdFromLink(text: string): string | undefined {
  try {
    const url = new URL(text.trim());
    if (!url.hostname.endsWith(".google.com")) return undefined;
    return url.pathname.match(/\/(?:d|folders)\/([\w-]+)/)?.[1] ?? url.searchParams.get("id") ?? undefined;
  } catch {
    return undefined;
  }
}

export async function getFileById(fileId: string): Promise<File> {
  const url = `https://www.googleapis.com/drive/v3/files/${fileId}?${new URLSearchParams({ fields: FILE_FIELDS, supportsAllDrives: "true" })}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${getOAuthToken()}` } });
  const data = (await response.json()) as File & DriveFilesResponse;

  if (!response.ok) {
    throw new Error(data.error?.message ?? `Google Drive request failed: ${response.status} ${response.statusText}`);
  }

  if (getPreferenceValues<Preferences>().displayFilePath) {
    data.filePath = await getFilePath(data.id);
  }

  return data;
}

async function getFilePath(fileId: string): Promise<string> {
  const getFileParents = async (fileId: string) => {
    const getFileUrl = `https://www.googleapis.com/drive/v3/files/${fileId}?fields=name,parents&supportsAllDrives=true`;
    const response = await fetch(getFileUrl, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getOAuthToken()}`,
      },
    });

    return await response.json();
  };

  const getParentPath = async (fileId: string): Promise<string> => {
    const fileData = (await getFileParents(fileId)) as FileData;

    if (!fileData.parents || fileData.parents.length === 0) {
      return fileData.name;
    }

    const parentId = fileData.parents[0];
    const parentPath = await getParentPath(parentId);

    return `${parentPath}/${fileData.name}`;
  };

  // Get the file's parent folder ID first
  const fileData = (await getFileParents(fileId)) as FileData;

  // If file has no parent, return "My Drive"
  if (!fileData.parents || fileData.parents.length === 0) {
    return "My Drive";
  }

  // Build path for parent folder only (excluding the file itself)
  return await getParentPath(fileData.parents[0]);
}

export async function getFileParentsById(fileId: string): Promise<string[]> {
  const getFileUrl = `https://www.googleapis.com/drive/v3/files/${fileId}?fields=parents&supportsAllDrives=true`;
  const response = await fetch(getFileUrl, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getOAuthToken()}`,
    },
  });
  const data = (await response.json()) as { parents?: string[] };
  return data.parents ?? [];
}

export function getStarredFiles() {
  return getFiles({ queryType: QueryTypes.starred, scope: ScopeTypes.allDrives });
}

// Advanced search with extended metadata for AI operations
export async function getFilesForAI(params: AIGetFilesParams) {
  return baseGetFiles({
    ...params,
    useAIParams: true,
  });
}
