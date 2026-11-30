import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  LocalStorage,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useRef } from "react";

import { AnswerView } from "./answer-view.tsx";
import {
  Bot,
  parseBotList,
  readBotFolders,
  readBotFromFolder,
  sortBots,
} from "./bots.ts";
import { SLOW_CALL, callOrca } from "./orca.ts";

const LAST_BOT_STORAGE_ID = "lastBotId";

/** The id of the Default Bot preference, when it points at a folder that really is a bot. */
function defaultBotId(defaultBot?: string): string | undefined {
  const folder = defaultBot?.trim();
  return folder ? readBotFromFolder(folder)?.id : undefined;
}

async function loadBots(orcaPath: string, defaultBot?: string): Promise<Bot[]> {
  const result = await callOrca<unknown>(
    orcaPath,
    ["bot", "list", "--json"],
    SLOW_CALL,
  );
  // The last bot used is a nicety: a broken local storage must not block the list.
  let lastUsedId: string | undefined;
  try {
    lastUsedId = await LocalStorage.getItem<string>(LAST_BOT_STORAGE_ID);
  } catch {
    lastUsedId = undefined;
  }
  return sortBots(
    parseBotList(result, readBotFolders()),
    lastUsedId,
    defaultBotId(defaultBot),
  );
}

export function PromptForm({ bot }: { bot: Bot }) {
  const { push } = useNavigation();
  // Two submits in quick succession would send the prompt twice.
  const isSubmitting = useRef(false);

  const { handleSubmit, itemProps } = useForm<{ prompt: string }>({
    onSubmit: async ({ prompt }) => {
      if (isSubmitting.current) return;
      isSubmitting.current = true;
      try {
        try {
          await LocalStorage.setItem(LAST_BOT_STORAGE_ID, bot.id);
        } catch {
          // Remembering the bot is optional: the prompt goes out anyway.
        }
        push(
          <AnswerView
            bot={bot}
            prompt={prompt}
            navigationTitle={bot.name}
            onAskAgain={() => push(<PromptForm bot={bot} />)}
          />,
        );
      } finally {
        isSubmitting.current = false;
      }
    },
    validation: {
      prompt: (value) =>
        value?.trim() ? undefined : "Enter a prompt for this bot.",
    },
  });

  return (
    <Form
      navigationTitle={bot.name}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Send"
            icon={Icon.Message}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        title="Prompt"
        placeholder={`Message ${bot.name}…`}
        autoFocus
        {...itemProps.prompt}
      />
    </Form>
  );
}

/**
 * The bots Orca knows. Given a `prompt` (from Ask Default Bot, with no default
 * bot set), picking a bot sends it at once instead of opening the form.
 */
export function BotList({ prompt }: { prompt?: string } = {}) {
  const { orcaPath, defaultBot } = getPreferenceValues<Preferences>();
  const { push } = useNavigation();
  const defaultId = defaultBotId(defaultBot);
  const {
    data: bots,
    isLoading,
    error,
    revalidate,
  } = usePromise(loadBots, [orcaPath, defaultBot], {
    failureToastOptions: { title: "Could not list bots" },
  });

  const writeToBot = (bot: Bot) => {
    if (bot.paused) {
      void showToast({
        style: Toast.Style.Failure,
        title: "Bot is paused",
        message: "Resume it in Orca to send messages.",
      });
      return;
    }
    if (bot.folder === null) {
      void showToast({
        style: Toast.Style.Failure,
        title: "Bot folder not found",
        message:
          "The bot.json file for this bot was not found in ~/.orca/bots.",
      });
      return;
    }
    if (!bot.harness) {
      void showToast({
        style: Toast.Style.Failure,
        title: "Bot misconfigured",
        message: "This bot has no agent configured in Orca.",
      });
      return;
    }
    if (prompt) {
      push(
        <AnswerView
          bot={bot}
          prompt={prompt}
          navigationTitle={bot.name}
          onAskAgain={() => push(<PromptForm bot={bot} />)}
        />,
      );
      return;
    }
    push(<PromptForm bot={bot} />);
  };

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={
        prompt ? "Which bot do you want to ask?" : "Search bots"
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not reach Orca"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : bots !== undefined && bots.length === 0 ? (
        // Only when Orca has no bot at all: a search with no match is Raycast's own empty view.
        <List.EmptyView
          icon={Icon.Person}
          title="No bots"
          description="Create a bot in Orca to start chatting."
        />
      ) : null}
      {(bots ?? []).map((bot) => (
        <List.Item
          key={bot.id}
          title={bot.name}
          subtitle={bot.specialty}
          icon={
            bot.paused
              ? { source: Icon.Pause, tintColor: Color.SecondaryText }
              : Icon.Person
          }
          accessories={[
            ...(bot.id === defaultId
              ? [{ tag: { value: "Default", color: Color.Blue } }]
              : []),
            ...(bot.harness ? [{ tag: bot.harness }] : []),
            ...(bot.paused ? [{ tag: "Paused" }] : []),
          ]}
          actions={
            <ActionPanel>
              <Action
                title={prompt ? "Send Question" : "Message Bot"}
                icon={Icon.Message}
                onAction={() => writeToBot(bot)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
