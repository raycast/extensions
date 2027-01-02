import { usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { getOpenTodoClient } from "../api/instance";
import type { Task, TimeBlock, TimeEntry } from "../api/types";
import { scopePrefix } from "../lib/cache";
import {
  activeBlock,
  checkFocusTask,
  finishStretch,
  FocusBlock,
} from "../lib/focus";
import { checkPlan } from "../lib/work-blocks";
import { readFocusBlock, writeFocusBlock } from "./focusCache";
import { triggerMenuBarRefresh } from "./useMenuBarConfig";

type TimerState = {
  entry: TimeEntry | null;
  block?: FocusBlock;
  offset: number;
};

async function readTimer(
  key: string,
  signal?: AbortSignal,
): Promise<TimerState & { scope: string }> {
  const { entry, serverTime } = await getOpenTodoClient(
    key,
  ).getRunningTimeEntry({ signal });
  return {
    scope: key,
    entry,
    block: activeBlock(readFocusBlock(key), entry),
    offset: serverTime ? serverTime - Date.now() : 0,
  };
}

export function useFocusTimer(enabled = true) {
  const key = scopePrefix();
  const actionDeadline = useRef<AbortSignal | undefined>(undefined);
  const { data, error, isLoading, revalidate, mutate } = usePromise(
    (scope: string) => readTimer(scope, actionDeadline.current),
    [key],
    { execute: enabled, onError: () => {} },
  );
  useEffect(() => {
    if (!enabled) return;
    const poll = setInterval(() => {
      if (!actionDeadline.current) void revalidate();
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
    run: (now: number, signal: AbortSignal) => Promise<FocusBlock | undefined>,
    validate?: (signal: AbortSignal) => Promise<void>,
  ) {
    if (!ready) throw new Error("Refresh Focus and try again.");
    if (actionDeadline.current)
      throw new Error("Another timer change is in progress.");
    // Widget actions have 30 seconds in total, including the final refresh.
    const signal = AbortSignal.timeout(24_000);
    actionDeadline.current = signal;
    async function commit() {
      // A stale click must never stop or replace a timer started on another device.
      const current = await readTimer(key, signal);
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
      const saved = await run(Date.now() + current.offset, signal);
      // An ordinary timer can be running while a different block is paused.
      // Only clear a block that this action actually controlled.
      if (saved || block) writeFocusBlock(key, saved);
      triggerMenuBarRefresh();
    }
    try {
      if (validate) await validate(signal);
      await mutate(commit(), {
        optimisticUpdate: () => ({ ...next, scope: key }),
        rollbackOnError: true,
        shouldRevalidateAfter: true,
      });
    } finally {
      actionDeadline.current = undefined;
    }
  }

  // The widget supplies a duration. The agenda supplies a scheduled slot
  // whose date and membership must still match when the user presses Start.
  async function start(task: Task, target: TimeBlock | number | null) {
    if (entry || block)
      throw new Error("Finish the current session before starting another.");
    const scheduled = target !== null && typeof target === "object";
    return startStretch(
      task,
      {
        taskId: task.id,
        durationMs: scheduled ? target.minutes * 60000 : target,
        elapsedMs: 0,
        entryId: null,
      },
      scheduled ? target : undefined,
    );
  }

  async function resume(task: Task) {
    if (entry || block?.entryId !== null || block.taskId !== task.id)
      throw new Error("Timer changed. Refresh Focus and try again.");
    return startStretch(task, block);
  }

  function startStretch(task: Task, session: FocusBlock, planned?: TimeBlock) {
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
      async (_, signal) => {
        const started = await getOpenTodoClient(key).startTimer(
          taskId,
          undefined,
          signal,
        );
        return { ...draft, entryId: started.id };
      },
      (signal) => {
        const client = getOpenTodoClient(key);
        return planned
          ? checkPlan(
              client,
              task,
              task.task_state?.workspace_id ?? "",
              planned,
              signal,
            )
          : checkFocusTask(client, task, signal);
      },
    );
  }

  function finish(pause = false) {
    const paused =
      pause && block && entry
        ? finishStretch(block, entry, Date.now() + offset).paused
        : undefined;
    return change(
      { entry: null, block: paused, offset },
      async (now, signal) => {
        if (!entry) return;
        const stretch = block && finishStretch(block, entry, now);
        // End this exact entry, even if a different device has since started another.
        await getOpenTodoClient(key).updateTimeEntry(
          entry.id,
          {
            endedAt: stretch?.endedAt ?? Math.max(now, entry.startedAt),
          },
          signal,
        );
        return pause ? stretch?.paused : undefined;
      },
    );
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
