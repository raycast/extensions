import { ActionPanel, Action, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, MutatePromise, useForm } from "@raycast/utils";
import { format } from "date-fns";
import { useRef, useState } from "react";
import {
  setTitleAndNotes,
  moveToList,
  setPriorityStatus,
  setDueDate as setReminderDueDate,
  updateReminder,
} from "swift:../../swift/AppleReminders";

import { applyTagsToNotes, extractTagsFromNotes, formatTags, parseReminderDueDate } from "../helpers";
import { List, Priority, Reminder, useData } from "../hooks/useData";
import type { ParsedDueDate } from "../parse-due-date";
import { type ParsedRecurrence, resolveDueDateFromNlp } from "../parse-recurrence";

import PriorityDropdown from "./PriorityDropdown";

type EditReminderProps = {
  reminder: Reminder;
  mutate: MutatePromise<{ reminders: Reminder[]; lists: List[] } | undefined>;
};

export default function EditReminder({ reminder, mutate }: EditReminderProps) {
  const { pop } = useNavigation();
  const { data } = useData();
  const lists = data?.lists || [];

  const initialNotesData = extractTagsFromNotes(reminder.notes);
  const initialDueDate = parseReminderDueDate(reminder.dueDate);
  const [dateText, setDateText] = useState("");
  const [dateTextError, setDateTextError] = useState<string | undefined>();
  const nlpParseRef = useRef<ParsedDueDate | null>(null);
  const recurrenceRef = useRef<ParsedRecurrence | null>(null);

  const { itemProps, handleSubmit, setValue } = useForm<{
    title: string;
    dueDate: Date | null;
    notes: string;
    priority: string;
    tags: string;
    listId: string;
  }>({
    async onSubmit(values) {
      if (dateTextError) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Invalid date",
          message: dateTextError,
        });
        return;
      }

      try {
        const newNotes = applyTagsToNotes(values.notes, values.tags) ?? "";
        const titleOrNotesChanged = values.title !== reminder.title || newNotes !== (reminder.notes ?? "");
        const priorityChanged = values.priority !== (reminder.priority || "");
        const listChanged = values.listId !== (reminder.list?.id || "");

        let newDueDate: string | null = null;
        if (values.dueDate) {
          const parsedNlp = nlpParseRef.current;
          const isDateTime = parsedNlp ? parsedNlp.isDateTime : !Form.DatePicker.isFullDay(values.dueDate);
          newDueDate = isDateTime ? values.dueDate.toISOString() : format(values.dueDate, "yyyy-MM-dd");
        }
        const dueDateChanged = newDueDate !== (reminder.dueDate ?? null);

        if (titleOrNotesChanged) {
          await mutate(setTitleAndNotes({ reminderId: reminder.id, title: values.title, notes: newNotes }), {
            optimisticUpdate(data) {
              if (!data) return;

              return {
                ...data,
                reminders: data.reminders.map((r) => {
                  if (reminder.id === r.id) {
                    return { ...r, title: values.title, notes: newNotes };
                  }
                  return r;
                }),
              };
            },
          });
        }
        if (dueDateChanged) {
          await mutate(setReminderDueDate({ reminderId: reminder.id, dueDate: newDueDate }), {
            optimisticUpdate(data) {
              if (!data) return;

              return {
                ...data,
                reminders: data.reminders.map((r) => {
                  if (reminder.id === r.id) {
                    return { ...r, dueDate: newDueDate };
                  }
                  return r;
                }),
              };
            },
          });
        }
        if (recurrenceRef.current) {
          const rec = recurrenceRef.current;
          await mutate(
            updateReminder({
              reminderId: reminder.id,
              recurrence: { frequency: rec.frequency, interval: rec.interval },
            }),
            {
              optimisticUpdate(data) {
                if (!data) return;

                return {
                  ...data,
                  reminders: data.reminders.map((r) => {
                    if (reminder.id === r.id) {
                      return { ...r, isRecurring: "true" };
                    }
                    return r;
                  }),
                };
              },
            },
          );
        }
        if (priorityChanged) {
          await mutate(
            setPriorityStatus({ reminderId: reminder.id, priority: (values.priority || null) as Priority }),
            {
              optimisticUpdate(data) {
                if (!data) return;

                return {
                  ...data,
                  reminders: data.reminders.map((r) => {
                    if (reminder.id === r.id) {
                      return { ...r, priority: (values.priority || null) as Priority };
                    }
                    return r;
                  }),
                };
              },
            },
          );
        }
        if (listChanged) {
          await mutate(moveToList({ reminderId: reminder.id, listId: values.listId }), {
            optimisticUpdate(data) {
              if (!data) return;

              return {
                ...data,
                reminders: data.reminders.map((r) => {
                  if (reminder.id === r.id) {
                    return {
                      ...r,
                      list: data.lists.find((l) => l.id === values.listId) || null,
                    };
                  }
                  return r;
                }),
              };
            },
          });
        }

        pop();
      } catch (error) {
        console.log(error);
        await showToast({
          style: Toast.Style.Failure,
          title: `Unable to update reminder`,
        });
      }
    },
    initialValues: {
      title: reminder.title,
      dueDate: initialDueDate,
      notes: initialNotesData.notes,
      priority: reminder.priority || "",
      tags: formatTags(initialNotesData.tags),
      listId: reminder.list?.id || "",
    },
    validation: {
      title: FormValidation.Required,
    },
  });

  function handleDueDateTextChange(value: string) {
    setDateText(value);

    if (!value.trim()) {
      setDateTextError(undefined);
      nlpParseRef.current = null;
      recurrenceRef.current = null;
      setValue("dueDate", null);
      return;
    }

    const { dueDate, parsedDueDate, recurrence } = resolveDueDateFromNlp(value);
    if (!dueDate) {
      setDateTextError("Could not recognize date or time");
      return;
    }

    setDateTextError(undefined);
    nlpParseRef.current = parsedDueDate;
    recurrenceRef.current = recurrence;
    setValue("dueDate", dueDate);
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Edit Reminder" onSubmit={handleSubmit} icon={Icon.Pencil} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.title} title="Title" placeholder="New Reminder" />
      <Form.TextField
        id="dueDateText"
        title="Date"
        placeholder="tomorrow 12:00 AM, every day 9am, every Friday, every month"
        value={dateText}
        error={dateTextError}
        onChange={handleDueDateTextChange}
        info="Type a natural language date, time, or repeating schedule (e.g. 'every day 9am', 'every Monday', 'every month', 'every year')."
      />
      <Form.DatePicker
        {...itemProps.dueDate}
        title="Calendar"
        type={Form.DatePicker.Type.DateTime}
        onChange={(value) => {
          setDateText("");
          setDateTextError(undefined);
          nlpParseRef.current = null;
          if (value === null) {
            recurrenceRef.current = null;
          }
          itemProps.dueDate.onChange?.(value);
        }}
      />
      <Form.TextArea {...itemProps.notes} title="Notes" placeholder="Add some notes" />
      <PriorityDropdown {...itemProps.priority} />
      <Form.TextField
        {...itemProps.tags}
        title="Tags"
        placeholder="work, urgent or #work #urgent"
        info="Tags are formatted as native Apple Reminders hashtags and appended to notes."
      />
      <Form.Dropdown {...itemProps.listId} title="List">
        {lists.map((list) => (
          <Form.Dropdown.Item
            key={list.id}
            title={list.title}
            value={list.id}
            icon={{ source: Icon.Circle, tintColor: list.color }}
          />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
