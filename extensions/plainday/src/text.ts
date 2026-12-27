/** `s` cut to at most `max` characters, ending in "…" when it was longer. */
export function ellipsize(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * `d.toLocaleDateString(undefined, options)`, or `toLocaleTimeString` for time-only options, with
 * the formatter kept for the next call. Those methods build a new formatter every time, about
 * 25 µs, and the month view formats a few hundred dates in each render (RAY-46).
 */
export function formatDate(d: Date, options: Intl.DateTimeFormatOptions): string {
  const key = JSON.stringify(options);
  let f = formatters.get(key);
  if (!f) formatters.set(key, (f = new Intl.DateTimeFormat(undefined, options)));
  return f.format(d);
}

const SHORT_DATE: Intl.DateTimeFormatOptions = { month: "numeric", day: "numeric" };

/**
 * The days a timed event covers, as short dates: "9/10–9/12". An end at exactly midnight
 * belongs to the day before, the last day the event is listed on.
 */
export function dateSpan(start: Date, end: Date): string {
  const atMidnight = end.getTime() === new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
  const last = atMidnight && end > start ? new Date(end.getTime() - 1) : end;
  return `${formatDate(start, SHORT_DATE)}–${formatDate(last, SHORT_DATE)}`;
}
