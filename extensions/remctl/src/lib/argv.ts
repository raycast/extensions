import { privateFeaturesEnabled } from "./remctl";
import type { Priority } from "./types";

/**
 * Typed fields for `remctl add` and `remctl edit`, shared by the forms, the
 * actions, and the AI tools. The rules match RemCTL's MCP server: Reminders-only
 * fields need `--private`, which is added automatically when one is used.
 * The Reminders Features preference limits the forms and actions only: AI tools
 * pass `allowPrivate: true`.
 */
export type ReminderFields = {
  title?: string;
  list?: string;
  listId?: number;
  notes?: string;
  /** `YYYY-MM-DD`, `YYYY-MM-DD HH:MM`, a phrase RemCTL understands, or `clear`. */
  due?: string;
  priority?: Priority;
  flagged?: boolean;
  urgent?: boolean;
  recurrence?: string;
  alarm?: string;
  earlyReminder?: string;
  url?: string;
  setUrl?: string;
  clearUrls?: boolean;
  tags?: string[];
  setTags?: string[];
  removeTags?: string[];
  clearTags?: boolean;
  section?: string;
  sectionId?: string;
  newSection?: string;
  noSection?: boolean;
  smartList?: string;
  smartListId?: number;
  subtasks?: string[];
  images?: string[];
  assign?: string;
  unassign?: boolean;
  messagingContact?: string;
  clearMessagingContact?: boolean;
  locationAddress?: string;
  locationTitle?: string;
  latitude?: number;
  longitude?: number;
  radius?: number;
  proximity?: "arriving" | "leaving";
  grocery?: boolean;
};

const PRIVATE_FIELDS: (keyof ReminderFields)[] = [
  "urgent",
  "earlyReminder",
  "setUrl",
  "clearUrls",
  "setTags",
  "removeTags",
  "clearTags",
  "section",
  "sectionId",
  "newSection",
  "noSection",
  "smartList",
  "smartListId",
  "subtasks",
  "images",
  "assign",
  "unassign",
  "messagingContact",
  "clearMessagingContact",
  "locationAddress",
  "locationTitle",
  "latitude",
  "longitude",
  "radius",
  "proximity",
  "grocery",
];

export class FieldError extends Error {}

function used(fields: ReminderFields, key: keyof ReminderFields) {
  const value = fields[key];
  if (value === undefined || value === null || value === "") return false;
  if (Array.isArray(value)) return value.length > 0;
  if (value === false) return key === "urgent" || key === "flagged";
  return true;
}

/** `--opt value`, or `--opt=value` when the value starts with a dash. An empty string is a real value (it clears notes). */
export function opt(option: string, value: unknown): string[] {
  if (value === undefined || value === null) return [];
  const text = String(value);
  return text.startsWith("-") ? [`${option}=${text}`] : [option, text];
}

const flag = (option: string, on?: boolean) => (on ? [option] : []);
const repeated = (option: string, values?: string[]) => (values ?? []).flatMap((value) => opt(option, value));

type BuildOptions = { allowPrivate?: boolean };

function privateArgs(fields: ReminderFields, extra: (keyof ReminderFields)[], allowPrivate: boolean) {
  const needed = [...extra, ...PRIVATE_FIELDS].filter((key) => used(fields, key));
  // Tags and links are better as synced metadata: use it whenever it is allowed.
  const better = allowPrivate && (used(fields, "tags") || used(fields, "url"));
  if (needed.length === 0 && !better) return [];
  if (!allowPrivate) {
    if (needed.length) {
      throw new FieldError(`${needed.join(", ")} need private Reminders features, which are off in preferences.`);
    }
    return [];
  }
  if (used(fields, "latitude") !== used(fields, "longitude"))
    throw new FieldError("Pass latitude and longitude together.");
  return [
    "--private",
    ...opt("--section", fields.section),
    ...opt("--section-id", fields.sectionId),
    ...opt("--new-section", fields.newSection),
    ...flag("--no-section", fields.noSection),
    ...opt("--smart-list", fields.smartList),
    ...opt("--smart-list-id", fields.smartListId),
    ...repeated("--subtask", fields.subtasks),
    ...repeated("--image", fields.images),
    ...opt("--assign", fields.assign),
    ...flag("--unassign", fields.unassign),
    ...opt("--early-reminder", fields.earlyReminder),
    ...(fields.urgent === undefined ? [] : [fields.urgent ? "--urgent" : "--no-urgent"]),
    ...opt("--set-tags", fields.setTags?.length ? fields.setTags.join(",") : undefined),
    ...repeated("--remove-tag", fields.removeTags),
    ...flag("--clear-tags", fields.clearTags),
    ...flag("--grocery", fields.grocery),
    ...opt("--set-url", fields.setUrl),
    ...flag("--clear-urls", fields.clearUrls),
    ...opt("--messaging-contact", fields.messagingContact),
    ...flag("--clear-messaging-contact", fields.clearMessagingContact),
    ...opt("--location-title", fields.locationTitle),
    ...opt("--location-address", fields.locationAddress),
    ...opt("--latitude", fields.latitude),
    ...opt("--longitude", fields.longitude),
    ...opt("--radius", fields.radius),
    ...opt("--proximity", fields.proximity),
  ];
}

export function addArgs(
  input: ReminderFields & { title: string },
  { allowPrivate = privateFeaturesEnabled() }: BuildOptions = {},
) {
  if (!input.title.trim()) throw new FieldError("A reminder needs a title.");
  // A new reminder is not urgent by default; `urgent: false` asks for nothing.
  const fields = { ...input, urgent: input.urgent || undefined };
  return [
    "add",
    ...opt("--list", fields.list || undefined),
    ...opt("--list-id", fields.listId),
    ...opt("--notes", fields.notes || undefined),
    ...opt("--due", fields.due || undefined),
    ...opt("--priority", fields.priority === "none" ? undefined : fields.priority),
    ...opt("--recurrence", fields.recurrence || undefined),
    ...opt("--alarm", fields.alarm || undefined),
    ...opt("--url", fields.url || undefined),
    ...opt("--tags", fields.tags?.length ? fields.tags.join(",") : undefined),
    ...flag("--flag", fields.flagged),
    ...privateArgs(fields, [], allowPrivate),
    "--json",
    "--",
    fields.title.trim(),
  ];
}

/**
 * `remctl edit`. Without private features, a flag change can't ride along with
 * an edit; `flagCommand` reports the separate `flag`/`unflag` call to make.
 */
export function editArgs(
  id: number,
  fields: ReminderFields,
  { allowPrivate: canPrivate = privateFeaturesEnabled() }: BuildOptions = {},
) {
  const flagInEdit = fields.flagged !== undefined && canPrivate;
  const args = [
    "edit",
    String(id),
    ...opt("--title", fields.title),
    ...opt("--list", fields.list),
    ...opt("--list-id", fields.listId),
    ...opt("--notes", fields.notes),
    ...opt("--due", fields.due),
    ...opt("--priority", fields.priority),
    ...opt("--recurrence", fields.recurrence),
    ...opt("--alarm", fields.alarm),
    ...opt("--url", fields.url || undefined),
    ...opt("--tags", fields.tags?.length ? fields.tags.join(",") : undefined),
    ...privateArgs(fields, flagInEdit ? ["tags", "flagged"] : ["tags"], canPrivate),
    ...(flagInEdit ? [fields.flagged ? "--flagged" : "--no-flagged"] : []),
    "--json",
  ];
  const flagCommand =
    fields.flagged !== undefined && !canPrivate ? [fields.flagged ? "flag" : "unflag", String(id)] : undefined;
  // `edit 12 --json` alone changes nothing.
  const hasEdit = args.length > 3;
  return { args: hasEdit ? args : undefined, flagCommand };
}

/** A list addressed by exact id when known, otherwise by name. */
export function listTarget(command: string, target: { list?: string; listId?: number }, options: string[] = []) {
  if (target.listId === undefined && !target.list) throw new FieldError("Name a list or pass its id.");
  return [
    command,
    ...(target.listId !== undefined ? ["--list-id", String(target.listId)] : []),
    ...options,
    "--json",
    ...(target.listId === undefined && target.list ? ["--", target.list] : []),
  ];
}
