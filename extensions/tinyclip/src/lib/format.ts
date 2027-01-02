export function formatBytes(bytes: number): string {
  const megabytes = bytes / 1_000_000;
  if (megabytes >= 1000) return `${round(megabytes / 1000)} GB`;
  return `${megabytes >= 10 ? Math.round(megabytes) : round(megabytes)} MB`;
}

export function formatDuration(seconds: number): string {
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const padded = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${padded}` : `${minutes}:${padded}`;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
