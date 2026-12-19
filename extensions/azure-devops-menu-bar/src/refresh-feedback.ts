import { showHUD, showToast, Toast } from "@raycast/api";
import type { EventKind } from "./config.ts";
import type { Result } from "./monitor.ts";

const eventNames: Record<EventKind, string> = {
  direct: "direct review",
  group: "group review",
  approval: "approval",
  permission: "authorization",
  intervention: "intervention",
  cancellation: "cancellation request",
  failed: "failure",
  succeeded: "success",
  canceled: "canceled run",
};

export async function notify(events: NonNullable<Result["events"]>, mode: "view" | "menu" | "background") {
  const counts = new Map<EventKind, number>();
  for (const event of events) counts.set(event.kind, (counts.get(event.kind) ?? 0) + 1);
  const summary = [...counts]
    .map(([kind, count]) => {
      const details = events
        .filter((event) => event.kind === kind)
        .map((event) => event.detail)
        .filter(Boolean);
      return `${count} ${eventNames[kind]}${details.length ? `: ${details.join("; ")}` : ""}`;
    })
    .join(", ");
  if (mode === "view") {
    await showToast({ style: Toast.Style.Success, title: "Azure DevOps", message: summary });
  } else {
    await showHUD(`Azure DevOps: ${summary}`);
  }
}
