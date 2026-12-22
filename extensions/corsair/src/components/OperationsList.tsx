import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";

import { appIcon, appName } from "../lib/apps";
import { listOperations } from "../lib/corsair";
import { parseOperations } from "../lib/operations";
import { CorsairSection } from "./actions";
import { ErrorEmptyView } from "./ErrorView";

const RISK_COLORS: Record<string, Color> = {
  read: Color.Green,
  write: Color.Orange,
  destructive: Color.Red,
};

export function OperationsList({ app }: { app: string }) {
  const [search, setSearch] = useState("");
  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (id: string, q: string) => {
      const reply = await listOperations(id, q.trim() || undefined);
      return parseOperations(Object.values(reply.operations ?? {}).join("\n\n"));
    },
    [app, search],
    { keepPreviousData: true, failureToastOptions: { title: `Couldn't list ${appName(app)} actions` } },
  );
  const ops = data ?? [];
  const withInput = ops.some((o) => o.input);

  return (
    <List
      isLoading={isLoading}
      throttle
      navigationTitle={`${appName(app)} Actions`}
      searchBarPlaceholder={`What do you want to do in ${appName(app)}?`}
      onSearchTextChange={setSearch}
      isShowingDetail={withInput}
    >
      {error && !data ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={appIcon(app)}
          title="No matching actions"
          description="Describe what you want to do, like 'create issue'."
        />
      )}
      {ops.map((op) => (
        <List.Item
          key={op.path}
          icon={appIcon(app)}
          title={op.description || op.path}
          subtitle={withInput || !op.description ? undefined : op.path}
          accessories={[
            ...(op.cost ? [{ text: op.cost }] : []),
            { tag: { value: op.risk, color: RISK_COLORS[op.risk] ?? Color.SecondaryText } },
          ]}
          detail={
            <List.Item.Detail
              markdown={`**${op.path}**\n\n${op.description}\n\n\`\`\`ts\n${op.input ?? op.needs ?? ""}\n\`\`\``}
            />
          }
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Action Path" content={op.path} />
              {op.input && <Action.CopyToClipboard title="Copy Input Shape" content={op.input} />}
              <CorsairSection onRefresh={revalidate} />
            </ActionPanel>
          }
        />
      ))}
      {!search && ops.length > 0 && (
        <List.Item
          icon={Icon.Info}
          title="Type what you want to do to see each action's inputs"
          actions={
            <ActionPanel>
              <CorsairSection onRefresh={revalidate} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
