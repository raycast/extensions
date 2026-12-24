import { Action, ActionPanel, Detail, Icon, launchCommand, LaunchType } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { coach, markdown } from "./coach";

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
            onAction={() => launchCommand({ name: "ask-coach", type: LaunchType.UserInitiated })}
          />
          {brief && <Action.CopyToClipboard title="Copy Brief" content={brief.text} />}
        </ActionPanel>
      }
    />
  );
}
