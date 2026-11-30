import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  getPreferenceValues,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";

import {
  Conversation,
  mergeFragments,
  parseConversation,
} from "./conversation.ts";
import { quote } from "./markdown.ts";
import { SLOW_CALL, callOrca } from "./orca.ts";

/** How many of the newest entries to read; Orca allows up to 100. */
const ENTRY_LIMIT = "50";

type Props = {
  /** The agent's `orcaSessionId`, which is what `orca agent read` takes. */
  sessionId: string;
  navigationTitle: string;
  /** Who the agent's messages are headed with, e.g. "Claude". */
  author: string;
};

async function readConversation(
  orcaPath: string,
  sessionId: string,
): Promise<Conversation> {
  return parseConversation(
    await callOrca<unknown>(
      orcaPath,
      ["agent", "read", sessionId, "--limit", ENTRY_LIMIT, "--json"],
      SLOW_CALL,
    ),
  );
}

/** What the agent said last — not what the user asked, not an error. */
function lastAgentMessage(conversation: Conversation): string | null {
  for (let index = conversation.entries.length - 1; index >= 0; index--) {
    if (conversation.entries[index].role === "assistant") {
      return conversation.entries[index].text;
    }
  }
  return null;
}

function toMarkdown(conversation: Conversation, author: string): string {
  const blocks = conversation.entries.map((entry) => {
    if (entry.role === "error") return `**Error**\n\n${quote(entry.text)}`;
    return `**${entry.role === "user" ? "You" : author}**\n\n${entry.text}`;
  });
  if (conversation.state === "working") blocks.push("*Working…*");

  const text = blocks.join("\n\n---\n\n");
  return conversation.limited
    ? `*Partial conversation: Orca omitted or truncated older messages.*\n\n${text}`
    : text;
}

/** Reads an agent's conversation from its transcript, without touching the agent or bringing Orca forward. */
export function ConversationView({
  sessionId,
  navigationTitle,
  author,
}: Props) {
  const { orcaPath } = getPreferenceValues<Preferences>();
  const { data, isLoading, error, revalidate } = usePromise(
    readConversation,
    [orcaPath, sessionId],
    { failureToastOptions: { title: "Could not read the conversation" } },
  );

  // The fragments of one reply go under a single heading.
  const conversation = data
    ? { ...data, entries: mergeFragments(data.entries) }
    : undefined;
  const lastMessage = conversation ? lastAgentMessage(conversation) : null;

  let markdown = "";
  if (conversation) {
    markdown =
      conversation.entries.length > 0 || conversation.state === "working"
        ? toMarkdown(conversation, author)
        : "*No messages.*";
  } else if (error) {
    markdown = quote(`Could not read the conversation: ${error.message}`);
  }

  return (
    <Detail
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          {lastMessage !== null && (
            <Action.CopyToClipboard
              title="Copy Last Message"
              content={lastMessage}
            />
          )}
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
