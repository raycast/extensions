import { LocalStorage, showToast, Toast } from "@raycast/api";
import { pingFarhopCli, readFarhopJson } from "./farhop-cli";

type ImportState = "pending" | "ready" | "failed";

let importState: ImportState = "pending";
let importInFlight: Promise<boolean> | undefined;

export function resetFarhopBackendForTests(): void {
  importState = "pending";
  importInFlight = undefined;
}

async function importLocalStorage(): Promise<boolean> {
  try {
    const items = await LocalStorage.allItems();
    const summary = await readFarhopJson<{ ok?: unknown }>("import-raycast", JSON.stringify(items ?? {}));
    if (summary.ok !== true) {
      throw new Error("Farhop import did not complete.");
    }
    importState = "ready";
    return true;
  } catch (error) {
    importState = "failed";
    const message = error instanceof Error ? error.message : "Keep using local Raycast storage for now.";
    await showToast({
      style: Toast.Style.Failure,
      title: "Could Not Import Into Farhop",
      message,
    });
    return false;
  }
}

export async function farhopBackendReady(): Promise<boolean> {
  if (!(await pingFarhopCli())) return false;
  if (importState === "ready") return true;
  if (importState === "failed") return false;
  importInFlight ??= importLocalStorage().finally(() => {
    importInFlight = undefined;
  });
  return importInFlight;
}
