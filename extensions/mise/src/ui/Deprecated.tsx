import { Action, ActionPanel, Detail, Icon, Keyboard, List } from "@raycast/api";
import type { DeprecatedTool } from "../mise/outdated";

export function DeprecatedItem({ tool, revalidate }: { tool: DeprecatedTool; revalidate: () => void }) {
  const { name, reason, replacement } = tool;
  return (
    <List.Item
      icon={Icon.Warning}
      title={name}
      subtitle={{ value: reason, tooltip: reason }}
      accessories={replacement ? [{ text: `use ${replacement}` }] : []}
      actions={
        <ActionPanel>
          <Action.Push
            title="Show Message"
            icon={Icon.Eye}
            target={<Detail navigationTitle={`${name} is deprecated`} markdown={reason} />}
          />
          <Action.CopyToClipboard title="Copy Message" content={`${name} is deprecated: ${reason}`} />
          {replacement && (
            <Action.CopyToClipboard title="Copy Replacement Command" content={`mise use -g ${replacement}`} />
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
