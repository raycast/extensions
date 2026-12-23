import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { useEffect, useState } from "react";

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
    "/opt/homebrew/bin/ward",
    "/usr/local/bin/ward",
    "ward",
  ];
  for (const c of candidates) {
    if (c === "ward" || existsSync(c)) return c;
  }
  return "ward";
}

export default function AuditCommand() {
  const [days, setDays] = useState<string>("7");
  const [data, setData] = useState<AuditResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const bin = findWardBinary();
    const child = execFile(
      bin,
      ["audit", "--days", days, "--json"],
      { maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (cancelled) return;
        setLoading(false);
        if (err) {
          const msg = (stderr || err.message || "Failed to run ward").trim();
          setError(msg.includes("ENOENT") ? "ward CLI not found. Install via: brew install whereisdw/ward/ward" : msg);
          setData(null);
          return;
        }
        try {
          setData(JSON.parse(stdout) as AuditResult);
        } catch (parseErr) {
          setError(`Could not parse ward output: ${String(parseErr)}`);
          setData(null);
        }
      },
    );
    return () => {
      cancelled = true;
      child.kill();
    };
  }, [days]);

  const totalActions = data ? data.actions.claude_code + data.actions.codex : 0;

  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Filter ward audit metrics..."
      searchBarAccessory={
        <List.Dropdown tooltip="Time Window" value={days} onChange={setDays}>
          <List.Dropdown.Item title="Last 7 Days" value="7" />
          <List.Dropdown.Item title="Last 30 Days" value="30" />
          <List.Dropdown.Item title="Last 90 Days" value="90" />
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.Terminal, tintColor: Color.Orange }}
          title="ward CLI Required"
          description={error}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title="Copy Homebrew Install Command"
                content="brew install whereisdw/ward/ward"
              />
              <Action.OpenInBrowser title="Open Ward on GitHub" url="https://github.com/whereisdw/ward" />
            </ActionPanel>
          }
        />
      ) : data ? (
        <>
          <List.Section
            title={`ward v${data.version} · Last ${data.days} Days`}
            subtitle={`${data.sessions.toLocaleString()} sessions · ${totalActions.toLocaleString()} actions (Read-only)`}
          >
            <List.Item
              icon={{
                source: data.counts.secret_files > 0 ? Icon.XMarkCircle : Icon.CheckCircle,
                tintColor: data.counts.secret_files > 0 ? Color.Red : Color.Green,
              }}
              title="Secret File References"
              subtitle="~/.ssh, .env, cloud credentials, keychain"
              accessories={[{ text: data.counts.secret_files.toLocaleString() }]}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Full CLI Command" content={`ward audit --days ${days}`} />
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
                  <Action.OpenInBrowser title="Open Ward on GitHub" url="https://github.com/whereisdw/ward" />
                </ActionPanel>
              }
            />
          </List.Section>
        </>
      ) : null}
    </List>
  );
}
