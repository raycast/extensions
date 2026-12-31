import { Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { groupModelsByProvider } from "../lib/model";
import { aggregateByProvider, loadUsage } from "../storage/model-usage";
import type { ModelRef } from "../types";

interface ModelDropdownProps {
  models: ModelRef[];
  value: string | null;
  onChange: (value: string) => void;
  testResults?: Record<string, boolean>;
}

export function ModelDropdown({ models, value, onChange, testResults }: ModelDropdownProps) {
  // Model usage is optional context; fall back to config order if it can't load.
  const { data: usage } = usePromise(loadUsage, [], { onError: () => {} });
  const usageByProvider = useMemo(() => aggregateByProvider(usage ?? {}), [usage]);

  const groups = useMemo(() => {
    const grouped = groupModelsByProvider(models);
    // Most-recently-used provider first; unused groups keep config order.
    return new Map(
      [...grouped.entries()].sort((a, b) => {
        const aTime = usageByProvider[a[0]]?.lastUsedAt ?? 0;
        const bTime = usageByProvider[b[0]]?.lastUsedAt ?? 0;
        return bTime - aTime;
      }),
    );
  }, [models, usageByProvider]);

  if (models.length === 0) {
    return (
      <List.Dropdown tooltip="Select Model" value="__empty__">
        <List.Dropdown.Item title="No models yet" value="__empty__" icon={Icon.Warning} />
      </List.Dropdown>
    );
  }

  const selectedValue = value && models.some((model) => model.key === value) ? value : models[0].key;

  return (
    <List.Dropdown tooltip="Select Model" value={selectedValue} onChange={onChange} placeholder="Search models">
      {Array.from(groups.entries()).map(([providerId, group]) => (
        <List.Dropdown.Section key={providerId} title={group.name}>
          {group.models.map((model) => {
            const ok = testResults?.[model.key];
            const icon =
              ok === true
                ? { source: Icon.Checkmark, tintColor: Color.Green }
                : ok === false
                  ? { source: Icon.Xmark, tintColor: Color.Red }
                  : undefined;
            return <List.Dropdown.Item key={model.key} title={model.modelName} value={model.key} icon={icon} />;
          })}
        </List.Dropdown.Section>
      ))}
    </List.Dropdown>
  );
}
