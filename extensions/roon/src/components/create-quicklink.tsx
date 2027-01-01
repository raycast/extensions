import { Action, ActionPanel, Icon, type Keyboard } from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import type { Kind, Link, Music } from "../music";
import { quicklinkName } from "../quicklink";
import { savedZone, type Zone } from "../view";

const ICONS: Partial<Record<Kind, Icon>> = {
  album: Icon.Cd,
  playlist: Icon.BulletPoints,
  station: Icon.Livestream,
};
const SHORTCUT: Keyboard.Shortcut = { modifiers: ["cmd", "shift"], key: "l" };

export function CreateQuicklink({ music, zones }: { music: Music; zones: Zone[] }) {
  const quicklink = (zone?: Zone) => {
    const context: Link = { ...music, zone: zone && savedZone(zone) };
    return {
      name: quicklinkName(music, zone?.display_name),
      icon: ICONS[music.kind],
      link: createDeeplink({ command: "play-quicklink", context }),
    };
  };
  const props = { title: "Create Quicklink", icon: Icon.Link, shortcut: SHORTCUT };

  // Without a choice the link names no zone, so that it still works when there are more.
  if (zones.length < 2) return <Action.CreateQuicklink {...props} quicklink={quicklink()} />;
  return (
    <ActionPanel.Submenu {...props}>
      <ActionPanel.Section>
        <Action.CreateQuicklink title="Current Zone" icon={Icon.Wand} quicklink={quicklink()} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {zones.map((zone) => (
          <Action.CreateQuicklink
            key={zone.zone_id}
            title={zone.display_name}
            icon={Icon.Speaker}
            quicklink={quicklink(zone)}
          />
        ))}
      </ActionPanel.Section>
    </ActionPanel.Submenu>
  );
}
