import { Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef } from "react";
import { isAttentionStatus, markSeen } from "@/lib/attention";
import { RunActions, showTranscript } from "@/lib/components/RunActions";
import { thinkingLabel } from "@/lib/components/ThinkingDropdown";
import {
  KIND_LABEL,
  STATUS_LABEL,
  formatCost,
  formatDuration,
  formatTokens,
  runDuration,
  runReason,
  runTokens,
  statusColor,
} from "@/lib/format";
import { useRun, useRunActivity } from "@/lib/hooks";
import { modelName, readModelCatalog } from "@/lib/models";
import { displayPath } from "@/lib/platform";
import type { RunActivity, ToolStep } from "@/lib/runs/activity";
import type { RunView } from "@/lib/runs/types";

function fence(text: string): string {
  return "```\n" + text.replace(/```/g, "ˋˋˋ") + "\n```";
}

function code(text: string): string {
  return "`" + text.replace(/`/g, "ˋ") + "`";
}

function quote(text: string): string {
  // Clipped text may open a code fence it never closes: neutralize fences as in `fence`.
  return text
    .replace(/```/g, "ˋˋˋ")
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join("\n");
}

function hasActivity(activity: RunActivity | undefined): boolean {
  return Boolean(activity?.currentTool || activity?.latestThinking || activity?.recentSteps.length);
}

function nowSection(activity: RunActivity, now: number): string {
  const tool = activity.currentTool;
  if (!tool) {
    const since = activity.lastEventAt
      ? ` · last event ${formatDuration(now - activity.lastEventAt.getTime())} ago`
      : "";
    return `**Thinking**${since}`;
  }
  const since = tool.startedAt
    ? ` for ${formatDuration(now - tool.startedAt.getTime())} (since ${tool.startedAt.toLocaleTimeString()})`
    : "";
  const line = `**Running ${code(tool.name)}**${since}`;
  return tool.summary ? `${line}\n\n${fence(tool.summary)}` : line;
}

function stepLine(step: ToolStep): string {
  const mark = step.failed ? "✗" : "✓";
  const duration = step.durationMs !== null ? ` · ${formatDuration(step.durationMs)}` : "";
  const summary = step.summary ? ` — ${code(step.summary)}` : "";
  return `- ${mark} ${code(step.name)}${duration}${summary}`;
}

function markdown(run: RunView, activity: RunActivity | undefined, now: number): string {
  const parts = [`# ${KIND_LABEL[run.meta.kind]}`, run.meta.objective];
  const reason = runReason(run);
  if (run.completedLater) {
    parts.push(
      "> This run stopped before its goal was done. The goal was completed afterwards in the same session, outside this run.",
    );
  }
  if (reason) parts.push(`## ${run.status === "blocked" ? "Why it stopped" : "What went wrong"}`, fence(reason));
  if (run.meta.gates?.length) parts.push("## Gates", fence(run.meta.gates.join("\n")));
  if (run.isActive && activity && hasActivity(activity)) {
    parts.push("## Now", nowSection(activity, now));
    if (activity.latestThinking) parts.push("## Latest thinking", quote(activity.latestThinking));
  }
  const last = run.state?.lastAssistantText;
  if (last) parts.push("## Last message", last);
  else if (run.isActive && !hasActivity(activity)) parts.push("_Waiting for the first answer…_");
  if (activity?.recentSteps.length) parts.push("## Recent steps", activity.recentSteps.map(stepLine).join("\n"));
  if (run.stderrTail && run.status !== "failed") parts.push("## Error log (end)", fence(run.stderrTail));
  if (!run.meta.supervised) {
    parts.push(
      "> This run was started without the supervisor, so its exit code is unknown and its log keeps every streaming event.",
    );
  }
  return parts.join("\n\n");
}

interface ViewProps {
  run: RunView;
  onChange: () => void;
  /** The command's root view, where Raycast already shows the command title. */
  isRoot?: boolean;
}

export function RunDetailView({ run, onChange, isRoot }: ViewProps) {
  const goal = run.goal;
  const tokens = runTokens(run);
  const { data: catalog } = usePromise(readModelCatalog, []);
  const { data: activity, revalidate: revalidateActivity } = useRunActivity(run.dir, run.isActive);
  // Refresh reloads both the run record and its activity.
  const refresh = useCallback(() => {
    onChange();
    revalidateActivity();
  }, [onChange, revalidateActivity]);
  const now = Date.now();
  const model = run.state?.model ?? run.meta.model;
  const budget = goal?.tokenBudget ?? run.meta.tokenBudget;
  const seen = !run.isActive && isAttentionStatus(run.status);
  useEffect(() => {
    if (seen) markSeen([run.meta.id]).catch(() => undefined);
  }, [seen, run.meta.id]);
  return (
    <Detail
      markdown={markdown(run, activity, now)}
      navigationTitle={isRoot ? undefined : `${KIND_LABEL[run.meta.kind]} · ${STATUS_LABEL[run.status]}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={STATUS_LABEL[run.status]} color={statusColor(run.status)} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Project" text={displayPath(run.meta.cwd)} />
          <Detail.Metadata.Label title="Started" text={run.startedAt.toLocaleString()} />
          <Detail.Metadata.Label title="Duration" text={formatDuration(runDuration(run, now))} />
          {run.isActive && activity?.lastEventAt && (
            <Detail.Metadata.Label
              title="Last Activity"
              text={`${formatDuration(now - activity.lastEventAt.getTime())} ago`}
            />
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label
            title="Tokens"
            text={budget ? `${formatTokens(tokens)} / ${formatTokens(budget)}` : formatTokens(tokens)}
          />
          <Detail.Metadata.Label title="Cost" text={formatCost(run.state?.usage.cost)} />
          {model && <Detail.Metadata.Label title="Model" text={catalog ? modelName(model, catalog) : model} />}
          <Detail.Metadata.Label title="Reasoning Effort" text={thinkingLabel(run.meta.thinking)} />
          {goal?.status && <Detail.Metadata.Label title="Goal State" text={goal.status} />}
          {goal?.continuationsUsed !== undefined && (
            <Detail.Metadata.Label title="Continuations" text={String(goal.continuationsUsed)} />
          )}
          {Boolean(run.state?.assistantMessages) && (
            <Detail.Metadata.Label title="Assistant Turns" text={String(run.state?.assistantMessages)} />
          )}
          {Boolean(run.state?.compactions) && (
            <Detail.Metadata.Label title="Compactions" text={String(run.state?.compactions)} />
          )}
          {run.state?.exit && (
            <Detail.Metadata.Label
              title="Exit"
              text={run.state.exit.signal ? `signal ${run.state.exit.signal}` : `code ${run.state.exit.code ?? "?"}`}
            />
          )}
          {run.state?.sessionId && <Detail.Metadata.Label title="Session" text={run.state.sessionId} />}
          {run.meta.continues && (
            <Detail.Metadata.Label
              title="Continues"
              text={`${run.meta.continues.runId ?? "saved session"}${run.meta.continues.auto ? ` · auto-continue ${run.meta.continues.attempt}` : ""}`}
            />
          )}
          {run.completedLater && (
            <Detail.Metadata.Label title="Completed Later" text={run.completedLater.toLocaleString()} />
          )}
          {run.continuedBy && (
            <Detail.Metadata.Label
              title="Continued By"
              text={`${run.continuedBy.runId ?? "starting…"}${run.continuedBy.auto ? " · auto-continue" : ""}`}
            />
          )}
          <Detail.Metadata.Label title="Run" text={run.meta.id} />
        </Detail.Metadata>
      }
      actions={<RunActions run={run} onChange={refresh} />}
    />
  );
}

/** A run detail that loads the run itself and refreshes while it is active. */
interface Props {
  runId: string;
  isRoot?: boolean;
  /** Export and open the run's transcript once it has loaded, for a widget that can't run the export itself. */
  openTranscript?: boolean;
}

export function RunDetail({ runId, isRoot, openTranscript }: Props) {
  const { data, isLoading, revalidate } = useRun(runId);
  const exported = useRef(false);
  useEffect(() => {
    if (!openTranscript || !data || exported.current) return;
    exported.current = true;
    showTranscript(data).catch(() => undefined);
  }, [openTranscript, data]);
  if (!data) return <Detail isLoading={isLoading} markdown={isLoading ? "" : "This run no longer exists."} />;
  return <RunDetailView run={data} onChange={revalidate} isRoot={isRoot} />;
}
