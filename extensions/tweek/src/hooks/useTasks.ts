import { Alert, confirmAlert, Icon, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BulkUpdateItem,
  CreateTaskInput,
  TweekCalendar,
  TweekTask,
  UpdateTaskInput,
  UpdateType,
} from "../types";
import { getDashboardFetchWindowISO, getTodayISO } from "../utils/date-utils";
import {
  bulk_complete_tasks,
  bulk_create_tasks,
  bulk_delete_tasks,
  bulk_update_tasks,
  complete_task,
  create_task,
  delete_task,
  list_tasks,
  update_task,
} from "../utils/tweek-client";
import {
  dedupeInFlight,
  getCachedDatedTasks,
  getCachedListTasks,
  invalidateTaskCache,
  patchTaskInCache,
  removeTaskFromCache,
  setCachedDatedTasks,
  setCachedListTasks,
  upsertTaskInCache,
} from "./useTaskCache";

export interface UseTasksOptions {
  calendarId: string;
  calendar?: TweekCalendar;
  dateFrom?: string;
  dateTo?: string;
  includeSomedayLists?: boolean;
}

function mergeTaskLists(lists: TweekTask[][]): TweekTask[] {
  const mergedMap = new Map<string, TweekTask>();
  for (const list of lists) {
    for (const t of list) {
      mergedMap.set(t.id, t);
    }
  }
  return Array.from(mergedMap.values());
}

function buildLocalTaskFromInput(
  id: string,
  input: CreateTaskInput,
): TweekTask {
  return {
    id,
    calendarId: input.calendarId,
    text: input.text.trim(),
    done: input.done ?? false,
    date: input.listId ? null : (input.date ?? getTodayISO()),
    listId: input.listId ?? null,
    color: input.color || "blank",
    note: input.note,
    notifyAt: input.notifyAt,
    checklist: input.checklist
      ? input.checklist.map((item, idx) => ({
          id: item.id || `sub_${Date.now()}_${idx}`,
          text: item.text,
          done: item.done ?? false,
        }))
      : undefined,
    gcal: input.gcal,
  };
}

export function useTasks({
  calendarId,
  calendar,
  dateFrom,
  dateTo,
  includeSomedayLists = true,
}: UseTasksOptions) {
  const defaultWindow = getDashboardFetchWindowISO();
  const effectiveDateFrom = dateFrom || defaultWindow.dateFrom;
  const effectiveDateTo = dateTo || defaultWindow.dateTo;

  // Derive a primitive key for visible someday lists so object-identity changes
  // on `calendar` (e.g. after calendar metadata refresh) never trigger redundant fetches.
  const visibleListIdsKey =
    includeSomedayLists && calendar?.lists
      ? calendar.lists
          .filter((l) => !l.hidden && !l.webHidden)
          .map((l) => l.id)
          .join(",")
      : "";

  const visibleListIds = useMemo(
    () => (visibleListIdsKey ? visibleListIdsKey.split(",") : []),
    [visibleListIdsKey],
  );

  const readSnapshotFromCache = useCallback(
    (allowStale: boolean) => {
      if (!calendarId) {
        return { tasks: [] as TweekTask[], allFresh: false, hasAny: false };
      }

      const dated = getCachedDatedTasks(
        calendarId,
        effectiveDateFrom,
        effectiveDateTo,
        allowStale,
      );
      const listEntries = visibleListIds.map((listId) =>
        getCachedListTasks(calendarId, listId, allowStale),
      );

      const allFresh =
        Boolean(dated && !dated.isStale) &&
        listEntries.every((entry) => Boolean(entry && !entry.isStale));
      const hasAny =
        Boolean(dated) || listEntries.some((entry) => Boolean(entry));

      const taskLists: TweekTask[][] = [];
      if (dated) taskLists.push(dated.tasks);
      for (const entry of listEntries) {
        if (entry) taskLists.push(entry.tasks);
      }

      return {
        tasks: mergeTaskLists(taskLists),
        allFresh,
        hasAny,
      };
    },
    [calendarId, effectiveDateFrom, effectiveDateTo, visibleListIds],
  );

  const [tasks, setTasks] = useState<TweekTask[]>(() => {
    return readSnapshotFromCache(true).tasks;
  });
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(
    new Set(),
  );
  const latestFetchIdRef = useRef<number>(0);

  const fetchTasks = useCallback(
    async (forceRefresh = false) => {
      if (!calendarId) return;
      const fetchId = ++latestFetchIdRef.current;

      if (!forceRefresh) {
        const freshSnapshot = readSnapshotFromCache(false);
        if (freshSnapshot.allFresh) {
          setTasks(freshSnapshot.tasks);
          setIsOffline(false);
          setError(null);
          setIsLoading(false);
          return;
        }

        const staleSnapshot = readSnapshotFromCache(true);
        if (staleSnapshot.hasAny) {
          setTasks(staleSnapshot.tasks);
          setIsOffline(false);
        }
      }

      setIsLoading(true);
      setError(null);

      try {
        // 1. Reuse fresh dated cache unless forceRefresh; otherwise fetch dated tasks
        const freshDated = forceRefresh
          ? null
          : getCachedDatedTasks(
              calendarId,
              effectiveDateFrom,
              effectiveDateTo,
              false,
            );

        const datedPromise: Promise<TweekTask[]> = freshDated
          ? Promise.resolve(freshDated.tasks)
          : dedupeInFlight(
              `dated_${calendarId}_${effectiveDateFrom}_${effectiveDateTo}`,
              async () => {
                const res = await list_tasks({
                  calendarId,
                  dateFrom: effectiveDateFrom,
                  dateTo: effectiveDateTo,
                  expand: true,
                });
                setCachedDatedTasks(
                  calendarId,
                  effectiveDateFrom,
                  effectiveDateTo,
                  res.data,
                );
                return res.data;
              },
            );

        // 2. Fetch only missing/stale someday lists
        const somedayPromises: Promise<TweekTask[]>[] = visibleListIds.map(
          (listId) => {
            const freshList = forceRefresh
              ? null
              : getCachedListTasks(calendarId, listId, false);
            if (freshList) {
              return Promise.resolve(freshList.tasks);
            }
            return dedupeInFlight(`list_${calendarId}_${listId}`, async () => {
              const res = await list_tasks({
                calendarId,
                listId,
                expand: false,
              });
              setCachedListTasks(calendarId, listId, res.data);
              return res.data;
            }).catch(() => [] as TweekTask[]);
          },
        );

        const [datedTasks, ...somedayTaskLists] = await Promise.all([
          datedPromise,
          ...somedayPromises,
        ]);

        // Ignore response if another calendar fetch was started after this one
        if (fetchId !== latestFetchIdRef.current) {
          return;
        }

        const mergedTasks = mergeTaskLists([datedTasks, ...somedayTaskLists]);
        setTasks(mergedTasks);
        setIsOffline(false);
      } catch (err) {
        if (fetchId !== latestFetchIdRef.current) {
          return;
        }
        const stale = readSnapshotFromCache(true);
        const msg =
          err instanceof Error ? err.message : "Failed to load tasks.";
        if (stale.hasAny) {
          setTasks(stale.tasks);
          setIsOffline(true);
          await showToast({
            style: Toast.Style.Failure,
            title: "Offline Mode",
            message: "Showing cached tasks from last sync.",
          });
        } else {
          setError(msg);
          await showToast({
            style: Toast.Style.Failure,
            title: "Failed to Load Tasks",
            message: msg,
          });
        }
      } finally {
        if (fetchId === latestFetchIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [
      calendarId,
      effectiveDateFrom,
      effectiveDateTo,
      visibleListIds,
      readSnapshotFromCache,
    ],
  );

  useEffect(() => {
    if (calendarId) {
      void fetchTasks(false);
    }
  }, [calendarId, fetchTasks]);

  const taskBelongsInCurrentView = useCallback(
    (task: TweekTask) => {
      if (task.calendarId !== calendarId) return false;
      if (task.date) {
        return task.date >= effectiveDateFrom && task.date <= effectiveDateTo;
      }
      return Boolean(
        includeSomedayLists &&
        task.listId &&
        visibleListIds.includes(task.listId),
      );
    },
    [
      calendarId,
      effectiveDateFrom,
      effectiveDateTo,
      includeSomedayLists,
      visibleListIds,
    ],
  );

  const handleCreateTask = useCallback(
    async (input: CreateTaskInput) => {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Creating task...",
      });

      try {
        const created = await create_task(input);
        const newTask =
          created.savedTask ?? buildLocalTaskFromInput(created.id, input);
        const isRecurring =
          typeof newTask.freq === "number" && newTask.freq > 0;

        if (isRecurring) {
          invalidateTaskCache(input.calendarId);
          if (input.calendarId === calendarId) {
            await fetchTasks(true);
          }
        } else {
          upsertTaskInCache(input.calendarId, newTask);
          if (taskBelongsInCurrentView(newTask)) {
            setTasks((prev) => [...prev, newTask]);
          }
        }

        toast.style = Toast.Style.Success;
        toast.title = "Task Created";
        toast.message = input.text;
        return created;
      } catch (err) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could Not Create Task";
        toast.message = err instanceof Error ? err.message : "Unknown error";
        throw err;
      }
    },
    [calendarId, fetchTasks, taskBelongsInCurrentView],
  );

  const handleUpdateTask = useCallback(
    async (
      taskId: string,
      updates: UpdateTaskInput & { originalCalendarId?: string },
      updateType?: UpdateType,
    ) => {
      const applyLocalPatch = (t: TweekTask): TweekTask => ({
        ...t,
        ...updates,
        checklist: updates.checklist
          ? updates.checklist.map((item, idx) => ({
              id: item.id || `opt_${idx}`,
              text: item.text,
              done: item.done ?? false,
            }))
          : t.checklist,
      });

      // Optimistic UI update
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? applyLocalPatch(t) : t)),
      );

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Updating task...",
      });

      try {
        const updateRes = await update_task(taskId, updates, updateType);

        const isCrossCalendar = Boolean(
          updates.calendarId && updates.calendarId !== calendarId,
        );
        const isSeriesUpdate = Boolean(
          updateType && updateType !== "only_this",
        );
        const isRecurrenceChange = updates.freq !== undefined;

        if (isCrossCalendar || isSeriesUpdate || isRecurrenceChange) {
          invalidateTaskCache(calendarId);
          if (updates.calendarId && updates.calendarId !== calendarId) {
            invalidateTaskCache(updates.calendarId);
          }
          await fetchTasks(true);
        } else {
          const effectivePatch = updateRes.savedPatch ?? updates;
          const applySavedPatch = (t: TweekTask): TweekTask => ({
            ...t,
            ...effectivePatch,
            checklist: effectivePatch.checklist
              ? effectivePatch.checklist.map((item, idx) => ({
                  id: item.id || `opt_${idx}`,
                  text: item.text,
                  done: item.done ?? false,
                }))
              : t.checklist,
          });
          if (updateRes.downgraded) {
            // Reload exact server-persisted task to drop optimistically added premium fields
            invalidateTaskCache(calendarId);
            await fetchTasks(true);
          } else {
            patchTaskInCache(taskId, applySavedPatch, calendarId);
            setTasks((prev) =>
              prev.filter((t) =>
                t.id === taskId ? taskBelongsInCurrentView(t) : true,
              ),
            );
          }
        }

        toast.style = Toast.Style.Success;
        toast.title = "Task Updated";
      } catch (err) {
        await fetchTasks(true);
        toast.style = Toast.Style.Failure;
        toast.title = "Update Failed";
        toast.message = err instanceof Error ? err.message : "Unknown error";
        throw err;
      }
    },
    [calendarId, fetchTasks, taskBelongsInCurrentView],
  );

  const handleToggleComplete = useCallback(
    async (task: TweekTask, updateType?: UpdateType) => {
      const nextDone = !task.done;
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, done: nextDone } : t)),
      );

      try {
        await complete_task(task.id, nextDone, updateType);
        if (updateType && updateType !== "only_this") {
          invalidateTaskCache(calendarId);
          await fetchTasks(true);
        } else {
          patchTaskInCache(
            task.id,
            (t) => ({ ...t, done: nextDone }),
            calendarId,
          );
        }
        await showToast({
          style: Toast.Style.Success,
          title: nextDone ? "Marked Completed" : "Marked Pending",
          message: task.text,
        });
      } catch (err) {
        await fetchTasks(true);
        await showToast({
          style: Toast.Style.Failure,
          title: "Failed to Update Status",
          message: err instanceof Error ? err.message : "Unknown error",
        });
      }
    },
    [calendarId, fetchTasks],
  );

  const handleDeleteTask = useCallback(
    async (task: TweekTask, updateType?: UpdateType, skipConfirm = false) => {
      if (!skipConfirm) {
        const confirmed = await confirmAlert({
          title: "Delete Task",
          message: `Are you sure you want to delete "${task.text}"?${
            updateType ? ` (Scope: ${updateType.replace(/_/g, " ")})` : ""
          }`,
          icon: Icon.Trash,
          primaryAction: {
            title: "Delete",
            style: Alert.ActionStyle.Destructive,
          },
        });
        if (!confirmed) return;
      }

      setTasks((prev) => prev.filter((t) => t.id !== task.id));

      try {
        await delete_task(task.id, updateType);
        if (updateType && updateType !== "only_this") {
          invalidateTaskCache(calendarId);
          await fetchTasks(true);
        } else {
          removeTaskFromCache(task.id, calendarId);
        }
        await showToast({
          style: Toast.Style.Success,
          title: "Task Deleted",
          message: task.text,
        });
      } catch (err) {
        await fetchTasks(true);
        await showToast({
          style: Toast.Style.Failure,
          title: "Failed to Delete Task",
          message: err instanceof Error ? err.message : "Unknown error",
        });
      }
    },
    [calendarId, fetchTasks],
  );

  // Selection helpers for Bulk Operations
  const toggleTaskSelection = useCallback((taskId: string) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedTaskIds(new Set());
  }, []);

  const selectAllVisible = useCallback((visibleTasks: TweekTask[]) => {
    setSelectedTaskIds(new Set(visibleTasks.map((t) => t.id)));
  }, []);

  const handleBulkComplete = useCallback(
    async (done = true) => {
      const ids = Array.from(selectedTaskIds);
      if (ids.length === 0) return;

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Updating ${ids.length} tasks...`,
      });

      const res = await bulk_complete_tasks(ids, done);
      clearSelection();

      const succeededIds = new Set(res.succeeded.map((s) => s.id));
      for (const id of succeededIds) {
        patchTaskInCache(id, (t) => ({ ...t, done }), calendarId);
      }
      setTasks((prev) =>
        prev.map((t) => (succeededIds.has(t.id) ? { ...t, done } : t)),
      );

      if (res.failed.length > 0) {
        invalidateTaskCache(calendarId);
        await fetchTasks(true);
      }

      toast.style =
        res.failed.length > 0 ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = `Completed ${res.succeeded.length}/${ids.length} tasks`;
      if (res.failed.length > 0) {
        toast.message = `${res.failed.length} failed`;
      }
    },
    [calendarId, clearSelection, fetchTasks, selectedTaskIds],
  );

  const handleBulkUpdate = useCallback(
    async (fields: Omit<BulkUpdateItem, "taskId">) => {
      const ids = Array.from(selectedTaskIds);
      if (ids.length === 0) return;

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Bulk updating ${ids.length} tasks...`,
      });

      const updates: BulkUpdateItem[] = ids.map((taskId) => ({
        taskId,
        ...fields,
      }));
      const res = await bulk_update_tasks(updates);
      clearSelection();

      const needsRefetch =
        res.failed.length > 0 ||
        res.succeeded.some((s) => s.downgraded) ||
        Boolean(fields.calendarId && fields.calendarId !== calendarId) ||
        Boolean(fields.updateType && fields.updateType !== "only_this") ||
        fields.freq !== undefined;

      if (needsRefetch) {
        invalidateTaskCache(calendarId);
        await fetchTasks(true);
      } else {
        const { updateType: _ut, ...patchFields } = fields;
        void _ut;
        const patchById = new Map(
          res.succeeded.map((s) => [s.id, s.savedPatch ?? patchFields]),
        );
        const applyPatch = (
          t: TweekTask,
          effective: UpdateTaskInput,
        ): TweekTask => ({
          ...t,
          ...effective,
          checklist: effective.checklist
            ? effective.checklist.map((item, idx) => ({
                id: item.id || `opt_${idx}`,
                text: item.text,
                done: item.done ?? false,
              }))
            : t.checklist,
        });
        for (const [id, effective] of patchById) {
          patchTaskInCache(id, (t) => applyPatch(t, effective), calendarId);
        }
        setTasks((prev) =>
          prev
            .map((t) => {
              const effective = patchById.get(t.id);
              return effective ? applyPatch(t, effective) : t;
            })
            .filter((t) =>
              patchById.has(t.id) ? taskBelongsInCurrentView(t) : true,
            ),
        );
      }

      toast.style =
        res.failed.length > 0 ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = `Updated ${res.succeeded.length}/${ids.length} tasks`;
    },
    [
      calendarId,
      clearSelection,
      fetchTasks,
      selectedTaskIds,
      taskBelongsInCurrentView,
    ],
  );

  const handleBulkDelete = useCallback(async () => {
    const ids = Array.from(selectedTaskIds);
    if (ids.length === 0) return;

    const confirmed = await confirmAlert({
      title: `Delete ${ids.length} Selected Tasks?`,
      message:
        "This action will permanently remove the selected tasks from Tweek.",
      icon: Icon.Trash,
      primaryAction: {
        title: `Delete ${ids.length} Tasks`,
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Deleting ${ids.length} tasks...`,
    });

    const res = await bulk_delete_tasks(ids);
    clearSelection();

    const succeededIds = new Set(res.succeeded.map((s) => s.id));
    for (const id of succeededIds) {
      removeTaskFromCache(id, calendarId);
    }
    setTasks((prev) => prev.filter((t) => !succeededIds.has(t.id)));

    if (res.failed.length > 0) {
      invalidateTaskCache(calendarId);
      await fetchTasks(true);
    }

    toast.style =
      res.failed.length > 0 ? Toast.Style.Failure : Toast.Style.Success;
    toast.title = `Deleted ${res.succeeded.length}/${ids.length} tasks`;
  }, [calendarId, clearSelection, fetchTasks, selectedTaskIds]);

  const handleBulkCreate = useCallback(
    async (items: CreateTaskInput[]) => {
      if (items.length === 0) return;
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Creating ${items.length} tasks...`,
      });
      const res = await bulk_create_tasks(items);

      const hasRecurring = res.succeeded.some((item) => {
        const savedFreq = item.savedTask?.freq ?? items[item.index]?.freq;
        return typeof savedFreq === "number" && savedFreq > 0;
      });
      if (hasRecurring || res.failed.length > 0) {
        invalidateTaskCache(calendarId);
        await fetchTasks(true);
      } else {
        const createdForView: TweekTask[] = [];
        for (const item of res.succeeded) {
          const input = items[item.index];
          if (!input) continue;
          const newTask =
            item.savedTask ?? buildLocalTaskFromInput(item.id, input);
          upsertTaskInCache(input.calendarId, newTask);
          if (taskBelongsInCurrentView(newTask)) {
            createdForView.push(newTask);
          }
        }
        if (createdForView.length > 0) {
          setTasks((prev) => [...prev, ...createdForView]);
        }
      }

      toast.style =
        res.failed.length > 0 ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = `Created ${res.succeeded.length}/${items.length} tasks`;
      return res;
    },
    [calendarId, fetchTasks, taskBelongsInCurrentView],
  );

  return {
    tasks,
    isLoading,
    isOffline,
    error,
    refreshTasks: () => fetchTasks(true),
    syncTasks: () => fetchTasks(false),
    createTask: handleCreateTask,
    updateTask: handleUpdateTask,
    toggleComplete: handleToggleComplete,
    deleteTask: handleDeleteTask,
    // Bulk state & operations
    selectedTaskIds,
    toggleTaskSelection,
    clearSelection,
    selectAllVisible,
    bulkComplete: handleBulkComplete,
    bulkUpdate: handleBulkUpdate,
    bulkDelete: handleBulkDelete,
    bulkCreate: handleBulkCreate,
  };
}
