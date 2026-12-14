import { showToast, Toast } from "@raycast/api";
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
) {
  const ephemeral = slot === "project-detail";
  const [config, setConfig] = useState(initial || fallback);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const current = useRef(config);
  const seq = useRef(0);
  const pendingTasks = useRef(new Set<string>());
  const saving = useRef(Promise.resolve());
  const seen = useRef<string | undefined>(undefined);
  const run = useCallback(
    async (next: Config, mode: "load" | "connect" | "disconnect" | "refresh" = "load") => {
      const ticket = ++seq.current;
      current.current = next;
      setConfig(next);
      setLoading(true);
      setError(undefined);
      if (mode !== "refresh") setSnapshot(undefined);
      try {
        if (mode === "disconnect") {
          await signOut();
          await notifyChange();
        }
        if (mode === "connect") {
          await signIn();
          await notifyChange();
        }
        const marker = await revision();
        if (ticket === seq.current) seen.current = marker;
        const data = await fetchView(next.view, withNotes);
        if (ticket === seq.current) {
          setSnapshot(data);
        }
      } catch (e) {
        if (ticket === seq.current) {
          setSnapshot(undefined);
          setError(e instanceof Error ? e.message : "Unable to load Nirvana");
        }
      } finally {
        if (ticket === seq.current) setLoading(false);
      }
    },
    [withNotes],
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const saved = ephemeral ? fallback : await getConfig(slot, initial || fallback);
        if (active) await run(saved, connectOnOpen ? "connect" : "load");
      } catch {
        if (active) {
          setError("Unable to load settings");
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      active = false;
      seq.current++;
    };
  }, [slot, run]);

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
    if (!snapshot || next.view !== previous.view || loading) void run(next);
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
      if (changes.completed !== undefined) {
        setSnapshot((old) => old && { ...old, tasks: old.tasks.filter((row) => row.id !== task.id) });
      }
      void run(current.current, "refresh");
      await showToast({ style: Toast.Style.Success, title: message, message: hint });
    } catch (cause) {
      await showToast({
        style: Toast.Style.Failure,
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
