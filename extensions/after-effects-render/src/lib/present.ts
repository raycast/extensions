import { existsSync } from "node:fs";
import { Color, Icon, type Image } from "@raycast/api";

import { summarize } from "./log";
import { projectName, type Render, type RenderStatus } from "./runner";

export const statusLabel: Record<RenderStatus, string> = {
  running: "Rendering",
  done: "Done",
  failed: "Failed",
  stopped: "Stopped",
  lost: "Interrupted",
};

export const statusColor: Record<RenderStatus, Color> = {
  running: Color.Blue,
  done: Color.Green,
  failed: Color.Red,
  stopped: Color.SecondaryText,
  lost: Color.Orange,
};

export const statusIcon = (status: RenderStatus): Image.ImageLike => ({
  source: {
    running: Icon.CircleProgress50,
    done: Icon.CheckCircle,
    failed: Icon.XMarkCircle,
    stopped: Icon.MinusCircle,
    lost: Icon.QuestionMarkCircle,
  }[status],
  tintColor: statusColor[status],
});

export function formatDuration(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

export const elapsed = (render: Render) => (render.endedAt ?? Date.now()) - render.startedAt;

/** "Main Comp · frame 150 of 300" */
export function progressText(render: Render) {
  const { current, comps, error } = summarize(render.log);
  if (render.status === "failed" && error) return error;
  if (!current)
    return render.status === "running" ? `Starting aerender${render.comp ? ` for ${render.comp}` : ""}` : "";
  const name = current.name || render.comp || "Render queue";
  const position = comps.length > 1 ? ` (${comps.indexOf(current) + 1} of ${comps.length})` : "";
  const frames = current.total ? `frame ${current.frame} of ${current.total}` : `frame ${current.frame}`;
  return `${name}${position} · ${frames}`;
}

/** A short title and the render's name, for a toast that also has a button and would cut a long title. */
export function noticeParts(render: Render): { title: string; message: string } {
  const message = render.comp ?? projectName(render);
  if (render.status === "done") return { title: `Rendered in ${formatDuration(elapsed(render))}`, message };
  if (render.status === "failed") return { title: "Render failed", message: summarize(render.log).error ?? message };
  if (render.status === "lost") return { title: "Render interrupted", message };
  return { title: "Render stopped", message };
}

/** What to say when a render ends: "Comp 1 rendered" or "Comp 1 failed: File Not Found /x.mov". */
export function noticeText(render: Render) {
  const name = render.comp ?? projectName(render);
  if (render.status === "done") return `${name} rendered in ${formatDuration(elapsed(render))}`;
  if (render.status === "failed") {
    const { error } = summarize(render.log);
    return error ? `${name} failed: ${error}` : `${name} failed`;
  }
  if (render.status === "lost") return `${name} was interrupted`;
  return `${name} stopped`;
}

/** Where the renders went, from aerender's "Output To" lines. */
export function outputPaths(render: Render) {
  return summarize(render.log).comps.flatMap((c) => c.outputs);
}

/** Output files that were actually written. A failed render lists its output but never writes it. */
export function writtenOutputs(render: Render) {
  return outputPaths(render).filter((path) => existsSync(path));
}
