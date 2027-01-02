import { Action, ActionPanel, Icon, List } from "@raycast/api";

export interface ImportExportOperationSpec {
  id: string;
  title: string;
  subtitle: string;
  icon: Icon;
  destructive?: boolean;
}

/**
 * The operations reachable from the Manage → Import / Export view, in the order
 * they are listed. Pasting JSON is one row among the others: selecting
 * the row opens the JSON form (an explicit user action), it is never launched
 * automatically when the view opens.
 */
export const IMPORT_EXPORT_OPERATION_SPECS: readonly ImportExportOperationSpec[] = [
  {
    id: "import-json",
    title: "Paste JSON…",
    subtitle: "Paste a configuration JSON string into the form. Nothing is imported until you confirm.",
    icon: Icon.Download,
  },
  {
    id: "import-clipboard",
    title: "Import from Clipboard",
    subtitle: "Replace the configuration with the JSON currently copied to the clipboard.",
    icon: Icon.Clipboard,
    destructive: true,
  },
  {
    id: "export-clipboard",
    title: "Export to Clipboard",
    subtitle: "Copy the current configuration JSON to the clipboard.",
    icon: Icon.Upload,
  },
  {
    id: "refresh-catalog",
    title: "Refresh Catalog",
    subtitle: "Re-scan applications, Raycast commands and script commands on this Mac.",
    icon: Icon.ArrowClockwise,
  },
  {
    id: "reset-defaults",
    title: "Reset to Defaults…",
    subtitle: "Replace all custom sections and items with the starter configuration.",
    icon: Icon.ArrowClockwise,
    destructive: true,
  },
];

interface ImportExportOperation extends ImportExportOperationSpec {
  action: () => void;
}

interface ImportExportViewProps {
  /** Opens the JSON import form (pushed by the parent's navigation). */
  onImportJson: () => void;
  /** Runs the clipboard import flow. */
  onImportClipboard: () => void;
  /** Copies the current configuration JSON to the clipboard. */
  onExport: () => void;
  /** Re-scans the local catalog. */
  onRefresh: () => void;
  /** Replaces the configuration with the starter defaults (with confirmation). */
  onReset: () => void;
}

const OPERATION_ACTIONS: Record<string, (props: ImportExportViewProps) => () => void> = {
  "import-json": (props) => props.onImportJson,
  "import-clipboard": (props) => props.onImportClipboard,
  "export-clipboard": (props) => props.onExport,
  "refresh-catalog": (props) => props.onRefresh,
  "reset-defaults": (props) => props.onReset,
};

export function ImportExportView(props: ImportExportViewProps) {
  const operations: readonly ImportExportOperation[] = IMPORT_EXPORT_OPERATION_SPECS.map((spec) => ({
    ...spec,

    action: OPERATION_ACTIONS[spec.id]!(props),
  }));

  return (
    <List navigationTitle="Import / Export" searchBarPlaceholder="Search operations...">
      {operations.map((operation) => (
        <List.Item
          key={operation.id}
          title={operation.title}
          subtitle={operation.subtitle}
          icon={operation.icon}
          actions={
            <ActionPanel>
              <Action
                title={operation.title}
                icon={operation.icon}
                style={operation.destructive ? Action.Style.Destructive : Action.Style.Regular}
                onAction={operation.action}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
