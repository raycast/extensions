import { showToast, Toast } from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import { useEffect, useState, useRef, useCallback } from "react";
import { type Config, type Snapshot, type Task } from "./model";
import { fetchView, getConfig, saveConfig, writeItem, PRO_REQUIRED, type TaskChanges } from "./nirvana";
import { signIn, signOut, SIGN_IN_REQUIRED } from "./auth";
import { notifyChange, revision } from "./revision";

export function useView(
  slot: string,
  fallback: Config,
  initial?: Config,
  connectOnOpen = false,
  withNotes = false,
  referenceId?: string,
) {
  const ephemeral = slot === "project-detail" || slot === "directory";
  const [config, setConfig] = useState(initial || fallback);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState<string>();
  const current = useRef(config);
  const abortable = useRef<AbortController | null>(null);
  const pendingTasks = useRef(new Set<string>());
  const saving = useRef(Promise.resolve());
  const seen = useRef<string | undefined>(undefined);
  type Mode = "load" | "connect" | "disconnect" | "refresh";
  const requested = useRef<{ next: Config; mode: Mode } | null>(null);
  const { isLoading: loading, revalidate } = usePromise(
    async () => {
      const signal = abortable.current?.signal;
      const request = requested.current;
      const mode = request?.mode ?? (connectOnOpen ? "connect" : "load");
      const next = request?.next ?? (ephemeral ? fallback : await getConfig(slot, initial || fallback));
      if (signal?.aborted) return;
      current.current = next;
      setConfig(next);
      setError(undefined);
      if (mode !== "refresh") setSnapshot(undefined);
      if (mode === "disconnect" || mode === "connect") {
        await (mode === "disconnect" ? signOut() : signIn());
        await notifyChange();
      }
      const marker = await revision();
      if (signal?.aborted) return;
      seen.current = marker;
      return fetchView(next.view, withNotes, {
        marker,
        signal,
        referenceId,
        onPreview:
          mode === "load" && withNotes
            ? (preview) => {
                if (!signal?.aborted) setSnapshot(preview);
              }
            : undefined,
      });
    },
    [],
    {
      abortable,
      onData: (data) => setSnapshot(data),
      onError: (cause) => {
        setSnapshot(undefined);
        setError(cause.message);
      },
    },
  );
  const run = useCallback(
    async (next: Config, mode: Mode = "load") => {
      requested.current = { next, mode };
      await revalidate();
    },
    [revalidate],
  );

  // A widget can remain alive while its full list is open in another worker.
  useEffect(() => {
    if (loading) return;
    let active = true;
    const check = async () => {
      await saving.current;
      const [marker, saved] = await Promise.all([
        revision(),
        ephemeral ? current.current : getConfig(slot, current.current),
      ]);
      if (!active) return;
      if (saved.view !== current.current.view || marker !== seen.current) {
        await run(saved, saved.view === current.current.view ? "refresh" : "load");
      } else if (JSON.stringify(saved) !== JSON.stringify(current.current)) {
        current.current = saved;
        setConfig(saved);
      }
    };
    const timer = setInterval(() => void check().catch(() => {}), 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [slot, loading, snapshot, run, config]);

  const select = async (next: Config) => {
    const previous = current.current;
    if (JSON.stringify(next) === JSON.stringify(previous)) return;
    current.current = next;
    setConfig(next);
    const write = saving.current.then(() => (ephemeral ? undefined : saveConfig(slot, next)));
    saving.current = write.catch(() => {});
    if (next.view !== previous.view || (!snapshot && !loading)) void run(next);
    try {
      await write;
    } catch {
      if (current.current === next) setError("Unable to save settings");
    }
  };
  const update = async (task: Task, changes: TaskChanges, message: string) => {
    if (pendingTasks.current.has(task.id)) return;
    pendingTasks.current.add(task.id);
    try {
      const hint = await writeItem(changes, task.id);
      if (changes.completed !== undefined || changes.state === "trash" || task.list === "trash") {
        setSnapshot((old) => old && { ...old, tasks: old.tasks.filter((row) => row.id !== task.id) });
      }
      void run(current.current, "refresh");
      await showToast({ style: Toast.Style.Success, title: message, message: hint });
    } catch (cause) {
      await showFailureToast(new Error("Check the task in Nirvana before retrying."), {
        title: "Update Could Not Be Confirmed",
        message:
          cause instanceof Error && [SIGN_IN_REQUIRED, PRO_REQUIRED].includes(cause.message)
            ? cause.message
            : "Check the task in Nirvana before retrying.",
      });
    } finally {
      pendingTasks.current.delete(task.id);
    }
  };
  return {
    update,
    config,
    snapshot,
    error,
    loading,
    select,
    reload: () => run(current.current, "refresh"),
    connect: () => run(current.current, "connect"),
    disconnect: () => run(current.current, "disconnect"),
    needsSignIn: error === SIGN_IN_REQUIRED,
  };
}
