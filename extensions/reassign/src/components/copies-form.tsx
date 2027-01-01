import { useState } from "react";
import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readSeries, type UpdateOp } from "../lib/api";
import { describeError } from "../lib/feedback";
import {
  homeCalendarId,
  isGroupEvent,
  MIRROR_STYLE_LABELS,
  occurrenceTarget,
  sameIdSet,
  splitOccurrenceId,
  type ScheduleEvent,
} from "../lib/schedule-model";
import {
  CALENDAR_NONE,
  type CalendarFormValues,
  calendarEditFields,
  calendarTitle,
  calendarIcon,
  copyTargets,
  MIRROR_STYLE_DEFAULT,
  MIRROR_STYLE_INFO,
  MIRROR_STYLE_MIXED,
  mirrorStyleChoice,
  readCopySeries,
  useCalendars,
} from "./calendar-fields";

interface CopiesFormValues extends Omit<CalendarFormValues, "calendarId"> {
  scope?: string;
}

/**
 * Edit only the copies and the copy style of a read-only event (reassign#1843) or a group (#2056).
 * The op carries `mirrorCalendarIds` and `mirrorStyles` only: the server refuses
 * a new home and `scope: "future"` on a read-only event. It sends only what changed.
 */
export function CopiesForm(props: { event: ScheduleEvent; onSubmit: (op: UpdateOp) => Promise<boolean> }) {
  const { event, onSubmit } = props;
  const { pop } = useNavigation();
  const occurrence = splitOccurrenceId(event.id);
  const calendarRead = useCalendars();
  const { writable, defaultId, failed } = calendarRead;
  // A forked day shows no copy styles of its own, but its copies follow the series.
  const seriesRead = usePromise(readSeries, [occurrence?.seriesId ?? "", occurrence?.date ?? ""], {
    execute: occurrence !== null,
  });
  const series = seriesRead.data?.ok ? seriesRead.data.data : undefined;
  const isLoading = calendarRead.isLoading || seriesRead.isLoading;
  const failure = failed ? describeError(failed) : undefined;
  // A group has no home: an omitted `calendarId` is not the default calendar. An old
  // linked group can still name its home, and a copy cannot go there.
  const group = isGroupEvent(event);
  // The copies of a group that repeats belong to the series, and a changed day can show none.
  const seriesCopies = group && occurrence !== null;
  const groupHome = seriesCopies ? series?.calendarId : event.calendarId;
  const home = group ? (typeof groupHome === "string" ? groupHome : null) : homeCalendarId(event, defaultId);
  const choices = copyTargets(writable).filter((c) => c.id !== home);
  const choiceIds = new Set(choices.map((c) => c.id));
  const shownIds = seriesCopies ? series?.mirrorCalendarIds : event.mirrorCalendarIds;
  const mirrorIds = Array.isArray(shownIds) ? shownIds : [];
  const knownMirrors = mirrorIds.filter((id) => choiceIds.has(id));
  // The picker cannot show these copies, so the op sends them back as they are.
  const hiddenMirrors = mirrorIds.filter((id) => !choiceIds.has(id));
  // The server pushes the copies of a day with the series map, so prefer it once it loads.
  const storedStyles = (series ? series.mirrorStyles : event.mirrorStyles) ?? {};
  // The server makes a group copy with no style "busy", so a group has no calendar default.
  const mirrorStyles = group
    ? { ...Object.fromEntries(mirrorIds.map((id) => [id, "busy" as const])), ...storedStyles }
    : storedStyles;
  const storedStyle = mirrorStyleChoice(knownMirrors, mirrorStyles);
  // A first group copy is busy too, and a group has no "Calendar default" item.
  const currentStyle = group && storedStyle === MIRROR_STYLE_DEFAULT ? "busy" : storedStyle;
  // A group that repeats shows the series copies, so it waits for the series row.
  const waitsForSeries = seriesCopies && !series;
  const seriesFailure = seriesRead.data && !seriesRead.data.ok ? describeError(seriesRead.data) : undefined;
  const showPicker = choices.length > 0 && !waitsForSeries;
  // Undefined until the user picks: the calendars load after the first render.
  const [picked, setPicked] = useState<string[] | undefined>(undefined);
  const [pickedStyle, setPickedStyle] = useState<string | undefined>(undefined);
  const shownMirrors = picked ?? knownMirrors;
  const style = pickedStyle ?? currentStyle;

  async function submit(submitted: CopiesFormValues) {
    // No picker: nothing to change.
    if (choices.length === 0 || waitsForSeries) {
      pop();
      return;
    }
    const values: CopiesFormValues = { mirrorIds: shownMirrors, mirrorStyle: style, ...submitted };
    // Nothing touched: close before the series check, which can refuse a day with its own copies.
    if (sameIdSet(values.mirrorIds ?? [], knownMirrors) && values.mirrorStyle === currentStyle) {
      pop();
      return;
    }
    // Only "all" leaves the occurrence; the server refuses `scope: "future"` here.
    // The copies of a group that repeats belong to the whole series (reassign#2079).
    const reach = occurrence && (group || values.scope === "all") ? "all" : "this";
    // A series-wide edit compares with the series as it is now: the first read is
    // for the display only, and the series can change while the form is open.
    let styles = mirrorStyles;
    if (occurrence && reach === "all") {
      const row = await readCopySeries(occurrence, mirrorIds);
      if (!row) return;
      styles = row.mirrorStyles ?? {};
    }
    // An untouched dropdown keeps the style that the copies have now. A picked style
    // wins, also when the series changed its style after the form opened.
    const styleChoice =
      pickedStyle === undefined && values.mirrorStyle === currentStyle
        ? mirrorStyleChoice(knownMirrors, styles)
        : values.mirrorStyle;
    // The same home on both sides, so the result never carries a `calendarId`.
    const cal = calendarEditFields(
      { mirrorIds: values.mirrorIds, mirrorStyle: styleChoice, calendarId: home ?? CALENDAR_NONE },
      { calendarId: home, mirrorIds: knownMirrors, hiddenMirrorIds: hiddenMirrors, mirrorStyles: styles },
    );
    const patch: Pick<UpdateOp, "mirrorCalendarIds" | "mirrorStyles"> = {};
    // The server accepts an id that is already on the event and checks only the added ones.
    if (cal.mirrorCalendarIds) patch.mirrorCalendarIds = [...cal.mirrorCalendarIds, ...hiddenMirrors];
    if (cal.mirrorStyles) patch.mirrorStyles = cal.mirrorStyles;
    // An omitted map keeps the stored group styles and makes a new copy "busy" on
    // the server, so a style that the user did not pick sends no map for a group.
    if (group && pickedStyle === undefined) delete patch.mirrorStyles;

    // The copy style belongs to the series: the server refuses `mirrorStyles` on an occurrence id.
    if (occurrence && reach === "this" && patch.mirrorStyles) {
      if (values.mirrorStyle !== undefined && values.mirrorStyle !== currentStyle) {
        await showToast({
          style: Toast.Style.Failure,
          title: "A copy style covers the whole series",
          message: "Set “Applies to” to “Every activity in the series”.",
        });
        return;
      }
      // The style did not change, only the copy set: the web also drops the map here.
      delete patch.mirrorStyles;
    }

    // Nothing changed: the server refuses an occurrence op with the same copy set.
    if (Object.keys(patch).length === 0) {
      pop();
      return;
    }
    if (await onSubmit({ op: "update", id: occurrenceTarget(event.id, reach).id, ...patch })) pop();
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={`Edit Copies of “${event.name || "activity"}”`}
      actions={
        <ActionPanel>
          {failed && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={calendarRead.revalidate} />}
          {seriesFailure && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={seriesRead.revalidate} />}
          <Action.SubmitForm title="Save Copies" icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      {!isLoading && choices.length === 0 && failure && (
        <Form.Description title={failure.title} text={failure.message ?? failed?.message ?? ""} />
      )}
      {!isLoading && choices.length === 0 && !failure && (
        <Form.Description text="Connect a calendar in Reassign. Then you can send a copy of this activity to it." />
      )}
      {waitsForSeries && seriesFailure && (
        <Form.Description title={seriesFailure.title} text={seriesFailure.message ?? ""} />
      )}
      {showPicker && (
        <Form.TagPicker
          id="mirrorIds"
          title={group ? "Block Time On" : "Mirror to"}
          value={shownMirrors}
          onChange={setPicked}
          info="Also send a one-way copy to these calendars."
        >
          {choices.map((calendar) => (
            <Form.TagPicker.Item
              key={calendar.id}
              value={calendar.id}
              title={calendarTitle(calendar)}
              icon={calendarIcon(calendar)}
            />
          ))}
        </Form.TagPicker>
      )}
      {showPicker && shownMirrors.length > 0 && (
        <Form.Dropdown
          id="mirrorStyle"
          title="Copies show"
          value={style}
          onChange={setPickedStyle}
          info={MIRROR_STYLE_INFO}
        >
          {currentStyle === MIRROR_STYLE_MIXED && <Form.Dropdown.Item value={MIRROR_STYLE_MIXED} title="Mixed" />}
          {!group && <Form.Dropdown.Item value={MIRROR_STYLE_DEFAULT} title="Calendar default" />}
          {Object.entries(MIRROR_STYLE_LABELS).map(([value, title]) => (
            <Form.Dropdown.Item key={value} value={value} title={title} />
          ))}
        </Form.Dropdown>
      )}
      {/* "This and all later activities" is absent: the server refuses a split of a read-only event. */}
      {occurrence && group && showPicker && (
        <Form.Description title="Applies to" text="The copies of a repeating group cover every day." />
      )}
      {occurrence && !group && choices.length > 0 && (
        <Form.Dropdown id="scope" title="Applies to" defaultValue="this">
          <Form.Dropdown.Item value="this" title="This activity only" />
          <Form.Dropdown.Item value="all" title="Every activity in the series" />
        </Form.Dropdown>
      )}
    </Form>
  );
}
