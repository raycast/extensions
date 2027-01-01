import { List } from "@raycast/api";
import { getItemTypeLabel, maskSecret, renderItemDetailMarkdown } from "../lib/formatters";
import type { VaultItemDetail } from "../lib/types";

interface VaultItemDetailProps {
  item?: VaultItemDetail;
  isLoading: boolean;
  revealSecrets: boolean;
}

export function VaultItemDetailView({ item, isLoading, revealSecrets }: VaultItemDetailProps) {
  if (!item) {
    return <List.Item.Detail isLoading={isLoading} markdown={isLoading ? "Loading item details..." : ""} />;
  }

  return (
    <List.Item.Detail
      isLoading={isLoading}
      markdown={renderItemDetailMarkdown(item, revealSecrets)}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Type" text={getItemTypeLabel(item.type)} />
          {item.folder && <List.Item.Detail.Metadata.Label title="Folder" text={item.folder} />}
          <List.Item.Detail.Metadata.Separator />
          {item.fields
            .filter((field) => field.key !== "note" && field.key !== "private_key")
            .map((field, index) => {
              const fieldKey = `${field.key}-${field.label}-${index}`;
              if (field.isUrl && /^https?:\/\//i.test(field.value)) {
                return (
                  <List.Item.Detail.Metadata.Link
                    key={fieldKey}
                    title={field.label}
                    target={field.value}
                    text={field.value}
                  />
                );
              }
              return (
                <List.Item.Detail.Metadata.Label
                  key={fieldKey}
                  title={field.label}
                  text={field.secret && !revealSecrets ? maskSecret(field.value) : field.value}
                />
              );
            })}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
