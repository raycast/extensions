import { Detail, Icon } from "@raycast/api";
import { environment } from "@raycast/api";
import type { Catalog } from "../domain/catalog";
import type { HubConfig } from "../domain/types";
import { defaultExtensionsRoot, defaultScriptsRoot } from "../discovery/paths";

interface DiagnosticsProps {
  config?: HubConfig;
  catalog: Catalog;
  catalogError?: string;
  storageError?: string;
  configWarnings: readonly string[];
}

function listOrNone(values: readonly string[]): string {
  return values.length > 0 ? values.map((value) => `- ${value}`).join("\n") : "_None._";
}

export function Diagnostics({ config, catalog, catalogError, storageError, configWarnings }: DiagnosticsProps) {
  const warnings = [...configWarnings, ...catalog.warnings];
  const markdown = [
    "# Command Hub diagnostics",
    "",
    `- Raycast version: ${environment.raycastVersion}`,
    `- Extension: ${environment.extensionName}`,
    `- Catalog scanned: ${catalog.scannedAt}`,
    `- Sections: ${config?.sections.length ?? "—"}`,
    `- Items: ${config?.items.length ?? "—"}`,
    "",
    "## Discovery",
    "",
    `- Applications: ${catalog.applications.length}`,
    `- Raycast commands: ${catalog.commands.length}`,
    `- Script commands: ${catalog.scripts.length}`,
    `- Extension manifests: \`${defaultExtensionsRoot()}\``,
    `- Script commands: \`${defaultScriptsRoot()}\``,
    "",
    storageError ? `## Storage error\n\n${storageError}\n` : "",
    catalogError ? `## Catalog error\n\n${catalogError}\n` : "",
    "## Warnings and limitations",
    "",
    listOrNone(warnings),
    "",
    "Raycast does not expose whether an installed extension or command is disabled. Script directories other than the default are not scanned.",
  ]
    .filter((line) => line !== "")
    .join("\n");

  return (
    <Detail
      navigationTitle="Command Hub Diagnostics"
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Applications" text={String(catalog.applications.length)} />
          <Detail.Metadata.Label title="Raycast commands" text={String(catalog.commands.length)} />
          <Detail.Metadata.Label title="Script commands" text={String(catalog.scripts.length)} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Sections" text={String(config?.sections.length ?? 0)} icon={Icon.Folder} />
          <Detail.Metadata.Label title="Items" text={String(config?.items.length ?? 0)} icon={Icon.List} />
        </Detail.Metadata>
      }
    />
  );
}
