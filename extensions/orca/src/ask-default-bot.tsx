import {
  Action,
  ActionPanel,
  Icon,
  LaunchProps,
  List,
  getPreferenceValues,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";

import { AnswerView } from "./answer-view.tsx";
import { BotList, PromptForm } from "./bot-list.tsx";
import { Bot, readBotFromFolder } from "./bots.ts";

/** The default bot's answer; "New Question" reopens the form for the same bot. */
function DefaultBotAnswer({ bot, prompt }: { bot: Bot; prompt: string }) {
  const { push } = useNavigation();
  return (
    <AnswerView
      bot={bot}
      prompt={prompt}
      onAskAgain={() => push(<PromptForm bot={bot} />)}
    />
  );
}

export default function Command(
  props: LaunchProps<{ arguments: Arguments.AskDefaultBot }>,
) {
  const prompt = props.arguments.prompt.trim();
  const folder =
    getPreferenceValues<Preferences.AskDefaultBot>().defaultBot?.trim();

  // No default bot: pick one, and the question goes out as soon as it is picked.
  if (!folder) return <BotList prompt={prompt} />;

  const bot = readBotFromFolder(folder);
  if (bot === null) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="Not an Orca bot folder"
          description={`${folder} does not contain a bot.json with an agent. Choose a folder inside ~/.orca/bots.`}
          actions={
            <ActionPanel>
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return <DefaultBotAnswer bot={bot} prompt={prompt} />;
}
