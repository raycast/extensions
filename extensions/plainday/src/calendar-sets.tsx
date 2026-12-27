import { Action, ActionPanel, Color, Form, Icon, LocalStorage, showToast, Toast, useNavigation } from "@raycast/api";
import { randomUUID } from "crypto";
import { useState } from "react";
import { CalendarItem } from "./types";

const SETS_STORAGE_KEY = "calendar_sets_v1";

export interface CalendarSet {
  id: string;
  name: string;
  calendarIds: string[];
}

export async function loadCalendarSets(): Promise<CalendarSet[]> {
  const stored = await LocalStorage.getItem<string>(SETS_STORAGE_KEY);
  if (!stored) return [];
  try {
    return JSON.parse(stored) as CalendarSet[];
  } catch {
    return [];
  }
}

async function saveCalendarSets(sets: CalendarSet[]): Promise<void> {
  await LocalStorage.setItem(SETS_STORAGE_KEY, JSON.stringify(sets));
}

export async function upsertCalendarSet(set: CalendarSet): Promise<void> {
  const sets = await loadCalendarSets();
  const i = sets.findIndex((s) => s.id === set.id);
  if (i >= 0) sets[i] = set;
  else sets.push(set);
  await saveCalendarSets(sets.sort((a, b) => a.name.localeCompare(b.name)));
}

export async function deleteCalendarSet(id: string): Promise<void> {
  await saveCalendarSets((await loadCalendarSets()).filter((s) => s.id !== id));
}

/** Create (no `existing`) or edit a set. `onSaved` receives the saved set's id. */
export function CalendarSetForm({
  calendars,
  existing,
  initialIds,
  onSaved,
}: {
  calendars: CalendarItem[];
  existing?: CalendarSet;
  initialIds?: string[];
  onSaved: (id: string) => void;
}) {
  const { pop } = useNavigation();
  const [nameError, setNameError] = useState<string | undefined>();
  const [idsError, setIdsError] = useState<string | undefined>();

  return (
    <Form
      navigationTitle={existing ? `Edit “${existing.name}”` : "New Calendar Set"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={existing ? "Save Set" : "Create Set"}
            icon={Icon.Check}
            onSubmit={async (values: { name: string; calendarIds: string[] }) => {
              const name = values.name.trim();
              if (!name) return setNameError("Give the set a name");
              if (values.calendarIds.length === 0) return setIdsError("Pick at least one calendar");
              const id = existing?.id ?? randomUUID();
              await upsertCalendarSet({ id, name, calendarIds: values.calendarIds });
              await showToast({
                style: Toast.Style.Success,
                title: existing ? "Set updated" : "Set created",
                message: name,
              });
              onSaved(id);
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Work, Family, Everything but holidays…"
        defaultValue={existing?.name}
        error={nameError}
        onChange={() => setNameError(undefined)}
      />
      <Form.TagPicker
        id="calendarIds"
        title="Calendars"
        defaultValue={existing?.calendarIds ?? initialIds ?? []}
        error={idsError}
        onChange={() => setIdsError(undefined)}
      >
        {calendars.map((c) => (
          <Form.TagPicker.Item
            key={c.id}
            value={c.id}
            title={`${c.title} · ${c.source}`}
            icon={{ source: Icon.CircleFilled, tintColor: c.color || Color.SecondaryText }}
          />
        ))}
      </Form.TagPicker>
      <Form.Description text="Sets appear under All Calendars in Navigate Calendar's dropdown." />
    </Form>
  );
}
