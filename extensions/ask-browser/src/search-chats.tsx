import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { readAskState } from "./appearance";
import { AskSetupRequired, listSpaces } from "./ask-cli";
import { openChats } from "./chat-navigation";
import { readChats } from "./chats";
import { Setup } from "./setup";

async function loadChats() {
  const space = (await listSpaces()).find(item => item.current);
  if (!space) throw new Error("Open a space in Ask and refresh.");
  return { space, chats: await readChats(await readAskState(), space.id) };
}

export default function SearchChats() {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadChats>>>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const request = useRef(0);

  async function refresh() {
    const id = ++request.current;
    setLoading(true);
    try {
      const next = await loadChats();
      if (id !== request.current) return;
      setData(next);
      setError(undefined);
    } catch (cause) {
      if (id !== request.current) return;
      setData(undefined);
      setError(cause instanceof Error ? cause : new Error("Couldn’t read Ask chats."));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);
  if (error instanceof AskSetupRequired) return <Setup setup={error} loading={loading} refresh={refresh} />;

  const actions = (
    <>
      <Action title="Refresh Chats" icon={Icon.ArrowClockwise} shortcut={{ modifiers: ["cmd"], key: "r" }} onAction={refresh} />
      <Action title="Open All Chats in Ask" icon={Icon.Bubble} onAction={() => openChats(data?.space.id)} />
    </>
  );
  return (
    <List isLoading={loading} navigationTitle={data?.space.name} searchBarPlaceholder="Search chat titles and messages…">
      {!loading && (
        <List.EmptyView
          icon={Icon.Bubble}
          title={error ? "Couldn’t Load Chats" : data?.chats.length ? "No Matching Chats" : "No Chats in This Space"}
          description={error?.message ?? "Press ⌘R to refresh."}
          actions={<ActionPanel>{actions}</ActionPanel>}
        />
      )}
      {[true, false].map(pinned => {
        const chats = data?.chats.filter(chat => chat.pinned === pinned);
        if (!chats?.length) return null;
        return (
          <List.Section key={String(pinned)} title={pinned ? "Pinned" : "Recent Chats"}>
            {chats.map(chat => {
              const transcript = chat.messages.map(([user, text]) => (user ? "You" : "Ask") + "\n" + text).join("\n\n");
              const focus = <Action title="Open Chat in Ask" icon={Icon.AppWindow} onAction={() => openChats(data?.space.id, chat.title)} />;
              const copy = <Action.CopyToClipboard title="Copy Conversation" content={transcript} shortcut={{ modifiers: ["cmd"], key: "c" }} />;
              return (
                <List.Item
                  key={chat.id}
                  title={chat.title}
                  icon={pinned ? Icon.Pin : Icon.Bubble}
                  keywords={chat.messages.map(([, text]) => text)}
                  accessories={[{ date: new Date(chat.updated * 1000) }]}
                  actions={
                    <ActionPanel>
                      {focus}
                      <Action.Push title="Read Conversation" icon={Icon.Book} shortcut={{ modifiers: ["cmd"], key: "o" }}
                        target={<Detail navigationTitle={chat.title} markdown={transcript.replace(/([\\`*_{}[\]()<>#+.!|~-])/g, "\\$1").replaceAll("\n", "  \n")}
                          actions={<ActionPanel>{focus}{copy}</ActionPanel>} />} />
                      {copy}
                      <Action.CopyToClipboard title="Copy Title" content={chat.title} />
                      {actions}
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
