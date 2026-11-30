import { type DeveloperKind, type DeveloperSettings } from "./developer-settings";

export function clampSecretIndex(index: number, batchSize: number): number {
  if (!Number.isInteger(batchSize) || batchSize < 1 || !Number.isInteger(index) || index < 0) {
    return 0;
  }
  return Math.min(index, batchSize - 1);
}

export function activeBatchSize(settings: DeveloperSettings): number {
  if (settings.kind === "token") {
    return settings.tokenMode.batchSize;
  }
  if (settings.kind === "uuid") {
    return settings.uuidMode.batchSize;
  }
  if (settings.kind === "aes") {
    return settings.aesMode.batchSize;
  }
  return settings.applicationMode.batchSize;
}

export function visibleDeveloperRowIds(settings: DeveloperSettings): string[] {
  const ids = Array.from({ length: activeBatchSize(settings) }, (_, index) => `secret-${index}`);
  ids.push("kind");
  if (settings.kind === "token") {
    ids.push("size", "encoding", ...encodingRows(settings.tokenMode.encoding), "format");
    if (settings.tokenMode.format !== "plain") {
      ids.push("variable");
    }
  } else if (settings.kind === "uuid") {
    ids.push("version", "uppercase", "hyphens", "braces", "format");
    if (settings.uuidMode.format !== "plain") {
      ids.push("variable");
    }
  } else if (settings.kind === "aes") {
    ids.push("size", "encoding", ...encodingRows(settings.aesMode.encoding), "format");
    if (settings.aesMode.format !== "plain") {
      ids.push("variable");
    }
  } else {
    ids.push("preset", "size", "encoding", ...encodingRows(settings.applicationMode.encoding), "format");
    if (settings.applicationMode.format !== "plain") {
      ids.push("variable");
    }
  }
  ids.push("batch");
  return ids;
}

export function developerKindTitle(kind: DeveloperKind): string {
  if (kind === "token") {
    return "Token";
  }
  if (kind === "uuid") {
    return "UUID";
  }
  if (kind === "aes") {
    return "AES Key";
  }
  return "Application Secret";
}

function encodingRows(encoding: DeveloperSettings["tokenMode"]["encoding"]): string[] {
  if (encoding === "hex") {
    return ["hex-case"];
  }
  return ["padding"];
}
