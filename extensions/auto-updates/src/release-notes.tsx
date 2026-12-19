import { Action, Detail, Icon, Keyboard } from "@raycast/api";
import { NodeHtmlMarkdown } from "node-html-markdown";
import { AvailableUpdate, ReleaseNotes } from "./updates/types";

function toMarkdown({ format, value }: ReleaseNotes): string {
  if (format === "html") return NodeHtmlMarkdown.translate(value);
  return format === "text" ? value.replace(/\n/g, "  \n") : value;
}

function ReleaseNotesView({ update, notes }: { update: AvailableUpdate; notes: ReleaseNotes }) {
  const title = `${update.name} ${update.newVersion}`;
  return <Detail navigationTitle={title} markdown={`# ${title}\n\n${toMarkdown(notes)}`} />;
}

export function ReleaseNotesAction({ update }: { update: AvailableUpdate }) {
  const notes = update.releaseNotes;
  if (notes?.format === "url") {
    return (
      <Action.OpenInBrowser
        title="Open Release Notes"
        icon={Icon.Document}
        url={notes.value}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
    );
  }
  if (notes) {
    return (
      <Action.Push
        title="Show Release Notes"
        icon={Icon.Document}
        target={<ReleaseNotesView update={update} notes={notes} />}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
    );
  }
  if (update.source === "homebrew") {
    return (
      <Action.OpenInBrowser
        title="Open Homepage"
        icon={Icon.Globe}
        url={update.homepage}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
    );
  }
  return null;
}
