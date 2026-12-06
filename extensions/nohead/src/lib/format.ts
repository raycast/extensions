// As the Nohead web app writes dates: a medium date, a short time, in the
// person's locale.
const moment = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
})
const calendarDay = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeZone: "UTC",
})

/** "Nov 9, 2026, 14:10": a timestamp, in the person's time. */
export function dateTime(iso: string): string {
  return moment.format(new Date(iso))
}

/**
 * A date field's value: a calendar date as written ("Dec 17, 2026"), never
 * a day off; a moment in the field's time zone where it has one, else the
 * person's. Anything else as it is.
 */
export function dateValue(value: string, timeZone?: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value))
    return calendarDay.format(new Date(`${value}T00:00:00Z`))
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  if (!timeZone) return moment.format(date)
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(date)
  } catch {
    // A time zone this runtime doesn't know.
    return moment.format(date)
  }
}

// Thousands grouped from five digits, so a year reads 2026; every stored
// digit kept, as a field says nothing of rounding.
const number = new Intl.NumberFormat(undefined, {
  useGrouping: "min2",
  maximumFractionDigits: 20,
})

/** "95,000", "2026", "3.14159": a number field's value. */
export function numberValue(value: number): string {
  return number.format(value)
}
