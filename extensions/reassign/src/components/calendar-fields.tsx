import { Form, Icon, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { listCalendars, readSeries, type SeriesRow } from "../lib/api";
import { showApiError } from "../lib/feedback";
import { MIRROR_STYLE_LABELS, sameIdSet, type Calendar } from "../lib/schedule-model";
import { isMirrorStyle, type MirrorStyle } from "../lib/wire";

// Picker values that are not calendar ids. "" keeps the server default (omit
// `calendarId`); NONE keeps the block in Reassign only (`calendarId: null`).
export const CALENDAR_DEFAULT = "";
export const CALENDAR_NONE = "__none";
// Copy style values that are not a style. "" uses each calendar's default copy
// style; MIXED keeps the per-copy styles of the event as they are.
export const MIRROR_STYLE_DEFAULT = "";
export const MIRROR_STYLE_MIXED = "__mixed";

// The fields are absent when the form hides them, so readers take a Partial.
export interface CalendarFormValues {
  calendarId?: string;
  mirrorIds?: string[];
  mirrorStyle?: string;
}

/** The write fields a calendar choice maps to. Each is omitted when unchanged. */
export interface CalendarWriteFields {
  calendarId?: string | null;
  mirrorCalendarIds?: string[];
  mirrorStyles?: Record<string, MirrorStyle>;
}

function asMirrorStyle(value: string | undefined): MirrorStyle | undefined {
  return isMirrorStyle(value) ? value : undefined;
}

/** The style dropdown value for a set of copies: their shared style, else MIXED. */
export function mirrorStyleChoice(mirrorIds: string[], styles: Record<string, MirrorStyle> | undefined): string {
  const values = new Set(mirrorIds.map((id) => styles?.[id] ?? MIRROR_STYLE_DEFAULT));
  // A style that this client does not know shows as Mixed, which keeps the map.
  if (values.size > 1 || [...values].some((v) => v !== MIRROR_STYLE_DEFAULT && !isMirrorStyle(v)))
    return MIRROR_STYLE_MIXED;
  return values.values().next().value ?? MIRROR_STYLE_DEFAULT;
}

/** The connected calendars, cached across launches. Empty until the first read. */
export function useCalendars() {
  const { data, isLoading, revalidate } = useCachedPromise(listCalendars, [], { keepPreviousData: true });
  const calendars = data?.ok ? (data.data.calendars ?? []) : [];
  const writable = calendars.filter((c) => c.writable);
  const defaultId = data?.ok ? (data.data.defaultCalendarId ?? undefined) : undefined;
  // The read returns a failure as a value, so a caller can tell it from "no calendars".
  const failed = data && !data.ok ? data : undefined;
  return { calendars, writable, defaultId, isLoading, failed, revalidate };
}

/**
 * Translate the picker values into `calendarId` / `mirrorCalendarIds` for a create. A kept
 * default sends nothing, so the server picks its own home calendar. The mirror
 * list drops the home calendar, so a block never mirrors to itself.
 */
export function calendarCreateFields(values: CalendarFormValues): CalendarWriteFields {
  const out: CalendarWriteFields = {};
  if (values.calendarId === CALENDAR_NONE) out.calendarId = null;
  else if (values.calendarId) out.calendarId = values.calendarId;
  // A Reassign-only one-off block may have mirrors too; the server accepts them.
  const mirrors = (values.mirrorIds ?? []).filter((id) => id !== values.calendarId);
  if (mirrors.length > 0) out.mirrorCalendarIds = mirrors;
  // "Calendar default" sends no map, so each calendar uses its own copy style.
  const style = asMirrorStyle(values.mirrorStyle);
  if (style && mirrors.length > 0) out.mirrorStyles = Object.fromEntries(mirrors.map((id) => [id, style]));
  return out;
}

/**
 * The same translation for an edit: send only what differs from the block.
 * `mirrorIds` are the mirrors the picker shows; `hiddenMirrorIds` stay as they are.
 */
export function calendarEditFields(
  values: CalendarFormValues,
  current: {
    calendarId?: string | null;
    mirrorIds?: string[];
    hiddenMirrorIds?: string[];
    mirrorStyles?: Record<string, MirrorStyle>;
  },
  // A split or a fork to Reassign only keeps its copies, so it sends the copy edits too.
  opts: { keepsCopies?: boolean } = {},
): CalendarWriteFields {
  const out: CalendarWriteFields = {};
  // A hidden picker (no writable calendar) changes nothing.
  if (values.calendarId === undefined) return out;
  const currentCal = current.calendarId ?? CALENDAR_NONE;
  if (values.calendarId !== currentCal) {
    out.calendarId = values.calendarId === CALENDAR_NONE ? null : values.calendarId;
  }
  // An unlink removes the mirrors on the server and refuses mirror fields.
  if (out.calendarId === null && current.calendarId && !opts.keepsCopies) return out;
  const home = out.calendarId === undefined ? current.calendarId : out.calendarId;
  // A hidden mirror picker keeps the current mirrors.
  const shown = current.mirrorIds ?? [];
  const mirrors = values.mirrorIds?.filter((id) => id !== home);
  if (mirrors && !sameIdSet(mirrors, shown)) out.mirrorCalendarIds = mirrors;
  const styles = mirrorStylesEdit(values.mirrorStyle, mirrors ?? shown, current);
  if (styles) out.mirrorStyles = styles;
  return out;
}

/**
 * The new copy style map, or undefined when it does not change. The update
 * replaces the whole map, so it keeps the styles of the hidden mirrors.
 */
function mirrorStylesEdit(
  choice: string | undefined,
  shown: string[],
  current: { hiddenMirrorIds?: string[]; mirrorStyles?: Record<string, MirrorStyle> },
): Record<string, MirrorStyle> | undefined {
  if (choice === undefined || choice === MIRROR_STYLE_MIXED) return undefined;
  const style = asMirrorStyle(choice);
  const before = current.mirrorStyles ?? {};
  const next: Record<string, MirrorStyle> = {};
  for (const id of current.hiddenMirrorIds ?? []) if (before[id]) next[id] = before[id];
  if (style) for (const id of shown) next[id] = style;
  // Compare with the current map, less the keys of the removed mirrors.
  const kept = new Set([...shown, ...(current.hiddenMirrorIds ?? [])]);
  const prior = Object.entries(before).filter(([id]) => kept.has(id));
  const same = prior.length === Object.keys(next).length && prior.every(([id, s]) => next[id] === s);
  return same ? undefined : next;
}

/**
 * The "Calendar", "Mirror to", and "Copies show" fields; nothing without a writable calendar.
 * A Reassign-only block, also a series, can have copies (reassign#2079).
 */
export function CalendarFields(props: {
  writable: Calendar[];
  defaultId?: string;
  allowDefault: boolean;
  calendarDefault: string;
  mirrorDefault: string[];
  styleDefault?: string;
  allowMixed?: boolean;
  // The home before the edit. A change to Reassign only cannot copy to it in the same op.
  previousHome?: string | null;
  // True when Reassign only unlinks the block, which removes every copy.
  unlinkRemovesCopies?: boolean;
  onChange?: (values: CalendarFormValues) => void;
}) {
  const { writable, defaultId, allowDefault, calendarDefault, mirrorDefault } = props;
  // Controlled, so the mirror picker can follow the chosen home.
  const [chosen, setChosen] = useState(calendarDefault);
  const [mirrors, setMirrors] = useState(mirrorDefault);
  const [style, setStyle] = useState(props.styleDefault ?? MIRROR_STYLE_DEFAULT);
  if (writable.length === 0) return null;
  const home = writable.find((c) => c.id === defaultId);
  const homeId =
    chosen === CALENDAR_DEFAULT ? home?.id : chosen === CALENDAR_NONE ? (props.previousHome ?? undefined) : chosen;
  const mirrorChoices = copyTargets(writable).filter((c) => c.id !== homeId);
  const unlinks = Boolean(props.unlinkRemovesCopies && props.previousHome && chosen === CALENDAR_NONE);
  const showMirrors = mirrorChoices.length > 0 && !unlinks;
  const shownMirrors = mirrors.filter((id) => id !== homeId);
  return (
    <>
      <Form.Dropdown
        id="calendarId"
        title="Calendar"
        value={chosen}
        onChange={(calendarId) => {
          setChosen(calendarId);
          const nextHome =
            calendarId === CALENDAR_NONE ? props.previousHome : calendarId === CALENDAR_DEFAULT ? home?.id : calendarId;
          const nextMirrors = mirrors.filter((id) => id !== nextHome);
          setMirrors(nextMirrors);
          props.onChange?.({ calendarId, mirrorIds: nextMirrors, mirrorStyle: style });
        }}
        info="Publish the activity to a connected calendar, or keep it in Reassign only."
      >
        {allowDefault && (
          <Form.Dropdown.Item
            value={CALENDAR_DEFAULT}
            title={home ? `Default (${home.name})` : "Default"}
            icon={Icon.Calendar}
          />
        )}
        <Form.Dropdown.Item value={CALENDAR_NONE} title="Reassign" icon="icon.png" />
        {writable.map((calendar) => (
          <Form.Dropdown.Item
            key={calendar.id}
            value={calendar.id}
            title={calendarTitle(calendar)}
            icon={calendarIcon(calendar)}
          />
        ))}
      </Form.Dropdown>
      {showMirrors && (
        <Form.TagPicker
          id="mirrorIds"
          title="Mirror to"
          value={shownMirrors}
          onChange={(mirrorIds) => {
            setMirrors(mirrorIds);
            props.onChange?.({ calendarId: chosen, mirrorIds, mirrorStyle: style });
          }}
          info="Also send a one-way copy to these calendars."
        >
          {mirrorChoices.map((calendar) => (
            <Form.TagPicker.Item
              key={calendar.id}
              value={calendar.id}
              title={calendarTitle(calendar)}
              icon={calendarIcon(calendar)}
            />
          ))}
        </Form.TagPicker>
      )}
      {showMirrors && shownMirrors.length > 0 && (
        <Form.Dropdown
          id="mirrorStyle"
          title="Copies show"
          value={style}
          onChange={(mirrorStyle) => {
            setStyle(mirrorStyle);
            props.onChange?.({ calendarId: chosen, mirrorIds: shownMirrors, mirrorStyle });
          }}
          info={MIRROR_STYLE_INFO}
        >
          {props.allowMixed && <Form.Dropdown.Item value={MIRROR_STYLE_MIXED} title="Mixed" />}
          <Form.Dropdown.Item value={MIRROR_STYLE_DEFAULT} title="Calendar default" />
          {Object.entries(MIRROR_STYLE_LABELS).map(([value, title]) => (
            <Form.Dropdown.Item key={value} value={value} title={title} />
          ))}
        </Form.Dropdown>
      )}
    </>
  );
}

/** The calendars that can take a copy: the server refuses a task list as a copy target. */
export function copyTargets(writable: Calendar[]): Calendar[] {
  return writable.filter((c) => c.kind !== "tasks");
}

// Private and Busy copies hide the details (reassign#2081).
export const MIRROR_STYLE_INFO = "Choose how much each copy shows. Private and Busy hide the title and the notes.";

/** "Work · leo@example.com" — the account disambiguates same-named calendars. */
export function calendarTitle(calendar: Calendar): string {
  return calendar.account ? `${calendar.name} · ${calendar.account}` : calendar.name;
}

/** The dot in the color of the calendar, for a picker item. */
export function calendarIcon(calendar: Calendar) {
  return { source: Icon.Dot, tintColor: calendar.color ?? undefined };
}

/**
 * A series-wide copy edit, or a style-only split, compares with the series.
 * When this day owns another copy set, refuse to change copies it does not show.
 * Omit `copies` for a split that explicitly replaces the set. The returned row
 * also supplies the authoritative styles of copies hidden from the picker.
 */
export async function readCopySeries(
  occurrence: { seriesId: string; date: string },
  copies?: string[],
): Promise<SeriesRow | null> {
  const series = await readSeries(occurrence.seriesId, occurrence.date);
  if (!series.ok) {
    await showApiError(series);
    return null;
  }
  if (copies === undefined || sameIdSet(series.data.mirrorCalendarIds ?? [], copies)) return series.data;
  await showToast({
    style: Toast.Style.Failure,
    title: "This activity has its own copies",
    message: "Edit this activity’s copies separately, or change the series’ copy settings in Reassign.",
  });
  return null;
}
