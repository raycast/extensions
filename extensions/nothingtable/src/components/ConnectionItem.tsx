import {
  Action,
  ActionPanel,
  closeMainWindow,
  Color,
  getPreferenceValues,
  Icon,
  List,
  openExtensionPreferences,
  Keyboard,
} from "@raycast/api";
import { openApp, openConnection } from "../lib/app";
import { capitalize, ENGINES, subtitle, type Connection } from "../lib/connections";
import { plate } from "../lib/plate";

function accessories(c: Connection, showEngine: boolean): List.Item.Accessory[] {
  const out: List.Item.Accessory[] = [];
  if (c.overSsh) out.push({ tag: "SSH", tooltip: "Over an SSH tunnel" });
  if (c.safeMode === "readonly") out.push({ icon: Icon.Lock, tooltip: "Safe mode: read-only" });
  if (c.safeMode === "confirm") out.push({ icon: Icon.Shield, tooltip: "Safe mode: confirms every write" });
  if (showEngine) out.push({ text: ENGINES[c.engine].name });
  // As in the app, only production is set apart.
  if (c.environment)
    out.push({
      tag:
        c.environment === "production"
          ? { value: capitalize(c.environment), color: Color.Red }
          : capitalize(c.environment),
    });
  return out;
}

export function ConnectionItem({ connection: c, onOpened }: { connection: Connection; onOpened?: () => void }) {
  const { showEngine, searchByGroupName, defaultAction } = getPreferenceValues<Preferences.SearchConnections>();
  const go = (newWindow: boolean) => async () => {
    if (await openConnection(c.id, newWindow)) {
      onOpened?.();
      await closeMainWindow();
    }
  };
  const here = <Action key="here" title="Open Connection" icon={Icon.ArrowRightCircle} onAction={go(false)} />;
  const fresh = <Action key="new" title="Open in New Window" icon={Icon.Window} onAction={go(true)} />;
  const [first, second] = defaultAction === "new" ? [fresh, here] : [here, fresh];
  const keywords = [ENGINES[c.engine].name, ENGINES[c.engine].mark, c.environment ?? "", c.address, c.database ?? ""];
  if (searchByGroupName && c.groupName) keywords.push(c.groupName);

  return (
    <List.Item
      id={c.id}
      title={c.name}
      subtitle={subtitle(c)}
      icon={plate(c)}
      keywords={keywords.filter(Boolean)}
      accessories={accessories(c, showEngine)}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {first}
            {second}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.CopyToClipboard title="Copy Address" content={c.address} shortcut={Keyboard.Shortcut.Common.Copy} />
            <Action.CopyToClipboard
              title="Copy Name"
              content={c.name}
              shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Open NothingTable"
              icon={Icon.AppWindow}
              shortcut={Keyboard.Shortcut.Common.Open}
              onAction={openApp}
            />
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
              onAction={openExtensionPreferences}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
