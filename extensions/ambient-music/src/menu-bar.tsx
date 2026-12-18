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
  hostAlive,
  linkOf,
  noiseOf,
  pick,
  readState,
  refreshToggle,
  removeStyle,
  setVolume,
  stuck,
  sync,
  toggle,
  writeState,
} from "./lib";

function boot(): State {
  const state = readState();
  stuck(state);
  if (state.playing && !hostAlive() && !getPreferenceValues<Preferences>().autoplay)
    return writeState({ playing: false });
  sync(state);
  return state;
}

const about = (s: Style) => {
  const nz = noiseOf(s);
  return s.desc + (nz ? " " + NOISE[nz.color].name + " noise, up to " + nz.top + "." : "");
};

const run = (name: string) => launchCommand({ name, type: LaunchType.UserInitiated });

export default function Command() {
  const [state, setState] = useState<State>(boot);
  const prefs = getPreferenceValues<Preferences>();
  const cur = currentStyle(state);
  const link = linkOf(cur);
  const system = !!link && link.t === "au";
  const near = Math.round(state.volume / 10) * 10;
  const muted = state.playing && !system && state.volume === 0;
  const title = prefs.menuBarTitle === "name" && state.playing ? cur.label : undefined;
  const apply = (next: State) => {
    setState(next);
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
          onAction={() => apply(toggle())}
        />
        {muted ? (
          <MenuBarExtra.Item
            icon={Icon.SpeakerOff}
            title="Volume Is 0%: Turn It Up to 30%"
            onAction={() => apply(setVolume(30))}
          />
        ) : null}
        {system ? (
          <MenuBarExtra.Item
            icon={Icon.SpeakerOn}
            title="Volume: System"
            tooltip="This link plays at full volume; use your system volume"
          />
        ) : (
          <MenuBarExtra.Submenu icon={Icon.SpeakerOn} title={"Volume: " + state.volume + "%"}>
            {[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((v) => (
              <MenuBarExtra.Item
                key={v}
                icon={v === near ? Icon.Checkmark : undefined}
                title={v + "%"}
                onAction={() => apply(setVolume(v))}
              />
            ))}
          </MenuBarExtra.Submenu>
        )}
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
              onAction={() => apply(pick(s.id))}
              alternate={
                s.group === "Yours" && g.name === "Yours" ? (
                  <MenuBarExtra.Item
                    icon={Icon.Trash}
                    title={"Remove " + s.label}
                    onAction={() => apply(removeStyle(s.id))}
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
