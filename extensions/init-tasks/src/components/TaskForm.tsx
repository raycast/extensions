import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { containerPath, containersById, isoDay, loadContainers, loadTags, openContainers, addDays } from "../data";

export type When = "none" | "today" | "tomorrow" | "someday" | "date";

export type TaskValues = {
  title: string;
  notes: string;
  when: When;
  whenDate: Date | null;
  deadline: Date | null;
  parentId: string;
  tags: string[];
  priority: string;
  scope?: string;
};

type Props = {
  navigationTitle: string;
  submitTitle: string;
  initial?: Partial<TaskValues>;
  /** Show "apply to this date / this and later dates" for a repeating task. */
  repeating?: boolean;
  onSubmit: (values: TaskValues) => Promise<boolean>;
};

const NO_PROJECT = "";

export default function TaskForm({ navigationTitle, submitTitle, initial, repeating, onSubmit }: Props) {
  const { data: containers, isLoading: loadingContainers } = useCachedPromise(loadContainers);
  const { data: tags, isLoading: loadingTags } = useCachedPromise(loadTags);
  const [when, setWhen] = useState<When>(initial?.when ?? "none");
  const [titleError, setTitleError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const map = containersById(containers);
  const tagNames = new Set([...(tags ?? []).map((t) => t.name), ...(initial?.tags ?? [])]);

  return (
    <Form
      navigationTitle={navigationTitle}
      isLoading={busy || loadingContainers || loadingTags}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={submitTitle}
            icon={Icon.CheckCircle}
            onSubmit={async (values: TaskValues) => {
              if (!values.title?.trim()) {
                setTitleError("A task needs a title");
                return false;
              }
              setBusy(true);
              try {
                return await onSubmit({ ...values, title: values.title.trim() });
              } finally {
                setBusy(false);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        placeholder="Call the plumber"
        defaultValue={initial?.title}
        error={titleError}
        onChange={() => titleError && setTitleError(undefined)}
      />
      <Form.TextArea id="notes" title="Notes" placeholder="Optional" defaultValue={initial?.notes} enableMarkdown />
      <Form.Separator />
      <Form.Dropdown id="when" title="When" value={when} onChange={(value) => setWhen(value as When)}>
        <Form.Dropdown.Item value="none" title="No Date" icon={Icon.Tray} />
        <Form.Dropdown.Item value="today" title="Today" icon={Icon.Star} />
        <Form.Dropdown.Item value="tomorrow" title="Tomorrow" icon={Icon.Sunrise} />
        <Form.Dropdown.Item value="date" title="Pick a Date" icon={Icon.Calendar} />
        <Form.Dropdown.Item value="someday" title="Someday" icon={Icon.Moon} />
      </Form.Dropdown>
      {when === "date" ? (
        <Form.DatePicker
          id="whenDate"
          title="Date"
          type={Form.DatePicker.Type.Date}
          defaultValue={initial?.whenDate ?? undefined}
        />
      ) : null}
      <Form.DatePicker
        id="deadline"
        title="Deadline"
        type={Form.DatePicker.Type.Date}
        defaultValue={initial?.deadline ?? undefined}
      />
      <Form.Dropdown id="parentId" title="Project" defaultValue={initial?.parentId ?? NO_PROJECT} storeValue={!initial}>
        <Form.Dropdown.Item value={NO_PROJECT} title="None" icon={Icon.Minus} />
        {openContainers(containers).map((c) => (
          <Form.Dropdown.Item
            key={c.id}
            value={c.id}
            title={containerPath(c.id, map) ?? c.name}
            icon={{
              source: c.kind === "area" ? Icon.Box : Icon.Circle,
              tintColor: c.colorHex ?? undefined,
            }}
          />
        ))}
      </Form.Dropdown>
      <Form.TagPicker id="tags" title="Tags" defaultValue={initial?.tags ?? []}>
        {[...tagNames].map((name) => (
          <Form.TagPicker.Item key={name} value={name} title={name} icon={Icon.Tag} />
        ))}
      </Form.TagPicker>
      <Form.Dropdown id="priority" title="Priority" defaultValue={initial?.priority ?? ""}>
        <Form.Dropdown.Item value="" title="None" />
        <Form.Dropdown.Item value="high" title="High" />
        <Form.Dropdown.Item value="medium" title="Medium" />
        <Form.Dropdown.Item value="low" title="Low" />
      </Form.Dropdown>
      {repeating ? (
        <Form.Dropdown id="scope" title="Change" defaultValue="this">
          <Form.Dropdown.Item value="this" title="This Date" />
          <Form.Dropdown.Item value="this_and_future" title="This and Later Dates" />
        </Form.Dropdown>
      ) : null}
    </Form>
  );
}

/** The form's "when" as the API's whenDate and status. */
export function whenOf(values: TaskValues): { whenDate: string | null; someday: boolean } {
  const today = isoDay();
  switch (values.when) {
    case "today":
      return { whenDate: today, someday: false };
    case "tomorrow":
      return { whenDate: addDays(today, 1), someday: false };
    case "date":
      return { whenDate: values.whenDate ? isoDay(values.whenDate) : null, someday: false };
    case "someday":
      return { whenDate: null, someday: true };
    default:
      return { whenDate: null, someday: false };
  }
}

/** A yyyy-MM-dd day as a local Date for a date picker. */
export function dayToDate(day: string | null): Date | null {
  if (!day) return null;
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}
