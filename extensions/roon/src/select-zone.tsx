import { Action, ActionPanel, Icon, List, showToast } from "@raycast/api";
import { NotConnected } from "./components/not-connected";
import { refreshMenuBar, showFailure } from "./run";
import { saveZone } from "./store";
import { useRoon } from "./use-roon";
import { volumeLabel, type Zone } from "./view";

const STATES = { playing: "Playing", loading: "Loading", paused: "Paused", stopped: undefined };

export default function SelectZone() {
  const { roon, zone: current, preferred, setPreferred, isLoading } = useRoon();

  const select = async (name: string | undefined) => {
    await saveZone(name);
    setPreferred(name);
    refreshMenuBar();
    await showToast({ title: name ? `Using ${name}` : "Following the Playing Zone" });
  };
  const move = async (to: Zone) => {
    try {
      await roon!.transfer(current!, to);
      if (preferred) {
        await saveZone(to.display_name);
        setPreferred(to.display_name);
        // Roon reports the move a moment later, so refreshing the menu bar now would find the new zone empty.
      }
      await showToast({ title: `Moved to ${to.display_name}` });
    } catch (error) {
      await showFailure(error);
    }
  };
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
        accessories={preferred ? [] : selected}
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
              icon: zone.outputs?.every((output) => output.volume?.is_muted) ? Icon.SpeakerOff : Icon.SpeakerHigh,
              tooltip: "Volume",
            },
            ...(preferred === zone.display_name ? selected : []),
          ]}
          actions={
            <ActionPanel>
              <Action title="Use This Zone" icon={Icon.Checkmark} onAction={() => select(zone.display_name)} />
              {current && current.zone_id !== zone.zone_id ? (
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
