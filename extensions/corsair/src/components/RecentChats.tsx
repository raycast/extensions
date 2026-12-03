import { Action, ActionPanel, Color, Icon, Image, Keyboard, List, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { listChats, type ChatSummary } from "../lib/assistant";
import { fullDate, relativeTime } from "../lib/format";
import { CorsairSection } from "./actions";
import { ErrorEmptyView } from "./ErrorView";

export function chatIcon(status: string): Image.ImageLike {
  if (status === "failed") return { source: Icon.Warning, tintColor: Color.Red };
  if (status === "running") return { source: Icon.CircleProgress50, tintColor: Color.Blue };
  return Icon.SpeechBubble;
}

/**
 * The chats on the signed-in link, cached so the list shows at once and refreshes behind it.
 * `quiet` drops the failure toast: the start of a chat shows recent chats only when they load.
 */
export function useRecentChats({ quiet = false } = {}) {
  return useCachedPromise(listChats, [], {
    ...(quiet ? { onError: () => undefined } : { failureToastOptions: { title: "Couldn't load your chats" } }),
  });
}

export function chatAccessories(chat: ChatSummary): List.Item.Accessory[] {
  return [{ text: relativeTime(chat.updatedAt), tooltip: fullDate(chat.updatedAt) }];
}

/** Every recent chat, searchable by title. Opening one hands it back to the chat it was pushed from. */
export function RecentChats({ onOpen }: { onOpen: (chat: ChatSummary) => void }) {
  const { pop } = useNavigation();
  const { data, isLoading, error, revalidate } = useRecentChats();
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search your chats">
      {error && !data?.length ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.SpeechBubble}
          title="No chats yet"
          description="Chats you have with Corsair, here or in Corsair, show up here."
        />
      )}
      {data?.map((chat) => (
        <List.Item
          key={chat.id}
          title={chat.title}
          icon={chatIcon(chat.status)}
          accessories={chatAccessories(chat)}
          actions={
            <ActionPanel>
              <Action
                title="Open Chat"
                icon={Icon.ArrowRight}
                onAction={() => {
                  pop();
                  onOpen(chat);
                }}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
              <CorsairSection />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
