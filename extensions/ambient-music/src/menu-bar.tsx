import {
  Icon,
  LaunchType,
  MenuBarExtra,
  getPreferenceValues,
  launchCommand,
  open,
  openExtensionPreferences,
} from "@raycast/api";
import { useState } from "react";
import {
  NOISE,
  State,
  Style,
  currentStyle,
  grouped,
  linkOf,
  noiseOf,
  pick,
  readState,
  refreshToggle,
  showFailure,
  removeStyle,
  setVolume,
  play,
  stop,
  bootState,
} from "./lib";

function boot(): State {
  const { state, error, reconciled } = bootState(!!getPreferenceValues<Preferences>().autoplay);
  if (reconciled) refreshToggle();
  if (error) showFailure("Could not start the music", error);
  return state;
}

const about = (s: Style) => {
  const nz = noiseOf(s);
  return s.desc + (nz ? " " + NOISE[nz.color].name + " noise, up to " + nz.top + "." : "");
};

const run = async (name: string) => {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (e) {
    await showFailure("Could not open the command", e);
  }
};

export default function Command() {
  const [state, setState] = useState<State>(boot);
  const prefs = getPreferenceValues<Preferences>();
  const cur = currentStyle(state);
  const link = linkOf(cur);
  const near = Math.round(state.volume / 10) * 10;
  const muted = state.playing && state.volume === 0;
  const title = prefs.menuBarTitle === "name" && state.playing ? cur.label : undefined;
  const apply = (make: () => State) => {
    try {
      setState(make());
    } catch (e) {
      setState(readState());
      showFailure("Could not play", e);
    }
    refreshToggle();
  };

  return (
    <MenuBarExtra
      icon={state.playing ? Icon.Waveform : Icon.Music}
      title={title}
      tooltip={state.playing ? "Ambient Music is playing " + cur.label : "Ambient Music is off"}
    >
      <MenuBarExtra.Section title={state.playing ? "Now playing: " + cur.label : "Music is off"}>
        <MenuBarExtra.Item
          icon={state.playing ? Icon.Stop : Icon.Play}
          title={state.playing ? "Stop Music" : "Play " + cur.label}
          onAction={() => apply(() => (state.playing ? stop() : play()))}
        />
        {muted ? (
          <MenuBarExtra.Item
            icon={Icon.SpeakerOff}
            title="Volume Is 0%: Turn It Up to 30%"
            onAction={() => apply(() => setVolume(30))}
          />
        ) : null}
        <MenuBarExtra.Submenu icon={Icon.SpeakerOn} title={"Volume: " + state.volume + "%"}>
          {[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((v) => (
            <MenuBarExtra.Item
              key={v}
              icon={v === near ? Icon.Checkmark : undefined}
              title={v + "%"}
              onAction={() => apply(() => setVolume(v))}
            />
          ))}
        </MenuBarExtra.Submenu>
        {link ? (
          <MenuBarExtra.Item icon={Icon.Globe} title="Open in Browser" onAction={() => open(cur.url || "")} />
        ) : null}
      </MenuBarExtra.Section>
      {grouped(state).map((g) => (
        <MenuBarExtra.Section key={g.name} title={g.name}>
          {g.items.map((s) => (
            <MenuBarExtra.Item
              key={s.id}
              icon={s.id === cur.id ? (state.playing ? Icon.Waveform : Icon.Checkmark) : undefined}
              title={s.label}
              tooltip={about(s)}
              onAction={() => apply(() => pick(s.id))}
              alternate={
                s.group === "Yours" && g.name === "Yours" ? (
                  <MenuBarExtra.Item
                    icon={Icon.Trash}
                    title={"Remove " + s.label}
                    onAction={() => apply(() => removeStyle(s.id))}
                  />
                ) : undefined
              }
            />
          ))}
        </MenuBarExtra.Section>
      ))}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item icon={Icon.Wand} title="Describe Your Own" onAction={() => run("describe")} />
        <MenuBarExtra.Item icon={Icon.Link} title="Play Audio Link" onAction={() => run("play-link")} />
        <MenuBarExtra.Item icon={Icon.Music} title="Browse Styles" onAction={() => run("styles")} />
        <MenuBarExtra.Item icon={Icon.Gear} title="Settings" onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
