import { List } from "@raycast/api";
import type { ManagedCommand } from "../types";
import { getCommandFields } from "./command-fields";

/** Detail pane driven by the same ordered field table as EditCommandForm. */
export function CommandDetail({ command }: { command: ManagedCommand }) {
  const fields = getCommandFields(command);
  const promptField = fields.find((field) => field.detail === "markdown");
  const metadataFields = fields.filter((field) => field.detail === "metadata" && field.detailValue !== undefined);

  const sections = [`## ${command.title}`, command.description];
  if (promptField?.detailValue) {
    sections.push(`### ${promptField.title}`, `\`\`\`\n${promptField.detailValue}\n\`\`\``);
  }

  return (
    <List.Item.Detail
      markdown={sections.join("\n\n")}
      metadata={
        <List.Item.Detail.Metadata>
          {metadataFields.map((field) => (
            <List.Item.Detail.Metadata.Label key={field.key} title={field.title} text={field.detailValue} />
          ))}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
