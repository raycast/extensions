import { showToast, Toast } from "@raycast/api";
import React from "react";
import { TaskForm } from "../components/TaskForm";
import { useCalendars } from "../hooks/useCalendars";
import { invalidateTaskCache, upsertTaskInCache } from "../hooks/useTaskCache";
import { CreateTaskInput, TweekTask } from "../types";
import { getTodayISO } from "../utils/date-utils";
import { bulk_create_tasks, create_task } from "../utils/tweek-client";

export default function CreateTaskCommand() {
  const { calendars, customColors, activeCalendarId } = useCalendars();

  const handleCreate = async (input: CreateTaskInput) => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Creating task in Tweek...",
    });

    try {
      const created = await create_task(input);
      const savedTask: TweekTask = created.savedTask ?? {
        id: created.id,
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
        freq: input.freq,
        gcal: input.gcal,
      };
      if (typeof savedTask.freq === "number" && savedTask.freq > 0) {
        invalidateTaskCache(input.calendarId);
      } else {
        upsertTaskInCache(input.calendarId, savedTask);
      }
      toast.style = Toast.Style.Success;
      toast.title = "Task Created";
      toast.message = input.text;
      return true;
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to Create Task";
      toast.message = err instanceof Error ? err.message : "Unknown error";
      return false;
    }
  };

  const handleBulkCreate = async (inputs: CreateTaskInput[]) => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Creating ${inputs.length} tasks...`,
    });

    try {
      const result = await bulk_create_tasks(inputs);
      const hasRecurring = result.succeeded.some((item) => {
        const savedFreq = item.savedTask?.freq ?? inputs[item.index]?.freq;
        return typeof savedFreq === "number" && savedFreq > 0;
      });
      if (hasRecurring || result.failed.length > 0) {
        if (inputs[0]?.calendarId) {
          invalidateTaskCache(inputs[0].calendarId);
        }
      } else {
        for (const item of result.succeeded) {
          const input = inputs[item.index];
          if (!input) continue;
          const savedTask = item.savedTask ?? {
            id: item.id,
            calendarId: input.calendarId,
            text: input.text.trim(),
            done: input.done ?? false,
            date: input.listId ? null : (input.date ?? getTodayISO()),
            listId: input.listId ?? null,
            color: input.color || "blank",
            note: input.note,
            notifyAt: input.notifyAt,
            checklist: input.checklist
              ? input.checklist.map((sub, idx) => ({
                  id: sub.id || `sub_${Date.now()}_${idx}`,
                  text: sub.text,
                  done: sub.done ?? false,
                }))
              : undefined,
            gcal: input.gcal,
          };
          upsertTaskInCache(input.calendarId, savedTask);
        }
      }

      toast.style =
        result.failed.length > 0 ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = `Created ${result.succeeded.length}/${inputs.length} tasks`;
      return result.failed.length === 0;
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to Create Tasks";
      toast.message = err instanceof Error ? err.message : "Unknown error";
      return false;
    }
  };

  return (
    <TaskForm
      mode="create"
      isPushed={false}
      calendars={calendars}
      defaultCalendarId={activeCalendarId}
      customColors={customColors}
      onSubmitCreate={handleCreate}
      onSubmitBulkCreate={handleBulkCreate}
    />
  );
}
