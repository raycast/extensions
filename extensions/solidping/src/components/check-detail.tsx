import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { checkTarget, displayStatus, formatDuration, formatPeriod, statusLabel } from "../lib/format";
import { checkStatusTag, getClient, statusColor } from "../lib/raycast";
import { Check, CheckResult } from "../lib/types";

const STATUS_EMOJI: Record<string, string> = {
  up: "🟢",
  down: "🔴",
  degraded: "🟠",
  warning: "🟡",
  timeout: "🔴",
  error: "🔴",
};

export function CheckDetail(props: { check: Check; url?: string }) {
  const { check, url } = props;
  const client = getClient();
  const {
    data: results,
    isLoading,
    revalidate,
  } = useCachedPromise((uid: string) => client.listResults(uid, 20), [check.uid], {
    failureToastOptions: { title: "Could not load results" },
  });

  const target = checkTarget(check);
  const status = displayStatus(check);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={check.name}
      markdown={buildMarkdown(check, target, results)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={checkStatusTag(check).value} color={statusColor(status)} />
          </Detail.Metadata.TagList>
          {check.statusChangedAt && (
            <Detail.Metadata.Label title="Since" text={new Date(check.statusChangedAt).toLocaleString()} />
          )}
          <Detail.Metadata.Label title="Type" text={check.type.toUpperCase()} />
          {target && <Detail.Metadata.Label title="Target" text={target} />}
          <Detail.Metadata.Label title="Interval" text={formatPeriod(check.period)} />
          <Detail.Metadata.Label title="Slug" text={check.slug} />
          {check.labels && Object.keys(check.labels).length > 0 && (
            <Detail.Metadata.TagList title="Labels">
              {Object.entries(check.labels).map(([k, v]) => (
                <Detail.Metadata.TagList.Item key={k} text={`${k}:${v}`} />
              ))}
            </Detail.Metadata.TagList>
          )}
          {url && (
            <>
              <Detail.Metadata.Separator />
              <Detail.Metadata.Link title="Dashboard" target={url} text="Open in SolidPing" />
            </>
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {url && <Action.OpenInBrowser title="Open in SolidPing" url={url} />}
          {url && (
            <Action.CopyToClipboard title="Copy Check URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
          )}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}

function buildMarkdown(check: Check, target: string, results: CheckResult[] | undefined): string {
  const lines = [`# ${check.name}`, ""];
  if (target) lines.push(`\`${target}\``, "");
  if (check.description) lines.push(check.description, "");
  lines.push(`**Status:** ${statusLabel(displayStatus(check))}`, "", "## Recent Results", "");
  if (!results) {
    lines.push("_Loading…_");
  } else if (results.length === 0) {
    lines.push("_No results yet._");
  } else {
    lines.push("| | Time | Response time | Region | Details |", "|---|---|---|---|---|");
    for (const r of results) {
      const s = r.status.toLowerCase();
      lines.push(
        `| ${STATUS_EMOJI[s] ?? "⚪️"} ${statusLabel(s)} | ${new Date(r.periodStart).toLocaleString()} | ${formatDuration(r.durationMs)} | ${r.region ?? ""} | ${escapeCell(resultDetails(r))} |`,
      );
    }
  }
  return lines.join("\n");
}

function resultDetails(result: CheckResult): string {
  const output = result.output ?? {};
  for (const key of ["error", "message", "reason"]) {
    const value = output[key];
    if (typeof value === "string" && value) return value;
  }
  const code = output["status_code"] ?? output["statusCode"];
  if (typeof code === "number") return `HTTP ${code}`;
  return "";
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ").slice(0, 120);
}
