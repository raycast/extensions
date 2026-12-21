import { List, Icon } from "@raycast/api";
import { ReactNode } from "react";

type ErrorMetadataProps = {
  error?: Error | string;
  isLoading?: boolean;
  noDataMessage?: string;
  noDataSubMessage?: string;
};

export function ErrorMetadata({ error, isLoading, noDataMessage, noDataSubMessage }: ErrorMetadataProps): ReactNode {
  if (error) {
    return (
      <List.Item.Detail.Metadata>
        <List.Item.Detail.Metadata.Label title="Error" text="Couldn't read usage" icon={Icon.ExclamationMark} />
        <List.Item.Detail.Metadata.Label title="Reason" text={typeof error === "string" ? error : error.message} />
      </List.Item.Detail.Metadata>
    );
  }

  if (noDataMessage) {
    return (
      <List.Item.Detail.Metadata>
        <List.Item.Detail.Metadata.Label
          title="Status"
          text={isLoading ? "Loading usage data…" : noDataMessage}
          icon={isLoading ? Icon.Clock : Icon.Circle}
        />
        {!isLoading && noDataSubMessage && (
          <>
            <List.Item.Detail.Metadata.Separator />
            <List.Item.Detail.Metadata.Label title="Note" text={noDataSubMessage} />
          </>
        )}
      </List.Item.Detail.Metadata>
    );
  }

  return null;
}
