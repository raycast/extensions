import { Action, ActionPanel, Detail, Icon, launchCommand, LaunchType } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { coach, markdown } from "./coach";
import { safely } from "./day";

export default function MorningBrief() {
  const { data, isLoading, error } = usePromise(() => coach({ brief: true }));
  const brief = data?.[0];
  return (
    <Detail
      isLoading={isLoading}
      markdown={
        brief ? markdown(brief) : error ? `**Couldn't get your brief.** ${error.message}` : "Your coach is writing it…"
      }
      actions={
        <ActionPanel>
          <Action
            title="Ask Coach"
            icon={Icon.SpeechBubble}
            onAction={safely(
              () => launchCommand({ name: "ask-coach", type: LaunchType.UserInitiated }),
              "Couldn't open Ask Coach",
            )}
          />
          {brief && <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Brief" content={brief.text} />}
        </ActionPanel>
      }
    />
  );
}
