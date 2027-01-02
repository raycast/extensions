/**
 * An item's title in the calendar dropdown by the search bar. The closed dropdown shows the chosen
 * item's title, so the chosen one also names the month you're on ("Weekdays · Oct 2026") and
 * follows it as you move between months; the others keep their plain names (RAY-32).
 */
export function scopeItemTitle(title: string, chosen: boolean, month: string): string {
  return chosen && month ? `${title} · ${month}` : title;
}
