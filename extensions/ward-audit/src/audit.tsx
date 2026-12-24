import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { useExec } from "@raycast/utils";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { useMemo, useState } from "react";

interface AuditResult {
  version: string;
  days: number;
  sessions: number;
  actions: { claude_code: number; codex: number };
  counts: {
    secret_files: number;
    secrets_in_context: number;
    destructive: number;
    network: number;
  };
  hosts: number;
}

function findWardBinary(): string {
  const candidates = [
    join(homedir(), ".local", "bin", "ward"),
    join(homedir(), ".cargo", "bin", "ward"),
    "/opt/homebrew/bin/ward",
    "/usr/local/bin/ward",
    "ward",
  ];
  for (const candidate of candidates) {
    if (candidate === "ward" || existsSync(candidate)) {
      return candidate;
    }
  }
  return "ward";
}

function formatErrorMessage(error: Error): string {
  const code = (error as NodeJS.ErrnoException).code;
  const message = error.message.trim();
  if (code === "ENOENT" || message.includes("ENOENT")) {
    return "ward CLI not found. Install via: brew install whereisdw/ward/ward or cargo install ward-audit";
  }
  return message || "Failed to run ward audit.";
}

export default function AuditCommand() {
  const [days, setDays] = useState<string>("7");
  const bin = useMemo(() => findWardBinary(), []);

  const { isLoading, data, error, revalidate } = useExec<AuditResult>(bin, ["audit", "--days", days, "--json"], {
    parseOutput: ({ stdout, stderr, error: execError, exitCode }) => {
      if (execError) {
        throw execError;
      }
      if (exitCode && exitCode !== 0) {
        throw new Error(stderr.trim() || `ward exited with code ${exitCode}`);
      }
      return JSON.parse(stdout) as AuditResult;
    },
    execute: true,
    keepPreviousData: false,
  });

  const totalActions = data ? data.actions.claude_code + data.actions.codex : 0;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter ward audit metrics..."
      searchBarAccessory={
        <List.Dropdown tooltip="Audit Time Window" value={days} onChange={setDays}>
          <List.Dropdown.Item title="Last 7 Days" value="7" />
          <List.Dropdown.Item title="Last 30 Days" value="30" />
          <List.Dropdown.Item title="Last 90 Days" value="90" />
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Run Ward Audit"
          description={formatErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action title="Retry Audit" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action.CopyToClipboard
                title="Copy Homebrew Install Command"
                content="brew install whereisdw/ward/ward"
              />
              <Action.OpenInBrowser title="Open Ward on GitHub" url="https://github.com/whereisdw/ward" />
            </ActionPanel>
          }
        />
      ) : data ? (
        <List.Section
          title={`ward v${data.version} · Last ${data.days} Days`}
          subtitle={`${data.sessions.toLocaleString()} sessions · ${totalActions.toLocaleString()} actions (Read-only)`}
        >
          <List.Item
            icon={{
              source: data.counts.secret_files > 0 ? Icon.Warning : Icon.CheckCircle,
              tintColor: data.counts.secret_files > 0 ? Color.Red : Color.Green,
            }}
            title="Secret File References"
            subtitle="SSH keys, .env, cloud credentials, keychain"
            accessories={[{ text: data.counts.secret_files.toLocaleString() }]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Full CLI Command" content={`ward audit --days ${days}`} />
                <Action
                  title="Refresh Audit"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
                <Action.OpenInBrowser title="Open Ward on GitHub" url="https://github.com/whereisdw/ward" />
              </ActionPanel>
            }
          />
          <List.Item
            icon={{
              source: data.counts.secrets_in_context > 0 ? Icon.XMarkCircle : Icon.CheckCircle,
              tintColor: data.counts.secrets_in_context > 0 ? Color.Red : Color.Green,
            }}
            title="Live-Looking Secrets Sent to Model"
            subtitle="API keys / private keys in tool input or output"
            accessories={[{ text: data.counts.secrets_in_context.toLocaleString() }]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Full CLI Command" content={`ward audit --days ${days}`} />
                <Action
                  title="Refresh Audit"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
                <Action.OpenInBrowser title="Open Ward on GitHub" url="https://github.com/whereisdw/ward" />
              </ActionPanel>
            }
          />
          <List.Item
            icon={{
              source: data.counts.destructive > 0 ? Icon.ExclamationMark : Icon.CheckCircle,
              tintColor: data.counts.destructive > 0 ? Color.Orange : Color.Green,
            }}
            title="Destructive Commands"
            subtitle="rm -rf, git reset --hard, force push, DROP TABLE"
            accessories={[{ text: data.counts.destructive.toLocaleString() }]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Full CLI Command" content={`ward audit --days ${days}`} />
                <Action
                  title="Refresh Audit"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
                <Action.OpenInBrowser title="Open Ward on GitHub" url="https://github.com/whereisdw/ward" />
              </ActionPanel>
            }
          />
          <List.Item
            icon={{
              source: data.counts.network > 0 ? Icon.Globe : Icon.CheckCircle,
              tintColor: data.counts.network > 0 ? Color.Orange : Color.Green,
            }}
            title="Network Commands"
            subtitle={`curl, ssh, git push, publish, web fetch (${data.hosts.toLocaleString()} hosts)`}
            accessories={[{ text: data.counts.network.toLocaleString() }]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Full CLI Command" content={`ward audit --days ${days}`} />
                <Action
                  title="Refresh Audit"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
                <Action.OpenInBrowser title="Open Ward on GitHub" url="https://github.com/whereisdw/ward" />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
    </List>
  );
}
