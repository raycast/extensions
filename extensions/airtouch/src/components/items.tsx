import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  openExtensionPreferences,
  Keyboard,
} from "@raycast/api";
import {
  setAirConditioner,
  setZone,
  type AcState,
  type ZoneState,
} from "@oscartbeaumont/airtouch";
import { runControlAction } from "../lib/actions";
import { getConfig } from "../lib/config";
import {
  acIcon,
  acSubtitle,
  formatTemperature,
  modeIcon,
  zoneIcon,
  zoneSubtitle,
} from "../lib/format";
import { TemperatureForm, ZoneDamperForm } from "./forms";
import { FanSpeedList, ModeList } from "./selectors";

interface AcItemProps {
  ac: AcState;
  revalidate: () => void | Promise<void>;
}

export function AcItem({ ac, revalidate }: AcItemProps) {
  const togglePower = async () => {
    const target = ac.on ? "off" : "on";
    const result = await runControlAction(
      target === "on" ? "Turning on…" : "Turning off…",
      () => setAirConditioner(getConfig, { acId: ac.id, power: target }),
      (outcome) => `${outcome.ac.name} turned ${target}`,
    );
    if (result) await revalidate();
  };

  return (
    <List.Item
      title={ac.name}
      subtitle={acSubtitle(ac)}
      icon={acIcon(ac)}
      keywords={[ac.name, ac.mode, ac.power, "ac", "aircon"]}
      accessories={[
        {
          tag: {
            value: formatTemperature(ac.setpoint),
            color: ac.on ? Color.Blue : Color.SecondaryText,
          },
        },
        {
          text:
            ac.temperature === null
              ? "Room —"
              : `Room ${formatTemperature(ac.temperature)}`,
        },
      ]}
      actions={
        <ActionPanel>
          <Action
            title={ac.on ? "Turn off" : "Turn on"}
            icon={Icon.Power}
            onAction={togglePower}
          />
          <ActionPanel.Section title="Settings">
            <Action.Push
              title="Change Temperature…"
              icon={Icon.Temperature}
              target={<TemperatureForm acId={ac.id} onDone={revalidate} />}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "t" },
                Windows: { modifiers: ["ctrl"], key: "t" },
              }}
            />
            <Action.Push
              title="Change Mode…"
              icon={modeIcon(ac.mode)}
              target={<ModeList acId={ac.id} onDone={revalidate} />}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "m" },
                Windows: { modifiers: ["ctrl", "shift"], key: "m" },
              }}
            />
            <Action.Push
              title="Change Fan Speed…"
              icon={Icon.Wind}
              target={<FanSpeedList acId={ac.id} onDone={revalidate} />}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "f" },
                Windows: { modifiers: ["ctrl", "shift"], key: "f" },
              }}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              onAction={revalidate}
              shortcut={Keyboard.Shortcut.Common.Refresh}
            />
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

interface ZoneItemProps {
  zone: ZoneState;
  revalidate: () => void | Promise<void>;
}

export function ZoneItem({ zone, revalidate }: ZoneItemProps) {
  const togglePower = async () => {
    const target = zone.on ? "off" : "on";
    const result = await runControlAction(
      target === "on" ? `Opening ${zone.name}…` : `Closing ${zone.name}…`,
      () => setZone(getConfig, { zone: zone.id, power: target }),
      (outcome) =>
        `${outcome.zone.name} ${target === "on" ? "opened" : "closed"}`,
    );
    if (result) await revalidate();
  };

  return (
    <List.Item
      title={zone.name}
      subtitle={zoneSubtitle(zone)}
      icon={zoneIcon(zone)}
      keywords={[zone.name, "zone", "room", "damper"]}
      accessories={[
        {
          tag: {
            value: `${zone.damper}%`,
            color: zone.on ? Color.Blue : Color.SecondaryText,
          },
        },
        zone.spillActive
          ? { tag: { value: "Spill", color: Color.Orange } }
          : { text: zone.on ? "On" : "Off" },
      ]}
      actions={
        <ActionPanel>
          <Action
            title={zone.on ? "Turn Zone off" : "Turn Zone on"}
            icon={Icon.Power}
            onAction={togglePower}
          />
          <ActionPanel.Section title="Damper">
            <Action.Push
              title="Set Damper…"
              icon={Icon.SettingsSlider}
              target={<ZoneDamperForm zoneId={zone.id} onDone={revalidate} />}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "d" },
                Windows: { modifiers: ["ctrl"], key: "d" },
              }}
            />
            <Action
              title="Open Damper Fully (100%)"
              icon={Icon.ArrowUp}
              onAction={async () => {
                const result = await runControlAction(
                  `Opening ${zone.name} damper…`,
                  () => setZone(getConfig, { zone: zone.id, damper: 100 }),
                  (outcome) => `${outcome.zone.name} damper set to 100%`,
                );
                if (result) await revalidate();
              }}
            />
            <Action
              title="Close Damper (0%)"
              icon={Icon.ArrowDown}
              onAction={async () => {
                const result = await runControlAction(
                  `Closing ${zone.name} damper…`,
                  () => setZone(getConfig, { zone: zone.id, damper: 0 }),
                  (outcome) => `${outcome.zone.name} damper set to 0%`,
                );
                if (result) await revalidate();
              }}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              onAction={revalidate}
              shortcut={Keyboard.Shortcut.Common.Refresh}
            />
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
