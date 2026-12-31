import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { UnifiedJobTemplate } from "../common/awx";

export type TypeFilter = "all" | UnifiedJobTemplate["type"];

const FILTERS: { value: TypeFilter; title: string; icon: Icon; key: Keyboard.KeyEquivalent }[] = [
  { value: "all", title: "All Templates", icon: Icon.AppWindowGrid2x2, key: "1" },
  { value: "workflow_job_template", title: "Workflows", icon: Icon.Layers, key: "2" },
  { value: "job_template", title: "Job Templates", icon: Icon.Terminal, key: "3" },
];

/** The type filter's value, remembered per command between launches. */
export function useTypeFilter(storageKey: string) {
  return useCachedState<TypeFilter>(storageKey, "all");
}

/** The `type` query parameter for /unified_job_templates/. */
export function typeParam(filter: TypeFilter): string {
  return filter === "all" ? "job_template,workflow_job_template" : filter;
}

export function matchesTypeFilter(filter: TypeFilter, type: string): boolean {
  return filter === "all" || filter === type;
}

export function searchPlaceholder(filter: TypeFilter, verb = "Search"): string {
  if (filter === "workflow_job_template") return `${verb} workflows…`;
  if (filter === "job_template") return `${verb} job templates…`;
  return `${verb} workflows and job templates…`;
}

/** Search bar dropdown; ⌘P opens it from the keyboard. */
export function TypeFilterDropdown({ value, onChange }: { value: TypeFilter; onChange: (v: TypeFilter) => void }) {
  return (
    <List.Dropdown tooltip="Filter by Type" value={value} onChange={(v) => onChange(v as TypeFilter)}>
      {FILTERS.map((f) => (
        <List.Dropdown.Item key={f.value} title={f.title} value={f.value} icon={f.icon} />
      ))}
    </List.Dropdown>
  );
}

/** Actions that switch the filter with ⌘1 / ⌘2 / ⌘3 (Ctrl on Windows), without opening the dropdown. */
export function TypeFilterActions({ value, onChange }: { value: TypeFilter; onChange: (v: TypeFilter) => void }) {
  return (
    <ActionPanel.Section title="Filter by Type">
      {FILTERS.map((f) => (
        <Action
          key={f.value}
          title={`Show ${f.title}`}
          icon={f.value === value ? { source: Icon.CheckCircle, tintColor: Color.Green } : f.icon}
          shortcut={{ macOS: { modifiers: ["cmd"], key: f.key }, Windows: { modifiers: ["ctrl"], key: f.key } }}
          onAction={() => onChange(f.value)}
        />
      ))}
    </ActionPanel.Section>
  );
}
