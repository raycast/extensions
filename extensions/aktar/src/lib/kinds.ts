import type { Capabilities, Destination, DestinationKind, Upload } from "../api/types";

const ALL: Capabilities = {
  keys: true,
  list: true,
  copy: true,
  rename: true,
  temporaryLinks: true,
  expiryRules: true,
  fileRequests: true,
  sharePages: true,
  keyLinks: true,
  exists: true,
  delete: true,
};
/** A kind nothing is known about: no keys, browsing, temporary links or Delete After. Deleting is left to each upload's `deletable`. */
const NONE: Capabilities = {
  keys: false,
  list: false,
  copy: false,
  rename: false,
  temporaryLinks: false,
  expiryRules: false,
  fileRequests: false,
  sharePages: false,
  keyLinks: false,
  exists: false,
  delete: true,
};
const SERVER: Capabilities = { ...ALL, temporaryLinks: false, expiryRules: false, fileRequests: false };

/**
 * What each kind can do when Aktar doesn't say (before Aktar for Mac 0.28.0
 * and Aktar for Windows 0.22.0, which only had s3, webdav, sftp and http).
 */
const KIND_CAPABILITIES: Record<string, Capabilities> = {
  s3: ALL,
  webdav: SERVER,
  sftp: SERVER,
  ftp: SERVER,
  github: SERVER,
  local: SERVER,
  pcloud: { ...SERVER, keyLinks: false, sharePages: false },
  scp: { ...SERVER, list: false, copy: false, rename: false },
  http: NONE,
  immich: NONE,
};

/** What a destination can do: what Aktar says, else what its kind can. A kind this extension doesn't know gets nothing it could get wrong. */
export function capabilitiesOf(
  destination: Pick<Destination, "kind"> & { capabilities?: Partial<Capabilities> | null },
) {
  const fallback = KIND_CAPABILITIES[destination.kind] ?? NONE;
  const given = destination.capabilities;
  if (!given || typeof given !== "object") return fallback;
  const result = { ...fallback };
  for (const key of Object.keys(result) as (keyof Capabilities)[]) {
    if (typeof given[key] === "boolean") result[key] = given[key] as boolean;
  }
  return result;
}

type CapabilitySource = Pick<Destination, "kind"> & { capabilities?: Partial<Capabilities> | null };

const KIND_NAMES: Record<string, string> = {
  s3: "S3",
  webdav: "WebDAV",
  sftp: "SFTP",
  http: "Custom Uploader",
  ftp: "FTP",
  scp: "SCP",
  github: "GitHub",
  immich: "Immich",
  pcloud: "pCloud",
  local: "Folder",
};

/** Presets that name their storage better than their kind does. */
const PROVIDER_NAMES: Record<string, string> = { ftps: "FTPS", nextcloud: "Nextcloud" };
const UPLOAD_PROVIDER_NAMES: Record<string, string> = { imgur: "Imgur" };

type KindInfo = DestinationKind | { kind: DestinationKind; provider?: string; uploadProvider?: string | null };

/**
 * "S3", "WebDAV", "Nextcloud", "FTPS", "Imgur", "Custom Uploader",
 * "Folder"..., or the kind itself when a newer Aktar adds one. Takes the
 * kind, or a destination for its preset's name.
 */
export function kindName(of: KindInfo): string {
  if (typeof of !== "string") {
    const byUploader = of.uploadProvider ? UPLOAD_PROVIDER_NAMES[of.uploadProvider] : undefined;
    const byProvider = of.provider ? PROVIDER_NAMES[of.provider] : undefined;
    return byUploader ?? byProvider ?? kindName(of.kind);
  }
  return KIND_NAMES[of] ?? of;
}

/** "a WebDAV", "an SFTP", "an FTP", "a GitHub", "a Custom Uploader": the kind's name with its article, for messages. */
export function aKindName(of: KindInfo) {
  const name = kindName(of);
  // Acronyms are read letter by letter: "an SFTP", "an FTP", but "a GitHub".
  const acronym = /^[A-Z][A-Z0-9]/.test(name);
  const vowelSound = acronym ? "AEFHILMNORSX".includes(name[0]) : /^[aeio]/i.test(name);
  return `${vowelSound ? "an" : "a"} ${name}`;
}

/**
 * Whether the destination's files have keys: files in it can be replaced or
 * put in folders, and their key copied. A custom uploader's and Immich's
 * can't: their server names each file.
 */
export function hasKeys(destination: CapabilitySource) {
  return capabilitiesOf(destination).keys;
}

/** Whether its files can be browsed (SCP has keys but can't list them). */
export function canBrowse(destination: CapabilitySource) {
  const capabilities = capabilitiesOf(destination);
  return capabilities.keys && capabilities.list;
}

/** Whether a file can be renamed or moved on the server. */
export function canMove(destination: CapabilitySource) {
  const capabilities = capabilitiesOf(destination);
  return capabilities.keys && (capabilities.copy || capabilities.rename);
}

/** Whether Aktar can delete files there by key (SCP without shell commands can't). */
export function canDeleteFiles(destination: CapabilitySource) {
  const capabilities = capabilitiesOf(destination);
  return capabilities.keys && capabilities.delete;
}

/** Temporary (presigned) links: S3, or what Aktar says the destination can do. */
export function canMakeTemporaryLinks(destination: CapabilitySource) {
  return capabilitiesOf(destination).temporaryLinks;
}

/** Delete After needs lifecycle rules: S3, or what Aktar says the destination can do. */
export function canDeleteAfter(destination: CapabilitySource) {
  return capabilitiesOf(destination).expiryRules;
}

/** Whether an upload's destination is on this computer; older Aktar versions don't sync history, so every one is. */
export function isOnThisDevice(upload: Pick<Upload, "destinationAvailable">) {
  return upload.destinationAvailable !== false;
}

/** The app's message for an upload whose destination isn't here. */
export const NOT_ON_THIS_DEVICE = "This upload's destination isn't on this device.";

/** "Cloudflare R2 · S3"; just "WebDAV" or "Custom Uploader" when the provider already is the kind. */
export function providerText(destination: Pick<Destination, "kind" | "providerName" | "provider" | "uploadProvider">) {
  const kind = kindName(destination);
  return destination.providerName === kind ? kind : `${destination.providerName} · ${kind}`;
}

/** The destination with its bucket, "Docs (files)", or just its name when it has none (WebDAV, custom uploaders). */
export function destinationLabel(destination: Pick<Destination, "name" | "bucket">) {
  return destination.bucket ? `${destination.name} (${destination.bucket})` : destination.name;
}

/** Where a destination's files are: its bucket, or its name for WebDAV and custom uploaders, which have none. */
export function storageName(destination: Pick<Destination, "name" | "bucket">) {
  return destination.bucket || destination.name;
}

/**
 * Aktar answers 409 when the destination's kind can't do what was asked:
 * "This destination can't make temporary links." or, from Aktar for Windows
 * and Linux, "This destination can't delete uploads after a while (...)".
 * A custom uploader turns down folders, keys and Delete After with "This
 * destination is a custom uploader: ..." (Mac) or "This destination's server
 * names its files, ..." (Windows and Linux), and deleting an upload without
 * a deletion link with "This upload has no deletion link, ...".
 * Like Delete After not being set up, it applies to the whole destination.
 */
export function isUnsupportedByDestination(error: unknown) {
  return (
    error instanceof Error &&
    (error as { status?: number }).status === 409 &&
    /^This (destination can.t (make temporary links|delete uploads after a while)|destination is a custom uploader|destination.s server names its files|upload has no deletion link)/.test(
      error.message,
    )
  );
}
