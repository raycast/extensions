import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { showFailureToast, useExec } from "@raycast/utils";
import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { useCallback, useState } from "react";

const AUDIT_TIMEOUT_MS = 120_000;
const UNEXPECTED_OUTPUT_ERROR = "ward returned output this extension does not understand. Update ward and retry.";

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

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAuditResult(value: unknown): value is AuditResult {
  if (!isRecord(value)) {
    return false;
  }
  const { version, days, sessions, actions, counts, hosts } = value;
  if (
    typeof version !== "string" ||
    !isFiniteNumber(days) ||
    !isFiniteNumber(sessions) ||
    !isFiniteNumber(hosts) ||
    !isRecord(actions) ||
    !isRecord(counts)
  ) {
    return false;
  }
  return (
    isFiniteNumber(actions.claude_code) &&
    isFiniteNumber(actions.codex) &&
    isFiniteNumber(counts.secret_files) &&
    isFiniteNumber(counts.secrets_in_context) &&
    isFiniteNumber(counts.destructive) &&
    isFiniteNumber(counts.network)
  );
}

function isExecutableFile(path: string): boolean {
  try {
    if (!statSync(path).isFile()) {
      return false;
    }
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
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
    if (candidate === "ward" || isExecutableFile(candidate)) {
      return candidate;
    }
  }
  return "ward";
}

function isWardNotFoundError(error: Error): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

function formatErrorMessage(error: Error): string {
  return error.message.trim() || "Failed to run ward audit.";
}

function ItemActions({ days, onRefresh }: { days: string; onRefresh: () => void }) {
  return (
    <ActionPanel>
      <Action.CopyToClipboard
        title="Copy Full CLI Command"
        icon={Icon.Clipboard}
        content={`ward audit --days ${days}`}
      />
      <Action
        title="Refresh Audit"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onRefresh}
      />
      <Action.OpenInBrowser title="Open Ward on GitHub" icon={Icon.Globe} url="https://github.com/whereisdw/ward" />
    </ActionPanel>
  );
}

export default function AuditCommand() {
  const [days, setDays] = useState<string>("7");
  const [bin, setBin] = useState<string>(() => findWardBinary());

  const { isLoading, data, error, revalidate } = useExec<AuditResult>(bin, ["audit", "--days", days, "--json"], {
    timeout: AUDIT_TIMEOUT_MS,
    parseOutput: ({ stdout, stderr, error: execError, exitCode }) => {
      if (execError) {
        throw execError;
      }
      if (exitCode && exitCode !== 0) {
        throw new Error(stderr.trim() || `ward exited with code ${exitCode}`);
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(stdout);
      } catch {
        throw new Error(UNEXPECTED_OUTPUT_ERROR);
      }
      if (!isAuditResult(parsed)) {
        throw new Error(UNEXPECTED_OUTPUT_ERROR);
      }
      return parsed;
    },
    onError: async (execError) => {
      if (isWardNotFoundError(execError)) {
        return;
      }
      await showFailureToast(execError, { title: "Could Not Run Ward Audit" });
    },
    execute: true,
    keepPreviousData: false,
  });

  const handleRefresh = useCallback(() => {
    const nextBin = findWardBinary();
    if (nextBin !== bin) {
      setBin(nextBin);
    } else {
      revalidate();
    }
  }, [bin, revalidate]);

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
      {error && isWardNotFoundError(error) ? (
        <List.EmptyView
          icon={Icon.Terminal}
          title="One Step Left: Install the ward CLI"
          description="Run brew install whereisdw/ward/ward in Terminal, then refresh."
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title="Copy Homebrew Install Command"
                icon={Icon.Clipboard}
                content="brew install whereisdw/ward/ward"
              />
              <Action
                title="Refresh Audit"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={handleRefresh}
              />
              <Action.CopyToClipboard
                title="Copy Cargo Install Command (Intel Mac)"
                icon={Icon.Clipboard}
                content="cargo install ward-audit"
              />
              <Action.OpenInBrowser
                title="Open Ward on GitHub"
                icon={Icon.Globe}
                url="https://github.com/whereisdw/ward"
              />
            </ActionPanel>
          }
        />
      ) : error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Run Ward Audit"
          description={formatErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action title="Retry Audit" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
              <Action.CopyToClipboard
                title="Copy Homebrew Install Command"
                icon={Icon.Clipboard}
                content="brew install whereisdw/ward/ward"
              />
              <Action.OpenInBrowser
                title="Open Ward on GitHub"
                icon={Icon.Globe}
                url="https://github.com/whereisdw/ward"
              />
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
            actions={<ItemActions days={days} onRefresh={handleRefresh} />}
          />
          <List.Item
            icon={{
              source: data.counts.secrets_in_context > 0 ? Icon.XMarkCircle : Icon.CheckCircle,
              tintColor: data.counts.secrets_in_context > 0 ? Color.Red : Color.Green,
            }}
            title="Live-Looking Secrets Sent to Model"
            subtitle="API keys / private keys in tool input or output"
            accessories={[{ text: data.counts.secrets_in_context.toLocaleString() }]}
            actions={<ItemActions days={days} onRefresh={handleRefresh} />}
          />
          <List.Item
            icon={{
              source: data.counts.destructive > 0 ? Icon.ExclamationMark : Icon.CheckCircle,
              tintColor: data.counts.destructive > 0 ? Color.Orange : Color.Green,
            }}
            title="Destructive Commands"
            subtitle="rm -rf, git reset --hard, force push, DROP TABLE"
            accessories={[{ text: data.counts.destructive.toLocaleString() }]}
            actions={<ItemActions days={days} onRefresh={handleRefresh} />}
          />
          <List.Item
            icon={{
              source: data.counts.network > 0 ? Icon.Globe : Icon.CheckCircle,
              tintColor: data.counts.network > 0 ? Color.Orange : Color.Green,
            }}
            title="Network Commands"
            subtitle={`curl, ssh, git push, publish, web fetch (${data.hosts.toLocaleString()} hosts)`}
            accessories={[{ text: data.counts.network.toLocaleString() }]}
            actions={<ItemActions days={days} onRefresh={handleRefresh} />}
          />
        </List.Section>
      ) : null}
    </List>
  );
}
