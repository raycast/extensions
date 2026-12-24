import { Action, ActionPanel, Color, Icon, List, Toast, open, showToast } from "@raycast/api";
import { useMemo, useState } from "react";
import { PROVIDER_FIELDS, isLidnightInstalled, readLidnightStatus, type ParsedLimit } from "./status.ts";
import { APP_TAGLINE, DOWNLOAD_URL, OPEN_URL, buildStartUrl, STOP_URL } from "./urls.ts";

async function openLidnightUrl(url: string) {
  try {
    await open(url);
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could Not Open Lidnight",
      message: APP_TAGLINE,
      primaryAction: {
        title: "Download Lidnight",
        onAction: async (toast) => {
          await open(DOWNLOAD_URL);
          await toast.hide();
        },
      },
    });
  }
}

function accessoryColor(limit: ParsedLimit): Color {
  if (limit.isResetPending || limit.isStale) return Color.SecondaryText;
  if (limit.remainingPercent === null) return Color.SecondaryText;
  if (limit.remainingPercent <= 15) return Color.Red;
  if (limit.remainingPercent <= 35) return Color.Orange;
  return Color.Green;
}

export default function ViewAiLimitsCommand() {
  const [tick, setTick] = useState(0);
  const installed = useMemo(() => isLidnightInstalled(), [tick]);
  const status = useMemo(() => readLidnightStatus(), [tick]);

  const refreshAction = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => setTick((t) => t + 1)} />;

  if (!installed && status.kind === "missing") {
    return (
      <List searchBarPlaceholder="Install Lidnight to view AI limits...">
        <List.EmptyView
          icon={Icon.Moon}
          title="Lidnight Is Not Installed"
          description={APP_TAGLINE}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Download Lidnight" url={DOWNLOAD_URL} icon={Icon.Download} />
              {refreshAction}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (status.kind === "missing") {
    return (
      <List searchBarPlaceholder="Open Lidnight to load AI limits...">
        <List.EmptyView
          icon={Icon.Moon}
          title="Waiting for Lidnight Status"
          description="Open Lidnight to write ~/.lidnight/status.json and view live AI limits."
          actions={
            <ActionPanel>
              <Action title="Open Lidnight" icon={Icon.AppWindow} onAction={() => openLidnightUrl(OPEN_URL)} />
              <Action.OpenInBrowser title="Download Lidnight" url={DOWNLOAD_URL} icon={Icon.Download} />
              {refreshAction}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (status.kind === "corrupt") {
    return (
      <List searchBarPlaceholder="Reopen Lidnight to regenerate status...">
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Read Lidnight Status"
          description={
            status.errorMessage
              ? `~/.lidnight/status.json is invalid (${status.errorMessage}). Reopen Lidnight to regenerate it.`
              : "~/.lidnight/status.json is invalid. Reopen Lidnight to regenerate it."
          }
          actions={
            <ActionPanel>
              <Action title="Open Lidnight" icon={Icon.AppWindow} onAction={() => openLidnightUrl(OPEN_URL)} />
              {refreshAction}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (status.kind === "empty") {
    return (
      <List searchBarPlaceholder="Run an AI agent to see remaining limits...">
        <List.EmptyView
          icon={Icon.Gauge}
          title="No AI Limits Recorded Yet"
          description="Run Claude Code, Codex, Antigravity, or Kiro while Lidnight is open to see remaining limits here."
          actions={
            <ActionPanel>
              <Action title="Open Lidnight" icon={Icon.AppWindow} onAction={() => openLidnightUrl(OPEN_URL)} />
              <Action.OpenInBrowser title="Download Lidnight" url={DOWNLOAD_URL} icon={Icon.Download} />
              {refreshAction}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List searchBarPlaceholder="Filter Claude, Codex, Antigravity, or Kiro limits...">
      {PROVIDER_FIELDS.map(({ key, label }) => {
        const items = status.limits.filter((l) => l.provider === key);
        if (items.length === 0) return null;
        return (
          <List.Section key={key} title={label}>
            {items.map((limit, idx) => {
              const accessories: List.Item.Accessory[] = [];
              if (limit.staleText) {
                accessories.push({
                  tag: { value: limit.staleText, color: Color.SecondaryText },
                });
              }
              accessories.push({ text: limit.resetText });
              if (limit.remainingPercent !== null) {
                accessories.push({
                  tag: {
                    value: `${limit.remainingPercent}% left`,
                    color: accessoryColor(limit),
                  },
                });
              }

              return (
                <List.Item
                  key={`${key}-${limit.window}-${idx}`}
                  title={limit.window}
                  subtitle={limit.usedPercent !== null ? `${limit.usedPercent}% used` : undefined}
                  accessories={accessories}
                  actions={
                    <ActionPanel>
                      <Action title="Open Lidnight" icon={Icon.AppWindow} onAction={() => openLidnightUrl(OPEN_URL)} />
                      <Action
                        title="Start Keep Awake (Until Tasks Finish)"
                        icon={Icon.Moon}
                        onAction={() => openLidnightUrl(buildStartUrl("auto"))}
                      />
                      <Action title="Stop Keep Awake" icon={Icon.Stop} onAction={() => openLidnightUrl(STOP_URL)} />
                      <Action.CopyToClipboard
                        title="Copy Limit Summary"
                        content={`${limit.providerLabel} ${limit.window}: ${limit.detailText}`}
                      />
                      {refreshAction}
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}
