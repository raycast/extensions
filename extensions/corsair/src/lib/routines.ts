import { Color, Icon, Image } from "@raycast/api";

import { appIcon, appName } from "./apps";
import type { Routine, RoutineRun } from "./corsair";
import { scheduleWords } from "./schedule";

export const isBuild = (r: Routine) => r.kind === "pending_build";
export const isSchedule = (r: Routine) => r.kind === "schedule";

/** The handle update_routine takes: the workflow for a trigger, else the routine's own id. */
export const routineHandle = (r: Routine) => r.workflow ?? r.workflow_id ?? r.id;

export function routineTitle(r: Routine): string {
  if (r.workflow_name) return r.workflow_name;
  if (isBuild(r) && r.prompt) return r.prompt.length > 80 ? `${r.prompt.slice(0, 80)}…` : r.prompt;
  return r.id;
}

/** `event_callback.message` reads as `message`; `issues.opened` as `issues opened`. */
function eventWords(event: string | undefined) {
  if (!event) return "an event";
  return event
    .replace(/^event_callback\./, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[._]/)
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function routineWhen(r: Routine): string {
  if (isBuild(r)) {
    if (r.needs?.length) return `Needs ${r.needs.map((n) => appName(n)).join(", ")} connected`;
    if (r.question) return r.question;
    if (r.status === "failed") return r.error ?? "The build failed";
    return "Corsair is building it";
  }
  if (isSchedule(r)) {
    if (r.at && !r.next_run_at) return `Ran once at ${r.at.replace("T", " ")}`;
    if (r.at) return `Once at ${r.at.replace("T", " ")}`;
    return scheduleWords(r.schedule, r.timezone);
  }
  const app = r.condition?.integration;
  return `When ${app ? `${appName(app)} sends` : "there's"} ${eventWords(r.condition?.event)}`;
}

export function routineIcon(r: Routine): Image.ImageLike {
  if (isBuild(r)) return { source: Icon.Hammer, tintColor: r.status === "failed" ? Color.Red : Color.Blue };
  if (isSchedule(r)) return { source: Icon.Clock, tintColor: Color.Purple };
  return appIcon(r.condition?.integration);
}

export function routineStatus(r: Routine): { value: string; color: Color } {
  if (isBuild(r)) {
    if (r.status === "failed") return { value: "Build failed", color: Color.Red };
    if (r.question || r.needs?.length) return { value: "Needs you", color: Color.Orange };
    if (r.status === "succeeded") return { value: "Built", color: Color.Green };
    return { value: "Building", color: Color.Blue };
  }
  if (r.suspended_reason) return { value: "Suspended", color: Color.Red };
  if (r.delivery === "manual" && r.status === "live") return { value: "Needs webhook", color: Color.Orange };
  if (r.status === "live" || r.status === "active") return { value: "Live", color: Color.Green };
  if (r.status === "paused") return { value: "Paused", color: Color.Yellow };
  return { value: r.status ? r.status[0].toUpperCase() + r.status.slice(1) : "Set up", color: Color.SecondaryText };
}

export function runIcon(run: RoutineRun): Image.ImageLike {
  switch (run.status) {
    case "completed":
    case "succeeded":
    case "success":
      return { source: Icon.CheckCircle, tintColor: Color.Green };
    case "failed":
    case "error":
      return { source: Icon.XMarkCircle, tintColor: Color.Red };
    case "running":
    case "queued":
    case "pending":
      return { source: Icon.CircleProgress50, tintColor: Color.Blue };
    case "waiting":
    case "awaiting_approval":
      return { source: Icon.Pause, tintColor: Color.Orange };
    default:
      return Icon.Circle;
  }
}
