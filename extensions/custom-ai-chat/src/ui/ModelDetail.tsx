import { Color, List } from "@raycast/api";
import { maskApiKey } from "../lib/api-key-options";
import type { ConnectionResult } from "../lib/test-connection";
import type { UsageEntry } from "../storage/model-usage";
import type { ModelRef } from "../types";

interface ModelDetailProps {
  model: ModelRef;
  result?: ConnectionResult;
  usage?: UsageEntry;
  configPath: string;
}

/** Metadata pane for a model row in Manage Models. */
export function ModelDetail({ model, result, usage, configPath }: ModelDetailProps) {
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          {model.modelName !== model.modelId && (
            <List.Item.Detail.Metadata.Label title="Display Name" text={model.modelName} />
          )}
          <List.Item.Detail.Metadata.Label title="Model ID" text={model.modelId} />
          <List.Item.Detail.Metadata.Label title="Group" text={model.providerName} />
          <List.Item.Detail.Metadata.Label title="Base URL" text={model.baseUrl} />
          <List.Item.Detail.Metadata.Label title="API Key" text={model.apiKey ? maskApiKey(model.apiKey) : "None"} />
          <List.Item.Detail.Metadata.Label
            title="Status"
            text={
              result
                ? {
                    value: result.ok ? "Connection OK" : result.message,
                    color: result.ok ? Color.Green : Color.Red,
                  }
                : { value: "Not tested", color: Color.SecondaryText }
            }
          />
          <List.Item.Detail.Metadata.Label title="Request Count" text={String(usage?.count ?? 0)} />
          <List.Item.Detail.Metadata.Label
            title="Token Usage"
            text={(usage?.totalTokens ?? 0).toLocaleString("en-US")}
          />
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label title="Config" text={configPath} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
