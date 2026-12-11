import { Widget } from "@raycast/api";
import { CardActions, emptyText, SetUpActions } from "../lib/actions";
import { formatHijri, toHijri } from "../lib/hijri";
import { ACCENT, URGENT } from "../lib/icons";
import { civilDay, formatTime, minutesUntil } from "../lib/prayers";
import { usePrayers } from "../lib/use-prayers";

/** A live countdown to the next prayer. The bar fills from the previous prayer to the next. */
export default function NextPrayer() {
  const { prefs, place, now, current, isLoading, error } = usePrayers();

  // Raycast shows the empty state while there's no endsAt, so it covers loading and errors.
  const ready = current && place ? current : undefined;
  const next = ready?.next;
  const hijri = place ? toHijri(civilDay(now, place.timeZone), parseInt(prefs.hijriAdjustment || "0", 10)) : undefined;
  const closing = next ? minutesUntil(next.time, now) <= 10 : false;

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={next?.name ?? "Next prayer"}
      subtitle={next && hijri ? `${formatTime(next.time, place?.timeZone)} · ${formatHijri(hijri, false)}` : undefined}
      endsAt={next?.time}
      duration={ready ? ready.next.time.getTime() - ready.previous.time.getTime() : undefined}
      color={closing ? URGENT : ACCENT}
      actions={ready ? <CardActions /> : error ? <SetUpActions /> : undefined}
    >
      <Widget.EmptyState {...emptyText(error, prefs.city)} />
    </Widget.Timer>
  );
}
