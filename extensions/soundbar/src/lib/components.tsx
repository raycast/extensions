import { Action, ActionPanel, Icon, List, open } from "@raycast/api";
import { SOUNDBAR_DOWNLOAD, SOUNDBAR_SITE, SoundBarMissingError } from "./soundbar";

/** What a view shows when SoundBar can't answer: not installed, off, or not running, with the way to fix it. */
export function Unavailable({ error }: { error: Error }) {
  if (error instanceof SoundBarMissingError) {
    return (
      <List.EmptyView
        icon={Icon.SpeakerOff}
        title="SoundBar isn't installed"
        description="This extension controls SoundBar, a volume mixer for Mac. It is free for 3 days, then paid once."
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Download Free Trial" url={SOUNDBAR_DOWNLOAD} />
            <Action.OpenInBrowser title="Visit Soundbarmac.com" url={SOUNDBAR_SITE} />
          </ActionPanel>
        }
      />
    );
  }
  const off = /command is off|Settings → Integrations/.test(error.message);
  return (
    <List.EmptyView
      icon={Icon.SpeakerOff}
      title={off ? "Turn on the soundbar command" : "SoundBar isn't answering"}
      description={error.message}
      actions={
        <ActionPanel>
          {off ? (
            <Action
              title="Open Integrations Settings"
              icon={Icon.Gear}
              onAction={() => open("soundbar://settings?page=integrations")}
            />
          ) : (
            <Action title="Open SoundBar" icon={Icon.AppWindow} onAction={() => open("soundbar://open")} />
          )}
        </ActionPanel>
      }
    />
  );
}
