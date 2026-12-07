const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A five-field cron in words where it reads simply; otherwise the cron itself. */
export function scheduleWords(cron: string | undefined, zone?: string): string {
  if (!cron) return "On a schedule";
  const [min, hour, dom, mon, dow] = cron.trim().split(/\s+/);
  if (dom !== "*" || mon !== "*") return cron;
  const step = (f: string) => (f === "*" ? 1 : /^\*\/\d+$/.test(f) ? Number(f.slice(2)) : null);
  if (dow === "*" && hour === "*" && step(min)) return `Every ${step(min) === 1 ? "minute" : `${step(min)} minutes`}`;
  if (dow === "*" && min === "0" && step(hour)) return `Every ${step(hour) === 1 ? "hour" : `${step(hour)} hours`}`;
  if (!/^\d+$/.test(min) || !/^\d+$/.test(hour)) return cron;
  const at = `at ${hour.padStart(2, "0")}:${min.padStart(2, "0")}${zone ? ` ${zone}` : ""}`;
  if (dow === "*") return `Every day ${at}`;
  if (dow === "1-5") return `Weekdays ${at}`;
  if (dow === "0,6" || dow === "6,0") return `Weekends ${at}`;
  if (!/^[0-7](,[0-7])*$/.test(dow)) return cron;
  return `Every ${dow
    .split(",")
    .map((d) => DAYS[Number(d)])
    .join(", ")} ${at}`;
}
