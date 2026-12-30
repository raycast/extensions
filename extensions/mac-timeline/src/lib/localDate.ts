/** The instant of a local wall-clock time. Undefined if there is none, or two because the clock was set back. */
export function localDate(year: number, month: number, day: number, hour: number, minute: number): Date | undefined {
  const wall = Date.UTC(year, month, day, hour, minute);
  // The UTC offsets a day before and a day after cover both sides of a clock change in between.
  const instants = [-1, 1]
    .map((side) => wall + new Date(wall + side * 86_400_000).getTimezoneOffset() * 60_000)
    .filter((instant) => {
      const date = new Date(instant);
      return (
        date.getFullYear() === year &&
        date.getMonth() === month &&
        date.getDate() === day &&
        date.getHours() === hour &&
        date.getMinutes() === minute
      );
    });
  return new Set(instants).size === 1 ? new Date(instants[0]) : undefined;
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
