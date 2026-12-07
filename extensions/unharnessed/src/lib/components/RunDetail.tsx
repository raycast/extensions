import { Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { isAttentionStatus, markSeen } from "@/lib/attention";
import { RunActions } from "@/lib/components/RunActions";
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
import { useRun } from "@/lib/hooks";
import { modelName, readModelCatalog } from "@/lib/models";
import { displayPath } from "@/lib/platform";
import type { RunView } from "@/lib/runs/types";

function fence(text: string): string {
  return "```\n" + text.replace(/```/g, "ˋˋˋ") + "\n```";
}

function markdown(run: RunView): string {
  const parts = [`# ${KIND_LABEL[run.meta.kind]}`, run.meta.objective];
  const reason = runReason(run);
  if (reason) parts.push(`## ${run.status === "blocked" ? "Why it stopped" : "What went wrong"}`, fence(reason));
  if (run.meta.gates?.length) parts.push("## Gates", fence(run.meta.gates.join("\n")));
  const last = run.state?.lastAssistantText;
  if (last) parts.push("## Last message", last);
  else if (run.isActive) parts.push("_Waiting for the first answer…_");
  if (run.stderrTail && run.status !== "failed") parts.push("## Error log (end)", fence(run.stderrTail));
  if (!run.meta.supervised) {
    parts.push(
      "> This run was started without the supervisor, so its exit code is unknown and its log keeps every streaming event.",
    );
  }
  return parts.join("\n\n");
}

export function RunDetailView({ run, onChange }: { run: RunView; onChange: () => void }) {
  const goal = run.goal;
  const tokens = runTokens(run);
  const { data: catalog } = usePromise(readModelCatalog, []);
  const model = run.state?.model ?? run.meta.model;
  const budget = goal?.tokenBudget ?? run.meta.tokenBudget;
  const seen = !run.isActive && isAttentionStatus(run.status);
  useEffect(() => {
    if (seen) markSeen([run.meta.id]).catch(() => undefined);
  }, [seen, run.meta.id]);
  return (
    <Detail
      markdown={markdown(run)}
      navigationTitle={`${KIND_LABEL[run.meta.kind]} · ${STATUS_LABEL[run.status]}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={STATUS_LABEL[run.status]} color={statusColor(run.status)} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Project" text={displayPath(run.meta.cwd)} />
          <Detail.Metadata.Label title="Started" text={run.startedAt.toLocaleString()} />
          <Detail.Metadata.Label title="Duration" text={formatDuration(runDuration(run))} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label
            title="Tokens"
            text={budget ? `${formatTokens(tokens)} / ${formatTokens(budget)}` : formatTokens(tokens)}
          />
          <Detail.Metadata.Label title="Cost" text={formatCost(run.state?.usage.cost)} />
          {model && <Detail.Metadata.Label title="Model" text={catalog ? modelName(model, catalog) : model} />}
          {goal?.status && <Detail.Metadata.Label title="Goal State" text={goal.status} />}
          {goal?.continuationsUsed !== undefined && (
            <Detail.Metadata.Label title="Continuations" text={String(goal.continuationsUsed)} />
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
          <Detail.Metadata.Label title="Run" text={run.meta.id} />
        </Detail.Metadata>
      }
      actions={<RunActions run={run} onChange={onChange} />}
    />
  );
}

/** A run detail that loads the run itself and refreshes while it is active. */
export function RunDetail({ runId }: { runId: string }) {
  const { data, isLoading, revalidate } = useRun(runId);
  if (!data) return <Detail isLoading={isLoading} markdown={isLoading ? "" : "This run no longer exists."} />;
  return <RunDetailView run={data} onChange={revalidate} />;
}
