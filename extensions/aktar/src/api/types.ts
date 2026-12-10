export type OutputFormat = "url" | "markdown" | "html" | "custom";

export type Status = {
  app: string;
  version: string;
  build: string;
  apiVersion: number;
  defaultDestinationId: string | null;
  outputFormat: OutputFormat;
  /** Missing before Aktar added watched folders. */
  watching?: { paused: boolean; folders: number };
};

/**
 * The kind of storage: S3-compatible, WebDAV (Nextcloud too), SFTP, or
 * "http", a custom uploader whose server names the file and returns its
 * link (no bucket, keys or folders; Imgur too). Aktar for Mac 0.28.0 / Windows
 * 0.22.0 add "ftp" (FTP and FTPS), "scp", "github", "immich", "pcloud" and
 * "local" (a folder on that computer). Aktar for Mac 0.23.0
 * and Aktar for Windows 0.17.0 send it; the client fills in "s3" for older
 * versions, which only had S3. Left open for kinds a newer Aktar adds.
 */
export type DestinationKind =
  "s3" | "webdav" | "sftp" | "http" | "ftp" | "scp" | "github" | "immich" | "pcloud" | "local" | (string & {});

/**
 * What a destination can do (Aktar for Mac 0.28.0 / Windows 0.22.0 and
 * later). Older versions don't send it: see `capabilitiesOf` for the
 * fallback by kind.
 */
export type Capabilities = {
  /** Aktar names the file and can address it by key: folders, Replace File, Copy Key. */
  keys: boolean;
  /** Its files can be listed (browsed). */
  list: boolean;
  copy: boolean;
  rename: boolean;
  temporaryLinks: boolean;
  /** Delete After. */
  expiryRules: boolean;
  fileRequests: boolean;
  sharePages: boolean;
  /** A file's link is the public base URL + its key. Without it, never build one: use the link Aktar gives. */
  keyLinks: boolean;
  exists: boolean;
  delete: boolean;
};

export type Destination = {
  id: string;
  name: string;
  kind: DestinationKind;
  /** Aktar's preset ID, e.g. "cloudflareR2", "amazonS3", "webdav", "sftp" or "customHTTP". */
  provider: string;
  providerName: string;
  /** Empty for WebDAV and custom uploaders; the base folder on the server for SFTP. */
  bucket: string;
  publicBaseURL: string;
  isDefault: boolean;
  /**
   * Whether a link shortener is set up, so Aktar can make short links for
   * this destination's uploads. Missing (older Aktar) means unknown: the
   * extension still offers short links, and Aktar answers 409 if there's none.
   */
  hasShortener?: boolean;
  /** A custom uploader set up from Aktar's provider list ("imgur"); missing or null otherwise. */
  uploadProvider?: string | null;
  /** What it can do; missing from older Aktar versions. Use `capabilitiesOf`. */
  capabilities?: Partial<Capabilities> | null;
};

export type Upload = {
  id: string;
  filename: string;
  /** For a custom uploader, only the link's path: use `url` for the file. */
  objectKey: string;
  url: string;
  destinationId: string;
  destinationName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  /** When Aktar's lifecycle rule deletes the file. Null keeps it forever; missing before Aktar 0.5.0. */
  expiresAt?: string | null;
  /** When the file was last replaced in place (its link stayed); missing or null when it never was. */
  replacedAt?: string | null;
  /** Copy formats; when the upload has a short link, they use it. */
  formats: Record<OutputFormat, string>;
  /** The active short link from the destination's link shortener, or null. */
  shortUrl?: string | null;
  /** Only on an upload reply whose short link couldn't be made: why. The upload itself succeeded. */
  shortLinkError?: string;
  /**
   * Only on an upload reply: true when nothing was uploaded because the same
   * file was already in that destination, and Aktar reused its existing link.
   */
  reused?: boolean;
  /**
   * Whether Aktar can delete the file: false for a custom uploader's upload
   * without a deletion link. Missing (older Aktar) means it can.
   */
  deletable?: boolean;
  /** Aktar for Mac 0.28.0 / Windows 0.22.0 and later; missing before. */
  starred?: boolean;
  note?: string | null;
  /** Tag names. */
  tags?: string[];
  collections?: { id: string; name: string }[];
  /** The search matched it only through the text in the image. */
  textMatch?: boolean;
  /** History sync: the device that made it, missing for this computer's own. */
  origin?: string | null;
  /**
   * False when its destination isn't on this computer (synced from another
   * device): it can't be deleted or replaced here. Missing means it is.
   */
  destinationAvailable?: boolean;
};

/** An upload's active short link is "active"; "unknown" means updating where it points failed. */
export type ShortLinkStatus = "active" | "expired" | "deleted" | "orphaned" | "unknown";

export type ShortLink = {
  id: string;
  shortUrl: string;
  targetUrl: string;
  /** The shortener's ID, e.g. "shlink" or "dub". */
  provider: string;
  providerName: string;
  status: ShortLinkStatus;
  createdAt: string;
  expiresAt: string | null;
  /** Null when the shortener doesn't report clicks. */
  clicks: number | null;
  lastClickAt: string | null;
};

/**
 * What a move or rename did to the file's short links: "updated" points them
 * at the new key, "orphaned" left them pointing at the old one, and
 * "notUpdated" kept the old file so they still work.
 */
export type ShortLinkMoveStatus = "none" | "updated" | "orphaned" | "notUpdated";

export type BucketFolder = {
  prefix: string;
  name: string;
};

export type BucketObject = {
  key: string;
  name: string;
  size: number;
  lastModified: string | null;
  /** Missing when the destination has no public base URL. */
  url: string | null;
};

export type BucketListing = {
  prefix: string;
  folders: BucketFolder[];
  objects: BucketObject[];
  nextContinuationToken: string | null;
};

export type TemporaryLink = {
  url: string;
  expiresAt: string;
};

export type WatchedFolderStatus = "watching" | "paused" | "disabled" | "accessNeeded" | "notFound" | "error";

export type WatchedFolder = {
  id: string;
  name: string;
  path: string;
  enabled: boolean;
  status: WatchedFolderStatus;
  /** Null uploads to the default destination. */
  destinationID: string | null;
  /** Files waiting for their write to finish. */
  waiting: number;
  uploading: number;
  failed: number;
  /** Files held until the user confirms a large batch in Aktar. */
  awaitingConfirmation: number;
  lastUploadAt: string | null;
};

export type WatchedFolders = {
  paused: boolean;
  /** An ISO-8601 date, or null when paused until resumed (or not paused). */
  pausedUntil: string | null;
  folders: WatchedFolder[];
};
