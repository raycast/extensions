import { showToast, Toast } from "@raycast/api";
import type { Change } from "../lib/config-file";
import { commitChanges, ValidationError } from "../lib/edit";
import { loadExtensionSchema, writeOptions } from "../lib/raycast";
import type { Scope } from "../lib/scope";

/** Validate and write changes to a scope's file, reporting the result in a toast. */
export async function commit(scope: Scope, changes: Change[], successTitle: string): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Saving…" });
  try {
    const { schema } = await loadExtensionSchema(scope.fileKind);
    const result = await commitChanges(scope.path, schema, scope.fileKind, changes, writeOptions());
    toast.style = Toast.Style.Success;
    toast.title = result.changed ? successTitle : "Nothing to change";
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = error instanceof ValidationError ? "Not saved: OpenCode would reject this" : "Couldn't save";
    toast.message = (error as Error).message;
    return false;
  }
}

export function validationMessage(error: unknown): string | undefined {
  return error instanceof ValidationError ? error.message : undefined;
}
