import type { Task } from "./client";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const suffixes = ["B", "KB", "MB", "GB", "TB", "PB"];
export function formatSize(bytes: number) {
  const index = Math.min(
    suffixes.length - 1,
    Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)),
  );
  return number.format(bytes / 1024 ** index) + " " + suffixes[index];
}

export function percentage(task: Task) {
  if (task.status === "done") return "100%";
  if (!task.size || task.downloaded === undefined) return undefined;
  // Rounding a transfer to 100% before Gopeed finishes is misleading.
  return Math.min(99, Math.floor((task.downloaded * 100) / task.size)) + "%";
}

export function speed(task: Task) {
  return task.status === "running" && task.speed !== undefined
    ? formatSize(task.speed) + "/s"
    : undefined;
}

export function transferSize(task: Task) {
  if (task.status === "done")
    return task.size ? formatSize(task.size) : undefined;
  if (task.downloaded === undefined)
    return task.size ? formatSize(task.size) : undefined;
  return (
    formatSize(task.downloaded) +
    (task.size ? " / " + formatSize(task.size) : "")
  );
}

export function control(task: Task) {
  switch (task.status) {
    case "running":
    case "wait":
      return "pause";
    case "pause":
    case "ready":
    case "error":
      return "continue";
    default:
      return undefined;
  }
}
