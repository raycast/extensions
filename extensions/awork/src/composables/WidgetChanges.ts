import { environment } from "@raycast/api";
import { mkdirSync, watch } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type WidgetChange = "tasks" | "time";
const directory = () => join(environment.supportPath, "widget-changes");

// Commands and widgets run in different workers. Two fixed files carry no user data.
// A stopped widget fetches fresh data when Raycast next runs it.
export async function notifyWidgets(change: WidgetChange) {
  try {
    await mkdir(directory(), { recursive: true });
    await writeFile(join(directory(), change), String(Date.now()));
  } catch {
    // A successful write to awork must remain successful if notifications are unavailable.
    console.warn("Couldn't notify awork widgets");
  }
}

export function watchWidgetChanges(key: string, refresh: () => void) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const relevant = key === "today" ? "time" : key.startsWith("counts:") ? "tasks" : undefined;
  try {
    mkdirSync(directory(), { recursive: true });
    const watcher = watch(directory(), { signal: controller.signal }, (_, file) => {
      if (file && relevant && file !== relevant) return;
      clearTimeout(timer);
      timer = setTimeout(refresh, 200);
    });
    watcher.on("error", () => watcher.close());
  } catch {
    // The regular refresh timer remains active if filesystem events are unavailable.
  }
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}
