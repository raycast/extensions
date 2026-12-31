import {
  Action,
  ActionPanel,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  popToRoot,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, useCachedPromise, useForm } from "@raycast/utils";
import { useMemo, useRef } from "react";
import { editReminder } from "../lib/actions";
import { addArgs, listTarget, type ReminderFields } from "../lib/argv";
import { asFullDay, describeRecurrence, parseLocal, toRemctlDue } from "../lib/dates";
import { listIcon, timeAlarms } from "../lib/format";
import { privateFeaturesEnabled, remctl } from "../lib/remctl";
import { mutate, useSnapshot } from "../lib/store";
import type { Priority, Reminder } from "../lib/types";

type Values = {
  title: string;
  notes: string;
  listId: string;
  section: string;
  newSection: string;
  due: Date | null;
  repeat: string;
  customRepeat: string;
  alarm: string;
  earlyReminder: string;
  priority: string;
  flagged: boolean;
  urgent: boolean;
  tags: string[];
  newTags: string;
  url: string;
  subtasks: string;
  more: boolean;
  location: string;
  proximity: string;
  assign: string;
  messagingContact: string;
  images: string[];
};

export type ReminderDefaults = {
  listId?: number;
  section?: string;
  due?: Date;
  title?: string;
  notes?: string;
  url?: string;
};

const REPEATS = [
  { title: "Never", value: "" },
  { title: "Every Day", value: "daily" },
  { title: "Every Weekday", value: "weekly mon,tue,wed,thu,fri" },
  { title: "Every Week", value: "weekly" },
  { title: "Every 2 Weeks", value: "weekly x2" },
  { title: "Every Month", value: "monthly" },
  { title: "Every Year", value: "yearly" },
  { title: "Custom…", value: "custom" },
];
const ALARMS = [
  { title: "None", value: "" },
  { title: "15 minutes before", value: "15m" },
  { title: "30 minutes before", value: "30m" },
  { title: "1 hour before", value: "1h" },
  { title: "2 hours before", value: "2h" },
  { title: "1 day before", value: "1d" },
];
const EARLY = [
  { title: "None", value: "" },
  { title: "15 minutes", value: "15m" },
  { title: "1 hour", value: "1h" },
  { title: "2 days", value: "2d" },
  { title: "1 week", value: "1w" },
  { title: "1 month", value: "1mo" },
];
const KEEP = "__keep__";
const CLEAR = "clear";
const NEW_SECTION = "__new__";

const splitTags = (text: string) =>
  text
    .split(/[,\s]+/)
    .map((tag) => tag.replace(/^#/, "").trim())
    .filter(Boolean);
const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);

/** The picker value for a reminder's due date; all-day dates must carry the picker's full-day mark. */
function dueForPicker(reminder?: Reminder) {
  const date = parseLocal(reminder?.dueDate);
  if (!date) return undefined;
  return reminder?.allDay ? asFullDay(date) : date;
}

/** Create (no `reminder`) or edit a reminder with every field RemCTL supports. */
export function ReminderForm(props: {
  reminder?: Reminder;
  defaults?: ReminderDefaults;
  draftValues?: Partial<Values>;
  isRoot?: boolean;
}) {
  const { reminder, defaults = {} } = props;
  const editing = !!reminder;
  const canPrivate = privateFeaturesEnabled();
  // Without private features, an edit can't change tags or replace a link: RemCTL only appends a URL to the notes.
  const linksEditable = !editing || canPrivate;
  const { pop } = useNavigation();
  // A list move can give the reminder a new id. If a later field edit fails, a retry must start from there.
  const moved = useRef<{ id: number; listId: number } | undefined>(undefined);
  const { snapshot } = useSnapshot();
  const lists = (snapshot?.lists ?? []).filter((list) => !list.isGroup);
  const { data: knownTags = [] } = useCachedPromise(
    async () => (await remctl<{ name: string }[]>(["tags"])).map((tag) => tag.name),
    [],
    { keepPreviousData: true },
  );

  const preferredList = useMemo(() => {
    const name = getPreferenceValues<Preferences>().defaultList?.trim().toLowerCase();
    return name ? lists.find((list) => list.title.toLowerCase() === name)?.id : undefined;
  }, [lists.length]);

  const initialList = reminder?.listId ?? defaults.listId ?? preferredList;
  const draft = props.draftValues ?? {};
  const { handleSubmit, itemProps, values, setValue, reset } = useForm<Values>({
    initialValues: {
      title: reminder?.title ?? defaults.title ?? "",
      notes: reminder?.notes ?? defaults.notes ?? "",
      listId: initialList !== undefined ? String(initialList) : "",
      section: reminder?.section ?? defaults.section ?? "",
      due: dueForPicker(reminder) ?? defaults.due ?? null,
      repeat: reminder?.recurrence ? KEEP : "",
      alarm: (reminder ? timeAlarms(reminder).length > 0 : false) ? KEEP : "",
      earlyReminder: reminder?.earlyReminder ? KEEP : "",
      priority: reminder?.priority ?? "none",
      flagged: reminder?.flagged ?? false,
      urgent: reminder?.urgent ?? false,
      tags: reminder?.tags ?? [],
      url: linksEditable ? (reminder?.links?.[0]?.url ?? reminder?.url ?? defaults.url ?? "") : "",
      proximity: "arriving",
      ...draft,
    },
    validation: {
      title: FormValidation.Required,
      url: (value) => {
        if (!value) return;
        try {
          new URL(value);
        } catch {
          return "Enter a full URL, such as https://example.com";
        }
      },
      customRepeat: (value?: string): string | undefined =>
        values.repeat === "custom" && !value?.trim() ? "Describe the rule, such as monthly last-fri" : undefined,
    },
    onSubmit: (submitted) => save(submitted, "close"),
  });

  const selectedList = lists.find((list) => String(list.id) === values.listId);
  const sections = (snapshot?.sections ?? []).filter((section) => String(section.listId) === values.listId);
  const shared = !!selectedList && selectedList.sharingStatus !== 0;
  const { data: sharees = [] } = useCachedPromise(
    async (listId: string) =>
      (
        await remctl<{ sharees?: { id: number; name?: string; objectUUID: string; currentUser?: boolean }[] }>(
          listTarget("list-info", { listId: Number(listId) }),
        )
      ).sharees ?? [],
    [values.listId],
    { execute: shared && canPrivate, keepPreviousData: false },
  );

  function fieldsFrom(v: Values): ReminderFields {
    const tags = [...new Set([...(v.tags ?? []), ...splitTags(v.newTags ?? "")])];
    const due = v.due ? toRemctlDue(v.due, Form.DatePicker.isFullDay(v.due)) : undefined;
    const repeat = v.repeat === "custom" ? v.customRepeat?.trim() : v.repeat;
    const section =
      v.section === NEW_SECTION
        ? { newSection: v.newSection?.trim() || undefined }
        : v.section
          ? { section: v.section }
          : {};
    const fields: ReminderFields = {
      title: v.title.trim(),
      notes: v.notes,
      due,
      priority: v.priority as Priority,
      flagged: v.flagged,
      urgent: canPrivate ? v.urgent : undefined,
      recurrence: repeat && repeat !== KEEP ? repeat : undefined,
      alarm: v.alarm && v.alarm !== KEEP ? v.alarm : undefined,
      earlyReminder: v.earlyReminder && v.earlyReminder !== KEEP ? v.earlyReminder : undefined,
      tags: tags.length ? tags : undefined,
      url: v.url?.trim() || undefined,
      subtasks: lines(v.subtasks ?? ""),
      images: v.images?.length ? v.images : undefined,
      locationAddress: v.location?.trim() || undefined,
      proximity: v.location?.trim() ? (v.proximity as "arriving" | "leaving") : undefined,
      assign: v.assign && v.assign !== "__none__" ? v.assign : undefined,
      messagingContact: v.messagingContact?.trim() || undefined,
      ...(canPrivate ? section : {}),
    };
    return fields;
  }

  async function create(v: Values) {
    const fields = fieldsFrom(v);
    const args = addArgs({
      ...fields,
      title: fields.title ?? "",
      listId: v.listId ? Number(v.listId) : undefined,
      urgent: v.urgent || undefined,
    });
    const result = await mutate(() =>
      remctl<{
        status: string;
        numericId?: number;
        warnings?: string[];
        error?: string;
        resolvedList?: { title?: string };
      }>(args),
    );
    if (result.status === "partial") {
      throw new Error(`Created, but ${result.error ?? "a detail could not be saved"}. Edit it to finish.`);
    }
    return result;
  }

  /** Only send what changed; a list move goes first because it can change the id. */
  async function update(v: Values) {
    if (!reminder) return;
    const next = fieldsFrom(v);
    let id = moved.current?.id ?? reminder.id;
    const currentList = moved.current?.listId ?? reminder.listId;
    if (v.listId && Number(v.listId) !== currentList) {
      const result = await mutate(() => editReminder(id, { listId: Number(v.listId) }));
      if (result?.id) id = result.id;
      moved.current = { id, listId: Number(v.listId) };
    }
    const before = {
      tags: reminder.tags ?? [],
      url: linksEditable ? (reminder.links?.[0]?.url ?? reminder.url ?? "") : "",
    };
    const changes: ReminderFields = {};
    if (next.title !== reminder.title) changes.title = next.title;
    if ((v.notes ?? "") !== (reminder.notes ?? "")) changes.notes = v.notes ?? "";
    const oldDue = reminder.dueDate ? toRemctlDue(parseLocal(reminder.dueDate)!, reminder.allDay) : undefined;
    if (next.due !== oldDue) changes.due = next.due ?? CLEAR;
    if (next.priority !== reminder.priority) changes.priority = next.priority;
    if (v.flagged !== reminder.flagged) changes.flagged = v.flagged;
    if (canPrivate && v.urgent !== reminder.urgent) changes.urgent = v.urgent;
    if (v.repeat !== KEEP) changes.recurrence = next.recurrence ?? (reminder.recurrence ? CLEAR : undefined);
    // Location alarms live in `alarms` too, and `--alarm clear` would remove them.
    if (v.alarm !== KEEP) changes.alarm = next.alarm ?? (timeAlarms(reminder).length ? CLEAR : undefined);
    if (v.earlyReminder !== KEEP && canPrivate)
      changes.earlyReminder = next.earlyReminder ?? (reminder.earlyReminder ? CLEAR : undefined);
    const tags = next.tags ?? [];
    if (linksEditable && tags.join(",") !== before.tags.join(",")) {
      if (tags.length) changes.setTags = tags;
      else changes.clearTags = true;
    }
    const url = next.url ?? "";
    if (url !== before.url) {
      if (canPrivate) {
        if (url) changes.setUrl = url;
        else changes.clearUrls = true;
      } else if (url) changes.url = url;
    }
    if (canPrivate && (v.section ?? "") !== (reminder.section ?? "")) {
      if (v.section === NEW_SECTION) changes.newSection = v.newSection?.trim() || undefined;
      else if (v.section) changes.section = v.section;
      else changes.noSection = true;
    }
    if (next.subtasks?.length) changes.subtasks = next.subtasks;
    if (next.images) changes.images = next.images;
    if (next.locationAddress) {
      changes.locationAddress = next.locationAddress;
      changes.proximity = next.proximity;
    }
    if (next.assign) changes.assign = next.assign;
    if (v.assign === "__none__") changes.unassign = true;
    if (next.messagingContact) changes.messagingContact = next.messagingContact;
    const keys = Object.keys(changes).filter((key) => changes[key as keyof ReminderFields] !== undefined);
    if (keys.length) await mutate(() => editReminder(id, changes));
  }

  async function save(v: Values, after: "close" | "another") {
    const toast = await showToast({ style: Toast.Style.Animated, title: editing ? "Saving…" : "Adding…" });
    try {
      if (editing) await update(v);
      else await create(v);
      if (!editing && after === "another") {
        toast.style = Toast.Style.Success;
        toast.title = `Added “${v.title.trim()}”`;
        reset({ ...values, title: "", notes: "", subtasks: "", url: "", newTags: "", tags: [] });
        return;
      }
      if (props.isRoot) {
        await toast.hide();
        await showHUD(`✓ ${editing ? "Saved" : "Added"} “${v.title.trim()}”`);
        await popToRoot({ clearSearchBar: true });
        return;
      }
      toast.style = Toast.Style.Success;
      toast.title = editing ? "Saved" : `Added “${v.title.trim()}”`;
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = editing ? "Couldn't save the reminder" : "Couldn't add the reminder";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <Form
      navigationTitle={props.isRoot ? undefined : editing ? `Edit “${reminder.title}”` : "New Reminder"}
      enableDrafts={props.isRoot}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={editing ? "Save" : "Add Reminder"} icon={Icon.Checkmark} onSubmit={handleSubmit} />
          {editing ? null : (
            <Action.SubmitForm
              title="Add and Start Another"
              icon={Icon.PlusCircle}
              onSubmit={(submitted: Values) => {
                if (!submitted.title?.trim()) return;
                save(submitted, "another");
              }}
            />
          )}
          <Action
            title={values.more ? "Fewer Options" : "More Options"}
            icon={Icon.Ellipsis}
            shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
            onAction={() => setValue("more", !values.more)}
          />
          <Action
            title="Clear Due Date"
            icon={Icon.XMarkCircle}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => setValue("due", null)}
          />
        </ActionPanel>
      }
    >
      <Form.TextField title="Title" placeholder="What do you need to do?" autoFocus {...itemProps.title} />
      <Form.TextArea title="Notes" placeholder="Notes" {...itemProps.notes} />
      <Form.Separator />
      <Form.Dropdown title="List" {...itemProps.listId}>
        {editing || preferredList !== undefined ? null : (
          <Form.Dropdown.Item value="" title="Default List" icon={Icon.Tray} />
        )}
        {lists.map((list) => (
          <Form.Dropdown.Item key={list.id} value={String(list.id)} title={list.title} icon={listIcon(list)} />
        ))}
      </Form.Dropdown>
      {canPrivate && values.listId ? (
        <Form.Dropdown title="Section" {...itemProps.section}>
          <Form.Dropdown.Item value="" title="None" />
          {sections.map((section) => (
            <Form.Dropdown.Item key={section.objectUUID} value={section.title} title={section.title} icon={Icon.Tag} />
          ))}
          <Form.Dropdown.Item value={NEW_SECTION} title="New Section…" icon={Icon.Plus} />
        </Form.Dropdown>
      ) : null}
      {values.section === NEW_SECTION ? (
        <Form.TextField title="New Section" placeholder="Section name" {...itemProps.newSection} />
      ) : null}
      <Form.DatePicker title="Due" type={Form.DatePicker.Type.DateTime} {...itemProps.due} />
      <Form.Dropdown title="Repeat" {...itemProps.repeat}>
        {reminder?.recurrence ? (
          <Form.Dropdown.Item
            value={KEEP}
            title={describeRecurrence(reminder.recurrence) ?? "Current rule"}
            icon={Icon.Repeat}
          />
        ) : null}
        {REPEATS.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
        ))}
      </Form.Dropdown>
      {values.repeat === "custom" ? (
        <Form.TextField
          title="Rule"
          placeholder="monthly last-fri, weekly mon,thu, daily x3"
          info="RemCTL's recurrence syntax: a frequency, an optional interval (x2), and days."
          {...itemProps.customRepeat}
        />
      ) : null}
      <Form.Dropdown title="Alert" info="Relative alerts need a due date." {...itemProps.alarm}>
        {(reminder ? timeAlarms(reminder).length > 0 : false) ? (
          <Form.Dropdown.Item value={KEEP} title="Keep current alerts" icon={Icon.Bell} />
        ) : null}
        {ALARMS.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
        ))}
      </Form.Dropdown>
      <Form.Separator />
      <Form.Dropdown title="Priority" {...itemProps.priority}>
        <Form.Dropdown.Item value="none" title="None" />
        <Form.Dropdown.Item value="low" title="Low  !" />
        <Form.Dropdown.Item value="medium" title="Medium  !!" />
        <Form.Dropdown.Item value="high" title="High  !!!" />
      </Form.Dropdown>
      <Form.Checkbox label="Flagged" {...itemProps.flagged} />
      {canPrivate ? (
        <Form.Checkbox label="Urgent" info="Breaks through Focus with an alarm (macOS 26)." {...itemProps.urgent} />
      ) : null}
      {linksEditable ? (
        <>
          <Form.TagPicker title="Tags" placeholder="Existing tags" {...itemProps.tags}>
            {[...new Set([...knownTags, ...(reminder?.tags ?? [])])].map((tag) => (
              <Form.TagPicker.Item key={tag} value={tag} title={`#${tag}`} />
            ))}
          </Form.TagPicker>
          <Form.TextField title="New Tags" placeholder="#errands, #home" {...itemProps.newTags} />
          <Form.TextField title="URL" placeholder="https://" {...itemProps.url} />
        </>
      ) : (
        <Form.TextField
          title="Add URL"
          placeholder="https://"
          info="Added to the notes. Editing tags and links needs Reminders Features, which are off in preferences."
          {...itemProps.url}
        />
      )}
      {canPrivate ? (
        <Form.TextArea
          title={editing ? "Add Subtasks" : "Subtasks"}
          placeholder="One per line"
          {...itemProps.subtasks}
        />
      ) : null}
      {values.more && canPrivate ? (
        <>
          <Form.Separator />
          <Form.Dropdown title="Early Reminder" {...itemProps.earlyReminder}>
            {reminder?.earlyReminder ? (
              <Form.Dropdown.Item value={KEEP} title={reminder.earlyReminder.label ?? "Current"} icon={Icon.Clock} />
            ) : null}
            {EARLY.map((option) => (
              <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
            ))}
          </Form.Dropdown>
          <Form.TextField
            title="Location"
            placeholder="1 Apple Park Way, Cupertino"
            info="A street address with a town. RemCTL checks it with Apple's geocoder before saving."
            {...itemProps.location}
          />
          <Form.Dropdown title="Remind When" {...itemProps.proximity}>
            <Form.Dropdown.Item value="arriving" title="Arriving" />
            <Form.Dropdown.Item value="leaving" title="Leaving" />
          </Form.Dropdown>
          <Form.TextField
            title="When Messaging"
            placeholder="Phone, email, or contact name"
            info="Reminders shows this reminder when you message this person."
            {...itemProps.messagingContact}
          />
          {shared ? (
            <Form.Dropdown title="Assign To" {...itemProps.assign}>
              <Form.Dropdown.Item value="" title="Don't change" />
              <Form.Dropdown.Item value="__none__" title="Nobody" />
              {sharees.map((sharee) => (
                <Form.Dropdown.Item
                  key={sharee.objectUUID}
                  value={sharee.currentUser ? "me" : sharee.objectUUID}
                  title={sharee.currentUser ? `${sharee.name ?? "Me"} (me)` : (sharee.name ?? sharee.objectUUID)}
                  icon={Icon.Person}
                />
              ))}
            </Form.Dropdown>
          ) : null}
          <Form.FilePicker title="Images" allowMultipleSelection canChooseDirectories={false} {...itemProps.images} />
        </>
      ) : null}
    </Form>
  );
}
