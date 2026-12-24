import { List } from "@raycast/api";
import { loadModelCatalogSync } from "../config/providers";
import { buildTranslateSystem, isTranslateCommand } from "../lib/command-prompt";
import type { PromptCommand, ManagedCommand } from "../types";

/** Metadata pane for a managed command row in Manage Commands. */
export function CommandDetail({ command }: { command: ManagedCommand }) {
  if (command.kind === "conversation") {
    const defaultViewText =
      command.defaultView === "list" ? "All Chats" : command.defaultView === "detail" ? "Single Chat" : "Last used";
    const launchText = command.launchMode === "new" ? "New Chat" : "Last used";
    const promptText = command.promptMode === "new" ? "New Chat" : "Last used";
    return (
      <List.Item.Detail
        markdown={`## ${command.title}\n\n${command.description}`}
        metadata={
          <List.Item.Detail.Metadata>
            <List.Item.Detail.Metadata.Label title="Default Layout" text={defaultViewText} />
            <List.Item.Detail.Metadata.Label title="Launch Behavior" text={launchText} />
            <List.Item.Detail.Metadata.Label title="Question Launch Behavior" text={promptText} />
          </List.Item.Detail.Metadata>
        }
      />
    );
  }

  const promptCommand: PromptCommand = command;
  let promptMarkdown: string;
  if (isTranslateCommand(promptCommand)) {
    // Show the exact system instruction sent at runtime (base + language rule + extra).
    promptMarkdown = `\`\`\`\n${buildTranslateSystem(promptCommand)}\n\`\`\``;
  } else {
    promptMarkdown = `\`\`\`\n${promptCommand.prompt}\n\`\`\``;
  }

  const firstLang = promptCommand.defaults?.firstLang?.trim();
  const secondLang = promptCommand.defaults?.secondLang?.trim();

  // Auto = "Auto"; Specific = chosen model's display name.
  let modelText = "Auto";
  if (promptCommand.modelMode === "specific" && promptCommand.modelKey) {
    const catalog = loadModelCatalogSync();
    const model = catalog.status === "ready" ? catalog.models.find((m) => m.key === promptCommand.modelKey) : undefined;
    modelText = model?.modelName ?? promptCommand.modelKey;
  }

  const sharedWith = isTranslateCommand(promptCommand)
    ? promptCommand.id === "translate-in-place"
      ? "AI Translate"
      : "AI Translate in Place"
    : undefined;

  return (
    <List.Item.Detail
      markdown={`## ${promptCommand.title}\n\n${promptCommand.description}\n\n### Prompt\n\n${promptMarkdown}`}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Model" text={modelText} />
          {firstLang ? <List.Item.Detail.Metadata.Label title="Primary Language" text={firstLang} /> : null}
          {secondLang ? <List.Item.Detail.Metadata.Label title="Secondary Language" text={secondLang} /> : null}
          {sharedWith ? <List.Item.Detail.Metadata.Label title="Config" text={`Shared with ${sharedWith}`} /> : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
