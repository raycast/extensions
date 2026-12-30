import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { PipelineStep } from "../lib/pipelines";
import { suspiciousLocations } from "../lib/transforms/inspectText";
import { CommandDefinition } from "../lib/types";
import { deliverResult } from "./executor";

interface SuspiciousPositionsViewProps {
  command: CommandDefinition;
  input: string;
  chainSteps?: PipelineStep[];
}

export function SuspiciousPositionsView({ command, input, chainSteps }: SuspiciousPositionsViewProps) {
  const hits = suspiciousLocations(input);
  return (
    <List navigationTitle="Suspicious Characters" searchBarPlaceholder="Filter suspicious positions...">
      {!hits.length ? <List.EmptyView title="No Suspicious Characters" icon={Icon.Checkmark} /> : null}
      {hits.map((hit, index) => (
        <List.Item
          key={`${hit.location}-${index}`}
          title={hit.label}
          subtitle={`${hit.location} · ${hit.context}`}
          icon={Icon.ExclamationMark}
          keywords={[hit.location, hit.label, hit.context]}
          actions={
            <ActionPanel>
              <Action
                title="Copy Line and Column"
                icon={Icon.Clipboard}
                onAction={() =>
                  deliverResult(
                    command,
                    {
                      output: hit.location,
                      history: { input, stepIds: chainSteps?.map((s) => s.commandId) },
                    },
                    "copy",
                  ).catch((error) => showFailureToast(error, { title: "Cannot copy position" }))
                }
              />
              <Action.CopyToClipboard title="Copy Context Snippet" icon={Icon.Text} content={hit.context} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
