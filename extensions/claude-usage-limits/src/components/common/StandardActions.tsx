import { ActionPanel, Action, Icon, openCommandPreferences } from "@raycast/api";
import { ReactNode } from "react";

export type ExternalLink = {
  title: string;
  url: string;
  icon: Icon;
};

type StandardActionsProps = {
  customActions?: ReactNode;
  externalLinks?: ExternalLink[];
};
export function StandardActions({ customActions, externalLinks }: StandardActionsProps) {
  return (
    <ActionPanel>
      <Action title="Open Command Preferences" icon={Icon.Gear} onAction={openCommandPreferences} />

      {customActions}

      {externalLinks && externalLinks.length > 0 && (
        <ActionPanel.Section>
          {externalLinks.map((link) => (
            <Action.OpenInBrowser key={link.url} title={link.title} url={link.url} icon={link.icon} />
          ))}
        </ActionPanel.Section>
      )}
    </ActionPanel>
  );
}
