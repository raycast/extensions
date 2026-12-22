const MINUTES_PER_HOUR = 60;
export function formatHoursMinutes(minutes: number, minuteStyle: "auto" | "2-digit" = "auto"): string {
  if (minutes <= 0) return "0m";
  const roundedMinutes = Math.max(1, Math.round(minutes));
  const hours = Math.floor(roundedMinutes / MINUTES_PER_HOUR);
  const remainingMinutes = roundedMinutes % MINUTES_PER_HOUR;
  if (hours === 0) return `${remainingMinutes}m`;
  if (minuteStyle === "2-digit") return `${hours}h ${String(remainingMinutes).padStart(2, "0")}m`;
  return remainingMinutes === 0 ? `${hours}h` : `${hours}h ${remainingMinutes}m`;
}
