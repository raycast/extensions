import { Detail, Toast, environment, showInFinder, showToast } from "@raycast/api";
import { useEffect, useState } from "react";

import { summarize, tail } from "./lib/log";
import {
  elapsed,
  formatDuration,
  noticeParts,
  progressText,
  statusColor,
  statusLabel,
  writtenOutputs,
} from "./lib/present";
import { claimNotice, getRender, projectName, type Render } from "./lib/runner";
import { RenderActions } from "./render-actions";

const BAR = 24;

// A text progress bar, since Detail renders markdown.
function bar(frame: number, total: number) {
  const filled = Math.round((Math.min(frame, total) / total) * BAR);
  return `${"█".repeat(filled)}${"░".repeat(BAR - filled)}  ${Math.round((frame / total) * 100)}%`;
}

const intro: Record<Render["status"], string> = {
  running:
    "Rendering in the background. You can close Raycast, it keeps going. Open **Manage Renders** to check on it later.",
  done: "Finished.",
  failed: "The render failed. Here's what After Effects said:",
  stopped: "You stopped this render.",
  lost: "This render ended without saying how. The Mac may have restarted, or aerender was closed some other way.",
};

function notify(render: Render) {
  const output = writtenOutputs(render).at(-1);
  showToast({
    style: render.status === "done" ? Toast.Style.Success : Toast.Style.Failure,
    ...noticeParts(render),
    primaryAction: output ? { title: "Show in Finder", onAction: () => showInFinder(output) } : undefined,
  });
}

/** Live progress for one render. It reads the render's log, so it works whether Raycast was closed or not. */
export function RenderView({ id }: { id: string }) {
  const [render, setRender] = useState<Render | null>(() => getRender(environment.supportPath, id));
  const refresh = () => {
    const next = getRender(environment.supportPath, id);
    setRender(next);
    // It just ended while you were watching: say so here, and only here (see claimNotice).
    if (next && next.status !== "running" && next.status !== "stopped" && claimNotice(next)) notify(next);
  };

  useEffect(() => {
    if (render?.status !== "running") return;
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [render?.status]);

  if (!render) return <Detail markdown="This render isn't in the list anymore." />;

  const { current, comps, error } = summarize(render.log);
  const outputs = writtenOutputs(render);
  // The bar only means something while rendering or once it's done.
  const showBar = (render.status === "running" || render.status === "done") && current?.total;

  const markdown = [
    `# ${projectName(render)}`,
    intro[render.status],
    showBar && current?.total ? `\`${bar(current.frame, current.total)}\`` : "",
    render.status === "failed" ? `**${error ?? "aerender didn't say why. The log below may help."}**` : "",
    "```",
    tail(render.log) || "Waiting for aerender…",
    "```",
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle="Render Progress"
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={statusLabel[render.status]} color={statusColor[render.status]} />
          </Detail.Metadata.TagList>
          {current && render.status !== "failed" && <Detail.Metadata.Label title="Now" text={progressText(render)} />}
          {comps.length > 1 && (
            <Detail.Metadata.Label
              title="Comps"
              text={`${comps.filter((c) => c.finished).length} of ${comps.length} finished`}
            />
          )}
          <Detail.Metadata.Label title="Time" text={formatDuration(elapsed(render))} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Project" text={projectName(render)} />
          <Detail.Metadata.Label title="Rendering" text={render.comp ? `One comp: ${render.comp}` : "Render queue"} />
          <Detail.Metadata.Label title="After Effects" text={render.appName} />
          {outputs.map((path, i) => (
            <Detail.Metadata.Label key={path} title={i === 0 ? "Output" : ""} text={path.split("/").pop()} />
          ))}
          {render.exitCode !== null && render.exitCode !== 0 && (
            <Detail.Metadata.Label title="Exit code" text={String(render.exitCode)} />
          )}
        </Detail.Metadata>
      }
      actions={<RenderActions render={render} onChange={refresh} />}
    />
  );
}
