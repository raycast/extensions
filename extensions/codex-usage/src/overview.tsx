import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { basename } from "node:path";
import { useUsage } from "./use-usage.ts";
import {
  creditBalance,
  creditNumber,
  percent,
  quotaStatus,
  resetCountdown,
  setupUrl,
  tokenNumber,
  usageUrl,
  windowTitle,
} from "./usage-display.ts";

const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export default function Overview() {
  const { data, loading, refresh } = useUsage(true);
  if (loading && !data) {
    return (
      <List isLoading searchBarPlaceholder="Loading Codex usage…">
        <List.EmptyView title="Loading Codex Usage" />
      </List>
    );
  }

  const recentChats = data?.recentChats;
  const windows = data?.windows ?? [];
  const { balance, resetsAvailable, monthlySpend } = data?.credits ?? {};
  const total = data?.session?.total;
  const now = Date.now();
  const status = quotaStatus(data);
  const showCodexStatus = data?.status !== undefined || data?.rateStatus === "sign-in";
  const refreshAction = (
    <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} shortcut={Keyboard.Shortcut.Common.Refresh} />
  );
  const usageAction = <Action.OpenInBrowser title="Open ChatGPT Usage" url={usageUrl} />;
  const settingsAction = (
    <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
  );
  const usageActions = (
    <ActionPanel>
      {usageAction}
      {refreshAction}
      {settingsAction}
    </ActionPanel>
  );

  return (
    <List isLoading={loading} searchBarPlaceholder="Search recent Codex chats…">
      <List.Section title="Recent Chats">
        {recentChats?.map((chat) => {
          const url = `codex://threads/${chat.id}`;
          const project = chat.directory ? basename(chat.directory) : undefined;
          return (
            <List.Item
              key={chat.id}
              id={chat.id}
              title={chat.title}
              subtitle={project}
              keywords={project ? [project] : undefined}
              icon={Icon.Message}
              accessories={chat.updatedAt ? [{ date: new Date(chat.updatedAt * 1000), tooltip: "Last updated" }] : []}
              actions={
                <ActionPanel>
                  <Action.Open title="Open in Codex" target={url} />
                  <Action.CopyToClipboard title="Copy Chat Link" content={url} />
                  <Action.CopyToClipboard title="Copy Codex Resume Command" content={`codex resume ${chat.id}`} />
                  {chat.directory && <Action.Open title="Open Project Folder" target={chat.directory} />}
                  {refreshAction}
                  {settingsAction}
                </ActionPanel>
              }
            />
          );
        })}
        {!loading && !recentChats?.length && (
          <List.Item
            title={showCodexStatus ? status.title : recentChats ? "No Recent Local Chats" : "Recent Chats Unavailable"}
            subtitle={showCodexStatus ? status.subtitle : undefined}
            icon={Icon.Info}
            actions={
              <ActionPanel>
                {data?.status === "missing-codex" && <Action.OpenInBrowser title="Get Codex" url={setupUrl} />}
                {refreshAction}
                {settingsAction}
              </ActionPanel>
            }
          />
        )}
      </List.Section>
      <List.Section title="Credit Usage">
        {balance !== undefined && (
          <List.Item title="Credits Left" subtitle={creditBalance(balance)} icon={Icon.Coins} actions={usageActions} />
        )}
        {monthlySpend && (
          <List.Item
            title="Credits Used This Month"
            subtitle={
              monthlySpend.limit === undefined
                ? creditNumber.format(monthlySpend.used)
                : `${creditNumber.format(monthlySpend.used)} / ${creditNumber.format(monthlySpend.limit)}`
            }
            icon={Icon.BarChart}
            accessories={
              monthlySpend.resetsAt ? [{ date: new Date(monthlySpend.resetsAt * 1000), tooltip: "Resets" }] : []
            }
            actions={usageActions}
          />
        )}
        {resetsAvailable !== undefined && (
          <List.Item
            title="Saved Limit Resets"
            subtitle={creditNumber.format(resetsAvailable)}
            icon={Icon.ArrowClockwise}
            actions={usageActions}
          />
        )}
        <List.Item
          title="Open ChatGPT Usage"
          subtitle="Credit history and billing"
          icon={Icon.Globe}
          actions={usageActions}
        />
      </List.Section>
      {windows.length > 0 && (
        <List.Section title="Plan Allowance">
          {windows.map((window) => {
            const countdown = resetCountdown(window, now);
            return (
              <List.Item
                key={window.id}
                title={windowTitle(window)}
                subtitle={percent.format(window.remaining / 100)}
                icon={Icon.Gauge}
                accessories={
                  countdown && window.resetsAt !== undefined
                    ? [
                        {
                          text: countdown.label === "Due" ? "Reset due" : `Resets in ${countdown.label}`,
                          tooltip: timestamp.format(window.resetsAt * 1000),
                        },
                      ]
                    : []
                }
                actions={usageActions}
              />
            );
          })}
        </List.Section>
      )}
      {total !== undefined && (
        <List.Section title="Latest Local Session">
          <List.Item
            title="Session Tokens"
            subtitle={tokenNumber.format(total)}
            icon={Icon.List}
            actions={
              <ActionPanel>
                {refreshAction}
                {settingsAction}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
    </List>
  );
}
