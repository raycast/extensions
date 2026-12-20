import { Action, ActionPanel, Color, Icon, List, Keyboard, openExtensionPreferences } from "@raycast/api";
import { OdooClient } from "../lib/client";
import { formatCell, formatFieldValue, recordTitle } from "../lib/format";
import { FieldMeta, ModelConfig, OdooRecord, Profile } from "../lib/types";
import { buildRecordUrl } from "../lib/url";
import ProfileSwitcher from "./ProfileSwitcher";
import RecordDetail from "./RecordDetail";

const TONE_COLORS: Record<string, Color> = {
  green: Color.Green,
  orange: Color.Orange,
  red: Color.Red,
  blue: Color.Blue,
};

interface Props {
  config: ModelConfig;
  record: OdooRecord;
  meta: Record<string, FieldMeta>;
  profile: Profile;
  client: OdooClient;
  reload: () => void;
  onRefresh: () => void;
  onSearchInModel?: () => void;
}

export default function RecordListItem({
  config,
  record,
  meta,
  profile,
  client,
  reload,
  onRefresh,
  onSearchInModel,
}: Props) {
  const title = recordTitle(record, config, meta);

  const subtitle = (config.subtitleFields ?? [])
    .map((field) => formatFieldValue(record[field], meta[field]))
    .filter(Boolean)
    .join(" · ");

  const url = buildRecordUrl(profile.url, config.model, record.id);

  const accessories: List.Item.Accessory[] = config.columns.flatMap((column): List.Item.Accessory[] => {
    const cell = formatCell(record, column, meta);
    if (!cell.text) {
      return [];
    }
    const isState = column.format === "state" || meta[column.field]?.type === "selection";
    if (isState) {
      return [
        {
          tag: { value: cell.text, color: TONE_COLORS[cell.tone] ?? Color.SecondaryText },
          tooltip: column.label,
        },
      ];
    }
    return [{ text: cell.text, tooltip: column.label }];
  });

  const companyName = config.companyField
    ? formatFieldValue(record[config.companyField], meta[config.companyField])
    : "";
  if (companyName) {
    accessories.push({ text: companyName, tooltip: "Company" });
  }

  return (
    <List.Item
      title={title}
      subtitle={subtitle}
      accessories={accessories}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open in Odoo" url={url} icon={Icon.Globe} />
            <Action.Push
              title="View Details"
              icon={Icon.Eye}
              target={
                <RecordDetail
                  config={config}
                  recordId={record.id}
                  profile={profile}
                  client={client}
                  onProfilesChanged={reload}
                />
              }
            />
            {onSearchInModel ? (
              <Action
                title={`Search Only in ${config.title}`}
                icon={Icon.MagnifyingGlass}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "f" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "f" },
                }}
                onAction={onSearchInModel}
              />
            ) : null}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.CopyToClipboard title="Copy Name" content={title} icon={Icon.CopyClipboard} />
            <Action.CopyToClipboard title="Copy Record URL" content={url} icon={Icon.CopyClipboard} />
            <Action.CopyToClipboard title="Copy ID" content={String(record.id)} icon={Icon.CopyClipboard} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
            <Action.Push title="Switch Profile" icon={Icon.Switch} target={<ProfileSwitcher onChanged={reload} />} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
