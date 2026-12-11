import { Widget } from "@raycast/api";
import { CardActions, emptyText, SetUpActions } from "../lib/actions";
import { formatHijri, toHijri } from "../lib/hijri";
import { ACCENT, URGENT } from "../lib/icons";
import { civilDay, formatTime, minutesUntil } from "../lib/prayers";
import { usePrayers } from "../lib/use-prayers";

/** A live countdown to the next prayer. The bar fills from the previous prayer to the next. */
export default function NextPrayer() {
  const { prefs, place, now, current, isLoading, error } = usePrayers();

  if (!current || !place) {
    return (
      <Widget.Timer isLoading={isLoading} title="Next prayer" actions={error ? <SetUpActions /> : undefined}>
        <Widget.EmptyState {...emptyText(error, prefs.city)} />
      </Widget.Timer>
    );
  }

  const { previous, next } = current;
  const hijri = toHijri(civilDay(now, place.timeZone), parseInt(prefs.hijriAdjustment || "0", 10));
  const closing = minutesUntil(next.time, now) <= 10;

  return (
    <Widget.Timer
      isLoading={false}
      title={next.name}
      subtitle={`${formatTime(next.time, place.timeZone)} · ${formatHijri(hijri, false)}`}
      endsAt={next.time}
      duration={next.time.getTime() - previous.time.getTime()}
      color={closing ? URGENT : ACCENT}
      actions={<CardActions />}
    />
  );
}
