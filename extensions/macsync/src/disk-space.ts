import { showHUD } from "@raycast/api";
import { failure, macsync } from "./run";

interface Report {
  volumeFree?: number;
  items: { bytes: number; safety: string; paths: string[] }[];
}

function size(bytes: number): string {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value.toFixed(unit < 3 ? 0 : 1)} ${units[unit]}`;
}

export default async function Command() {
  try {
    await showHUD("Looking at what takes space…");
    const report = JSON.parse(await macsync("clean", "--json")) as Report;
    const removable = report.items.filter((item) => item.safety !== "info" && item.paths.length > 0);
    const total = removable.reduce((sum, item) => sum + item.bytes, 0);
    const safe = removable.filter((item) => item.safety === "safe").reduce((sum, item) => sum + item.bytes, 0);
    const free = report.volumeFree ? `${size(report.volumeFree)} free. ` : "";
    await showHUD(
      total === 0
        ? `${free}Nothing to free up`
        : `${free}${size(total)} you can free, ${size(safe)} of it safe to remove`,
    );
  } catch (e) {
    await showHUD(failure(e));
  }
}
