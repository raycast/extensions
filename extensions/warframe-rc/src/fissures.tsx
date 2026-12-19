import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { getFissures, getPlatform } from "./lib/api";
import { FISSURE_TIER_ORDER, formatEta } from "./lib/format";
import { fissureTierImageSource } from "./lib/images";
import type { Fissure } from "./types";

type Filter = "all" | "normal" | "steel";

function fissureKey(fissure: Fissure): string {
  return fissure.id || `${fissure.node}-${fissure.tier}-${fissure.expiry}`;
}

export default function Command() {
  const [filter, setFilter] = useState<Filter>("all");
  const platform = getPlatform();
  const { isLoading, data, error, revalidate } = useCachedPromise(getFissures, [platform], {
    keepPreviousData: true,
  });

  const grouped = useMemo(() => {
    const fissures = (data ?? []).filter((fissure) => {
      if (filter === "steel") return fissure.isHard;
      if (filter === "normal") return !fissure.isHard;
      return true;
    });

    const byTier = new Map<string, Fissure[]>();
    for (const fissure of fissures) {
      const tier = fissure.tier || "Unknown";
      const list = byTier.get(tier) ?? [];
      list.push(fissure);
      byTier.set(tier, list);
    }

    const orderedTiers = [
      ...FISSURE_TIER_ORDER.filter((tier) => byTier.has(tier)),
      ...[...byTier.keys()].filter((tier) => !FISSURE_TIER_ORDER.includes(tier)).sort(),
    ];

    return orderedTiers.map((tier) => ({
      tier,
      fissures: (byTier.get(tier) ?? []).sort((a, b) => new Date(a.expiry).getTime() - new Date(b.expiry).getTime()),
    }));
  }, [data, filter]);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter fissures…"
      searchBarAccessory={
        <List.Dropdown tooltip="Mission path" value={filter} onChange={(value) => setFilter(value as Filter)}>
          <List.Dropdown.Item title="All" value="all" />
          <List.Dropdown.Item title="Normal" value="normal" />
          <List.Dropdown.Item title="Steel Path" value="steel" />
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load fissures"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : !isLoading && grouped.every((group) => group.fissures.length === 0) ? (
        <List.EmptyView icon={Icon.Tray} title="No active fissures" description="Try another filter or refresh." />
      ) : (
        grouped.map((group) => (
          <List.Section key={group.tier} title={group.tier} subtitle={`${group.fissures.length}`}>
            {group.fissures.map((fissure) => (
              <List.Item
                key={fissureKey(fissure)}
                title={fissure.node}
                subtitle={`${fissure.missionType} · ${fissure.enemy}`}
                icon={fissureTierImageSource(fissure.tier, fissure.isHard)}
                accessories={[
                  ...(fissure.isHard ? [{ tag: { value: "Steel Path", color: Color.Orange } }] : []),
                  ...(fissure.isStorm ? [{ tag: { value: "Storm", color: Color.Purple } }] : []),
                  { text: formatEta(fissure.expiry), icon: Icon.Clock },
                ]}
                actions={
                  <ActionPanel>
                    <Action.CopyToClipboard title="Copy Node" content={fissure.node} />
                    <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ))
      )}
    </List>
  );
}
