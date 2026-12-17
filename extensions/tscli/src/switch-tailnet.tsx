import { Action, ActionPanel, Icon, Image, List, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import {
  getStoredActiveTailnet,
  invalidateCache,
  listProfiles,
  listTailnets,
  setStoredActiveTailnet,
} from "./api/tscli";

/**
 * COMPARISON #4 — Switch Tailnet (🔁 replaces official Switch Account).
 * Selection is stored in extension-scoped async storage and injected as `-n`
 * per call; never rewrites the user's tscli global active profile (ADR-0005).
 */
export default function SwitchTailnet() {
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const [profiles, tailnets, active] = await Promise.all([
      listProfiles().catch(() => []),
      listTailnets().catch(() => []),
      getStoredActiveTailnet(),
    ]);
    const names = [
      ...new Set([...profiles.map((p) => p.tailnet || p.name), ...tailnets, ...profiles.map((p) => p.name)]),
    ].filter(Boolean);
    return { profiles, names, active };
  }, []);

  if (error) {
    return (
      <List>
        <List.Section title="Switch Tailnet">
          <List.Item
            title="Could not load tailnets"
            subtitle={String(error).split("\n")[0]}
            icon={Icon.ExclamationMark}
            actions={undefined}
          />
        </List.Section>
      </List>
    );
  }

  const { profiles, names, active } = data ?? { profiles: [], names: [] as string[], active: undefined };
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter tailnets…">
      <List.Section title="Tailnet scope for this extension">
        <SwitchItem
          title="Use tscli default (no override)"
          subtitle={
            active ? `Currently overriding with "${active}"` : "Already following your tscli config / TAILSCALE_TAILNET"
          }
          icon={Icon.Gear}
          selected={!active}
          onPick={async () => {
            const ok = await setStoredActiveTailnet(null);
            invalidateCache();
            await showHUD(
              ok ? "Tailnet override cleared" : "Storage unavailable — use the tailnetOverride preference instead",
            );
            void revalidate();
          }}
        />
      </List.Section>
      <List.Section title={`Configured tailnets · ${names.length}`}>
        {names.map((name) => (
          <SwitchItem
            key={name}
            title={name}
            subtitle={profileHint(profiles, name)}
            icon={Icon.Network}
            selected={active === name}
            onPick={async () => {
              const ok = await setStoredActiveTailnet(name);
              invalidateCache();
              await showHUD(
                ok
                  ? `Extension now scoped to ${name}`
                  : "Storage unavailable — set the tailnetOverride preference instead",
              );
              void revalidate();
            }}
          />
        ))}
      </List.Section>
    </List>
  );
}

function profileHint(
  profiles: { name: string; tailnet?: string; active?: boolean; authType?: string }[],
  name: string,
): string {
  const p = profiles.find((x) => x.name === name || x.tailnet === name);
  const bits: string[] = [];
  if (p?.active) bits.push("tscli default");
  if (p?.authType) bits.push(`auth: ${p.authType}`);
  return bits.join(" · ") || "tscli profile";
}

function SwitchItem(props: {
  title: string;
  subtitle: string;
  icon: Image.ImageLike;
  selected: boolean;
  onPick: () => void;
}) {
  const { title, subtitle, icon, selected, onPick } = props;
  return (
    <List.Item
      title={title}
      subtitle={subtitle}
      icon={icon}
      accessories={selected ? [{ text: "active", icon: Icon.Checkmark }] : undefined}
      actions={
        <ActionPanel>
          <Action title={selected ? "Re-Apply Selection" : `Use "${title}"`} icon={Icon.Checkmark} onAction={onPick} />
        </ActionPanel>
      }
    />
  );
}
