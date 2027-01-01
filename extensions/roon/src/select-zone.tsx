import { Action, ActionPanel, Icon, List, showToast } from "@raycast/api";
import { NotConnected } from "./components/not-connected";
import { refreshMenuBar, showFailure } from "./run";
import { useRoon } from "./use-roon";
import { findZone, volumeLabel, type Zone } from "./view";
import { isMuted } from "./volume";

const STATES = { playing: "Playing", loading: "Loading", paused: "Paused", stopped: undefined };

export default function SelectZone() {
  const { roon, zone: current, chosen, choose, remember, isLoading } = useRoon();

  const select = async (zone: Zone | undefined) => {
    await choose(zone);
    refreshMenuBar();
    await showToast({ title: zone ? `Using ${zone.display_name}` : "Following the Playing Zone" });
  };
  const move = async (to: Zone) => {
    try {
      await roon!.transfer(current!, to);
      if (chosen) await choose(to);
      await remember(to);
      refreshMenuBar();
      await showToast({ title: `Moved to ${to.display_name}` });
    } catch (error) {
      await showFailure(error);
    }
  };
  const chosenZone = roon && findZone(roon.zones, chosen);
  const selected = [{ icon: Icon.Checkmark, tooltip: "Selected" }];

  if (!roon)
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Filter zones">
        {isLoading ? null : <NotConnected />}
      </List>
    );
  return (
    <List searchBarPlaceholder="Filter zones">
      <List.Item
        title="Automatic"
        subtitle="Follow the zone that is playing"
        icon={Icon.Wand}
        accessories={
          chosen ? [] : [...(current ? [{ text: current.display_name, tooltip: "Current Zone" }] : []), ...selected]
        }
        actions={
          <ActionPanel>
            <Action title="Use Automatic" icon={Icon.Checkmark} onAction={() => select(undefined)} />
          </ActionPanel>
        }
      />
      {roon.zones.map((zone) => (
        <List.Item
          key={zone.zone_id}
          title={zone.display_name}
          subtitle={zone.now_playing?.three_line.line1}
          icon={Icon.Speaker}
          accessories={[
            { text: STATES[zone.state] },
            {
              text: zone.outputs?.map(volumeLabel).join(", "),
              icon: isMuted(zone) ? Icon.SpeakerOff : Icon.SpeakerHigh,
              tooltip: "Volume",
            },
            ...(zone === chosenZone ? selected : []),
          ]}
          actions={
            <ActionPanel>
              <Action title="Use This Zone" icon={Icon.Checkmark} onAction={() => select(zone)} />
              {current?.now_playing && current !== zone ? (
                <Action
                  title={`Move Music Here from ${current.display_name}`}
                  icon={Icon.Switch}
                  onAction={() => move(zone)}
                />
              ) : null}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
