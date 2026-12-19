import { Icon, LaunchProps, List } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { BotActionPanel } from "./components/bot-actions";
import { loadPresentation, readPreferences } from "./lib/catalog";
import { defaultSendMethod } from "./lib/chat-plan";
import { COPY } from "./lib/constants";
import { chatSectionSubtitle, type Presentation } from "./lib/present-bots";
import type { SendMethod } from "./lib/types";

type ChatArguments = {
  prompt?: string;
  bot?: string;
};

export default function Command(props: LaunchProps<{ arguments: ChatArguments }>) {
  const draft = (props.arguments.prompt ?? "").trim();
  const preferences = readPreferences();
  const preferredMethod: SendMethod = preferences.defaultSendMethod === "webhook" ? "webhook" : "prompt-link";
  const [searchText, setSearchText] = useState(props.arguments.bot ?? "");
  const [presentation, setPresentation] = useState<Presentation | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      setPresentation(await loadPresentation());
    } catch {
      setPresentation({ screen: "unreadable" });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const screen = presentation?.screen;
  const bots = presentation?.screen === "list" ? presentation.bots : [];
  const messagesById = presentation?.screen === "list" ? presentation.messagesById : {};
  const notice = presentation?.screen === "list" ? presentation.notice : undefined;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search bots"
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={true}
    >
      {!isLoading && screen === "not-installed" ? (
        <List.EmptyView
          icon={Icon.Download}
          title={COPY.notInstalled}
          description="Download Grok Bot, then open this command again. You can also add a bot by hand."
          actions={<EmptyActions defaultMethod={preferredMethod} onReload={() => void reload()} showDownload />}
        />
      ) : null}
      {!isLoading && screen === "unreadable" ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={COPY.unreadable}
          description="The local bot list could not be read. Reload, or add a bot by hand."
          actions={<EmptyActions defaultMethod={preferredMethod} onReload={() => void reload()} />}
        />
      ) : null}
      {!isLoading && screen === "add-bot" ? (
        <List.EmptyView
          icon={Icon.Plus}
          title={COPY.addBot}
          description="Add a bot with its name and ID, or open Grok Bot and sign in so the list can be read."
          actions={<EmptyActions defaultMethod={preferredMethod} onReload={() => void reload()} />}
        />
      ) : null}
      {screen === "list" ? (
        <List.Section title="Grok Bots" subtitle={chatSectionSubtitle({ botCount: bots.length, draft, notice })}>
          {bots.map((bot) => (
            <List.Item
              key={bot.id}
              title={bot.name}
              subtitle={bot.lastMessagePreview}
              icon={bot.pinned ? Icon.Star : Icon.Person}
              keywords={[bot.id, bot.lastMessagePreview ?? ""].filter((keyword) => keyword.length > 0)}
              accessories={[
                ...(bot.unreadCount != null && bot.unreadCount > 0
                  ? [{ tag: `${bot.unreadCount} unread` as const }]
                  : []),
                ...(bot.pinned ? [{ tag: "Pinned" as const }] : []),
                ...(bot.hasWebhook ? [{ icon: Icon.Link, tooltip: "Webhook configured" }] : []),
              ]}
              actions={
                <BotActionPanel
                  bot={bot}
                  messages={messagesById[bot.id] ?? []}
                  draft={draft}
                  defaultMethod={defaultSendMethod(preferredMethod, bot.hasWebhook)}
                  onReload={() => void reload()}
                />
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

function EmptyActions(props: { defaultMethod: SendMethod; onReload: () => void; showDownload?: boolean }) {
  return (
    <BotActionPanel defaultMethod={props.defaultMethod} onReload={props.onReload} showDownload={props.showDownload} />
  );
}
