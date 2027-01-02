import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { DASHBOARD_URL, useApi } from "./api";
import { ErrorActions, errorTitle } from "./error-actions";
import { num } from "./format";

interface CallerAccount {
  data: {
    email?: string | null;
    auth: string;
    metered: boolean;
    credits: number;
    callsLeft: number;
    creditsPerCall: number;
    usage: {
      totalCalls: number;
      totalCredits: number;
      byTool: Array<{ tool: string; calls: number; credits: number }>;
    };
  };
  meta: { generatedAt: string };
}

function buildMarkdown(account: CallerAccount["data"]): string {
  const lines = [`# ${num(account.credits)} credits`, "", `About **${num(account.callsLeft)}** standard calls left.`];
  const tools = [...account.usage.byTool].sort((a, b) => b.credits - a.credits);
  if (tools.length) {
    lines.push(
      "",
      "## Usage by Tool",
      "| Tool | Calls | Credits |",
      "| --- | ---: | ---: |",
      ...tools.map((t) => `| ${t.tool} | ${num(t.calls)} | ${num(t.credits)} |`),
    );
  }
  return lines.join("\n");
}

export default function Command() {
  const { data, isLoading, error, revalidate } = useApi<CallerAccount>("/api/v1/me");
  const account = data?.data;

  if (error && !account) {
    return (
      <Detail
        markdown={`# ${errorTitle(error, "Could not load your balance")}\n\n${error.message}`}
        actions={<ErrorActions error={error} onRetry={revalidate} />}
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      markdown={account ? buildMarkdown(account) : ""}
      metadata={
        account ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Credits" text={num(account.credits)} />
            <Detail.Metadata.Label title="Calls Left" text={num(account.callsLeft)} />
            <Detail.Metadata.Label title="Credits per Call" text={num(account.creditsPerCall)} />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Total Calls" text={num(account.usage.totalCalls)} />
            <Detail.Metadata.Label title="Total Credits Used" text={num(account.usage.totalCredits)} />
            {account.email && <Detail.Metadata.Label title="Account" text={account.email} />}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Dashboard" url={DASHBOARD_URL} />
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
