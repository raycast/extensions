import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useEffect, useState } from "react";
import { activeRuns } from "../active-runs";
import { readAskState } from "../appearance";
import { AskSetupRequired, listSpaces, runAsk } from "../ask-cli";
import { openAskBrowser, openChats } from "../chat-navigation";
import { readChats } from "../chats";

async function loadRuns() {
  return activeRuns(await runAsk("list"));
}

async function loadChats() {
  const space = (await listSpaces()).find(item => item.current);
  if (!space) throw new Error("No current space");
  const chats = await readChats(await readAskState(), space.id, undefined, 12);
  return { space, chats };
}

// Poll independently so run updates don't repeatedly scan chat history.
function useFeed<T>(load: () => Promise<T>, delay: number) {
  const [state, setState] = useState<{ data?: T; error?: string }>();
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const data = await load();
        if (!stopped) setState({ data });
      } catch (error) {
        if (!stopped) setState({ error: error instanceof AskSetupRequired ? error.message : "Open Ask and try again." });
      }
      if (!stopped) timer = setTimeout(refresh, delay);
    }
    void refresh();
    return () => { stopped = true; clearTimeout(timer); };
  }, [load, delay]);
  return state;
}

export default function RunsAndChats() {
  const runs = useFeed(loadRuns, 10000);
  const history = useFeed(loadChats, 30000);
  const recent = history?.data;
  const error = runs?.error || history?.error;
  const openAsk = <Action title="Open Ask" icon={Icon.AppWindow} onAction={openAskBrowser} />;
  const search = <Action title="Search Chats" icon={Icon.MagnifyingGlass}
    onAction={() => launchCommand({ name: "search-chats", type: LaunchType.UserInitiated })} />;
  const items = runs?.data ?? [];
  return (
    <Widget.List layout="rows" isLoading={!runs || !history} actions={<ActionPanel>{search}{openAsk}</ActionPanel>}>
      <Widget.EmptyState title={error ? "Ask Unavailable" : "No Active Runs or Recent Chats"}
        subtitle={error ?? recent?.space.name} />
      {items.map(run => (
        <Widget.List.Item key={run.id} id={`run-${run.id}`} title={run.title}
          icon={run.attention ? Icon.Warning : Icon.Clock}
          accessories={[{ text: { value: run.label, color: run.attention ? Color.Orange : Color.Blue } }]}
          actions={<ActionPanel>{openAsk}<Action.CopyToClipboard title="Copy Run ID" content={run.id} />{search}</ActionPanel>} />
      ))}
      {recent?.chats.slice(0, 12 - items.length).map(chat => (
        <Widget.List.Item key={`chat-${chat.id}`} id={`chat-${recent.space.id}-${chat.id}`}
          icon={chat.pinned ? Icon.Pin : Icon.Bubble} title={chat.title}
          accessories={[{ text: recent.space.name }]}
          actions={<ActionPanel>
            <Action title="Open Chat in Ask" icon={Icon.AppWindow} onAction={() => openChats(recent.space.id, chat.title)} />
            {search}
          </ActionPanel>} />
      ))}
    </Widget.List>
  );
}
