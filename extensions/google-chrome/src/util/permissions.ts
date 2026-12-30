/** macOS refuses to open Chrome's files with EPERM when Raycast has no Full Disk Access. */
export const isPermissionError = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "EPERM";
