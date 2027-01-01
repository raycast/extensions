import { LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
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
    await showFailureToast(error instanceof Error ? error : new Error("Keep using local Raycast storage for now."), {
      title: "Could Not Import Into Farhop",
    });
    return false;
  }
}

export async function farhopBackendReady(): Promise<boolean> {
  if (importState === "ready") {
    if (!(await pingFarhopCli())) {
      throw new Error("Farhop CLI is unavailable.");
    }
    return true;
  }
  if (importState === "failed") return false;
  if (!(await pingFarhopCli())) return false;
  importInFlight ??= importLocalStorage().finally(() => {
    importInFlight = undefined;
  });
  return importInFlight;
}
