/**
 * Formats a firmware uptime such as "01d 25h 07m 44s" as "1d 1h 7m".
 * The firmware can count the hours from the start and not from the last full day.
 */
export function formatUptime(uptime: string): string {
  const match = /^(\d+)d (\d+)h (\d+)m \d+s$/.exec(uptime);
  if (!match) return uptime;
  const [days, hours, minutes] = match.slice(1).map(Number);
  if (hours >= 24 && Math.floor(hours / 24) !== days) return uptime;
  return [days > 0 && `${days}d`, (days > 0 || hours > 0) && `${hours % 24}h`, `${minutes}m`].filter(Boolean).join(" ");
}
