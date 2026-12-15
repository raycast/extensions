export const SLOT_MINUTES = 15;

export const TIME_SLOTS: string[] = Array.from({ length: (24 * 60) / SLOT_MINUTES }, (_, index) => {
  const minutes = index * SLOT_MINUTES;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

/** The first slot at least `leadMinutes` from now, and the day it falls on. */
export function nextSlot(now: Date = new Date(), leadMinutes = SLOT_MINUTES): { date: Date; time: string } {
  const next = new Date(now.getTime() + leadMinutes * 60_000);
  const rounded = Math.ceil((next.getHours() * 60 + next.getMinutes() + next.getSeconds() / 60) / SLOT_MINUTES);
  const slotMinutes = rounded * SLOT_MINUTES;
  const day = new Date(next.getFullYear(), next.getMonth(), next.getDate());
  if (slotMinutes >= 24 * 60) {
    day.setDate(day.getDate() + 1);
    return { date: day, time: TIME_SLOTS[0] };
  }
  return { date: day, time: TIME_SLOTS[slotMinutes / SLOT_MINUTES] };
}

/** Local date from the date picker plus a local "HH:MM" from the time dropdown. */
export function combineDateAndTime(date: Date, time: string): Date {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes, 0, 0);
}
