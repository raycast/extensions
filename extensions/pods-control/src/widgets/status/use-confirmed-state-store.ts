import { mkdirSync, watch } from "fs";
import { environment } from "@raycast/api";
import { useEffect, useState } from "react";
import { CONFIRMED_STATE_FILE_NAME, type ConfirmedStateStore } from "../../confirmed-state/format";
import { readConfirmedStateStore } from "../../confirmed-state/read";

export function useConfirmedStateStore(): ConfirmedStateStore {
  const [store, setStore] = useState(readConfirmedStateStore);
  useEffect(() => {
    try {
      mkdirSync(environment.supportPath, { recursive: true });
      // Watch the folder, not the file: each write renames a temporary file over the store file, which
      // replaces it and would end a watch on the file itself.
      const watcher = watch(environment.supportPath, (_eventType, fileName) => {
        if (fileName === CONFIRMED_STATE_FILE_NAME) setStore(readConfirmedStateStore());
      });
      watcher.on("error", (error) => console.error("Failed to watch the last confirmed state", error));
      // A write can land between the first render's read and the start of the watch.
      setStore(readConfirmedStateStore());
      return () => watcher.close();
    } catch (error) {
      console.error("Failed to watch the last confirmed state", error);
      return undefined;
    }
  }, []);
  return store;
}
