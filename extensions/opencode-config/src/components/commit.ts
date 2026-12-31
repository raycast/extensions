import { showToast, Toast } from "@raycast/api";
import type { Change } from "../lib/config-file";
import { commitChanges, StaleFileError, ValidationError } from "../lib/edit";
import { loadExtensionSchema, writeOptions } from "../lib/raycast";
import type { Scope } from "../lib/scope";

export interface CommitOptions {
  /** The file version a preview was computed from (see `fileVersion`); a changed file isn't written. */
  expected?: string | null;
  /** Called instead of saving when the file changed since the preview, e.g. to refresh it. */
  onStale?: () => void;
}

/** Validate and write changes to a scope's file, reporting the result in a toast. */
export async function commit(
  scope: Scope,
  changes: Change[],
  successTitle: string,
  options: CommitOptions = {},
): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Saving…" });
  try {
    const { schema } = await loadExtensionSchema(scope.fileKind);
    const result = await commitChanges(scope.path, schema, scope.fileKind, changes, {
      ...writeOptions(),
      expected: options.expected,
    });
    toast.style = Toast.Style.Success;
    toast.title = result.changed ? successTitle : "Nothing to change";
    return true;
  } catch (error) {
    if (error instanceof StaleFileError) {
      toast.style = Toast.Style.Failure;
      toast.title = "The file changed";
      toast.message = "Nothing was saved. The preview now shows the latest version; review it and apply again.";
      options.onStale?.();
      return false;
    }
    toast.style = Toast.Style.Failure;
    toast.title = error instanceof ValidationError ? "Not saved: OpenCode would reject this" : "Couldn't save";
    toast.message = (error as Error).message;
    return false;
  }
}

export function validationMessage(error: unknown): string | undefined {
  return error instanceof ValidationError ? error.message : undefined;
}
