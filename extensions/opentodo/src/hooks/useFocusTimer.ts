import { Cache } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { getOpenTodoClient } from "../api/instance";
import type { TimeEntry } from "../api/types";
import { scopePrefix } from "../lib/cache";
import { activeBlock, finishStretch, FocusBlock } from "../lib/focus";
import { triggerMenuBarRefresh } from "./useMenuBarConfig";

let cache: Cache | undefined;
function focusCache() {
  return (cache ??= new Cache({ namespace: "opentodo-focus-v2" }));
}
type TimerState = {
  entry: TimeEntry | null;
  block?: FocusBlock;
  offset: number;
};

function readBlock(key: string) {
  const value = focusCache().get(key);
  if (!value) return;
  try {
    const block: FocusBlock = JSON.parse(value);
    if (
      typeof block.taskId === "string" &&
      (block.entryId === null || typeof block.entryId === "string") &&
      Number.isFinite(block.elapsedMs) &&
      (block.durationMs === null || Number.isFinite(block.durationMs))
    )
      return block;
  } catch {
    // The running entry is still usable even if local countdown data was lost.
  }
}

async function readTimer(key: string): Promise<TimerState & { scope: string }> {
  const { entry, serverTime } =
    await getOpenTodoClient(key).getRunningTimeEntry();
  return {
    scope: key,
    entry,
    block: activeBlock(readBlock(key), entry),
    offset: serverTime ? serverTime - Date.now() : 0,
  };
}

export function useFocusTimer(enabled = true) {
  const key = scopePrefix();
  const { data, error, isLoading, revalidate, mutate } = usePromise(
    readTimer,
    [key],
    { execute: enabled, onError: () => {} },
  );
  const busy = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    const poll = setInterval(() => {
      if (!busy.current) void revalidate();
    }, 30_000);
    return () => clearInterval(poll);
  }, [enabled, revalidate]);
  const ready = enabled && data?.scope === key;
  const { entry, block, offset } = (ready && data) || {
    entry: null,
    offset: 0,
  };

  async function change(
    next: TimerState,
    run: (now: number) => Promise<FocusBlock | undefined>,
  ) {
    if (!ready) throw new Error("Refresh Focus and try again.");
    if (busy.current) throw new Error("Another timer change is in progress.");
    busy.current = true;
    async function commit() {
      // A stale click must never stop or replace a timer started on another device.
      const current = await readTimer(key);
      if (
        current.entry?.id !== entry?.id ||
        current.entry?.startedAt !== entry?.startedAt ||
        current.entry?.taskId !== entry?.taskId ||
        current.block?.taskId !== block?.taskId ||
        current.block?.entryId !== block?.entryId ||
        current.block?.durationMs !== block?.durationMs ||
        current.block?.elapsedMs !== block?.elapsedMs
      )
        throw new Error("Timer changed. Refresh Focus and try again.");
      const saved = await run(Date.now() + current.offset);
      if (saved) focusCache().set(key, JSON.stringify(saved));
      // An ordinary timer can be running while a different block is paused.
      // Only clear a block that this action actually controlled.
      else if (block) focusCache().remove(key);
      triggerMenuBarRefresh();
    }
    try {
      await mutate(commit(), {
        optimisticUpdate: () => ({ ...next, scope: key }),
        rollbackOnError: true,
        shouldRevalidateAfter: true,
      });
    } finally {
      busy.current = false;
    }
  }

  function start(taskId: string, durationMs: number | null) {
    if (entry || block)
      throw new Error("Finish the current session before starting another.");
    return startStretch({ taskId, durationMs, elapsedMs: 0, entryId: null });
  }

  function resume() {
    if (!entry && block?.entryId === null) return startStretch(block);
  }

  function startStretch(session: FocusBlock) {
    const draft = { ...session, entryId: "starting" };
    const { taskId } = draft;
    return change(
      {
        entry: {
          id: "starting",
          taskId,
          startedAt: Date.now() + offset,
          endedAt: null,
        },
        block: draft,
        offset,
      },
      async () => {
        const started = await getOpenTodoClient(key).startTimer(taskId);
        return { ...draft, entryId: started.id };
      },
    );
  }

  function finish(pause = false) {
    const paused =
      pause && block && entry
        ? finishStretch(block, entry, Date.now() + offset).paused
        : undefined;
    return change({ entry: null, block: paused, offset }, async (now) => {
      if (!entry) return;
      const stretch = block && finishStretch(block, entry, now);
      // End this exact entry, even if a different device has since started another.
      await getOpenTodoClient(key).updateTimeEntry(entry.id, {
        endedAt: stretch?.endedAt ?? Math.max(now, entry.startedAt),
      });
      return pause ? stretch?.paused : undefined;
    });
  }

  function extend() {
    if (!block?.durationMs) return;
    const extended = { ...block, durationMs: block.durationMs + 5 * 60_000 };
    return change({ entry, offset, block: extended }, async () => extended);
  }

  return {
    ready,
    entry,
    block,
    offset,
    start,
    resume,
    finish,
    extend,
    revalidate,
    error,
    isLoading,
  };
}
