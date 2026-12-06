import { t } from "./i18n/strings";

export type ErrorCode =
  | "invalid-name"
  | "finder-permission-denied"
  | "finder-unavailable"
  | "folder-missing"
  | "folder-read-only"
  | "volume-unavailable"
  | "name-exhausted"
  | "clipboard-empty"
  | "nothing-to-undo"
  | "selection-empty"
  | "invalid-destination"
  | "unsafe-archive"
  | "not-supported"
  | "too-large"
  | "timeout"
  | "aborted"
  | "command-failed"
  | "password-required"
  | "wrong-password"
  | "unknown";

export class FileKitError extends Error {
  readonly code: ErrorCode;
  readonly hint?: string;

  constructor(code: ErrorCode, message: string, hint?: string) {
    super(message);
    this.name = "FileKitError";
    this.code = code;
    this.hint = hint;
  }
}

export function isFileKitError(value: unknown): value is FileKitError {
  return value instanceof FileKitError;
}

export function errnoCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

/** Maps a Node filesystem error that happened while writing into `dir` to a user-facing error. */
export function toWriteError(error: unknown, dir: string): unknown {
  switch (errnoCode(error)) {
    case "EACCES":
    case "EPERM":
    case "EROFS":
      return new FileKitError("folder-read-only", t("error.readOnly", { dir }), t("error.readOnly.hint"));
    case "ENOENT":
    case "ENOTDIR":
      return new FileKitError("folder-missing", t("error.missing", { dir }));
    default:
      return error;
  }
}

export function describeError(error: unknown): { title: string; message?: string } {
  if (isFileKitError(error)) {
    return { title: error.message, message: error.hint };
  }
  if (error instanceof Error) {
    return { title: t("error.generic"), message: error.message };
  }
  return { title: t("error.generic"), message: String(error) };
}
