import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  List,
  confirmAlert,
  openExtensionPreferences,
  Keyboard,
} from "@raycast/api";
import { useState } from "react";
import Describe from "./describe";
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
  refreshMenuBar,
  removeStyle,
  bumpVolume,
  play,
  stop,
  passiveState,
  showFailure,
  setFavorite,
} from "./lib";
import PlayLink from "./play-link";

const ICONS: Record<string, Icon> = {
  Primordial: Icon.Stars,
  Kindle: Icon.Sun,
  Amnion: Icon.Raindrop,
  Bloom: Icon.Leaf,
  Yours: Icon.Wand,
};

export default function Command() {
  const [state, setState] = useState<State>(passiveState);
  const [filter, setFilter] = useState("all");
  const cur = currentStyle(state);

  const apply = (make: () => State) => {
    try {
      setState(make());
    } catch (e) {
      setState(readState());
      showFailure("Could not play", e);
    }
    refreshMenuBar();
  };
  const reload = () => setState(readState());

  const keep = (s: Style) => {
    if (filter === "all") return true;
    const nz = noiseOf(s);
    return filter === "none" ? !nz : !!nz && nz.color === filter;
  };

  async function remove(s: Style) {
    const ok = await confirmAlert({
      title: "Remove " + s.label + "?",
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (ok) apply(() => removeStyle(s.id));
  }

  const item = (s: Style, group: string) => {
    const nz = noiseOf(s);
    const on = s.id === cur.id;
    const fav = state.favs.indexOf(s.id) >= 0;
    const link = linkOf(s);
    return (
      <List.Item
        key={group + s.id}
        icon={
          on && state.playing
            ? { source: Icon.Waveform, tintColor: Color.Green }
            : link
              ? Icon.Link
              : ICONS[s.group] || Icon.Music
        }
        title={s.label}
        subtitle={s.desc}
        keywords={[s.group, s.id].concat(nz ? [NOISE[nz.color].name, "noise"] : [])}
        accessories={[
          ...(on ? [{ tag: state.playing ? { value: "Playing", color: Color.Green } : { value: "Last Played" } }] : []),
          ...(nz
            ? [
                {
                  tag: { value: NOISE[nz.color].name + " " + nz.top, color: NOISE[nz.color].color },
                  tooltip: NOISE[nz.color].name + " noise, up to " + nz.top,
                },
              ]
            : []),
          ...(fav ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Favorite" }] : []),
        ]}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {on && state.playing ? (
                <Action title="Stop Music" icon={Icon.Stop} onAction={() => apply(() => stop())} />
              ) : (
                <Action title={"Play " + s.label} icon={Icon.Play} onAction={() => apply(() => pick(s.id))} />
              )}
              <Action
                title={fav ? "Remove from Favorites" : "Add to Favorites"}
                icon={fav ? Icon.StarDisabled : Icon.Star}
                shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                onAction={() => apply(() => setFavorite(s.id, !fav))}
              />
              {on && state.playing ? null : (
                <Action
                  title={state.playing ? "Stop Music" : "Play " + cur.label}
                  icon={state.playing ? Icon.Stop : Icon.Play}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                  onAction={() => apply(() => (state.playing ? stop() : play()))}
                />
              )}
              {link ? <Action.OpenInBrowser url={link.href} shortcut={Keyboard.Shortcut.Common.Open} /> : null}
            </ActionPanel.Section>
            <ActionPanel.Section title={"Volume " + state.volume + "%"}>
              <Action
                title="Volume up"
                icon={Icon.SpeakerUp}
                shortcut={{ modifiers: ["cmd"], key: "=" }}
                onAction={() => apply(() => bumpVolume(5))}
              />
              <Action
                title="Volume Down"
                icon={Icon.SpeakerDown}
                shortcut={{ modifiers: ["cmd"], key: "-" }}
                onAction={() => apply(() => bumpVolume(-5))}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              <Action.Push
                title="Describe Your Own"
                icon={Icon.Wand}
                shortcut={Keyboard.Shortcut.Common.New}
                target={<Describe />}
                onPop={reload}
              />
              <Action.Push
                title="Play Audio Link"
                icon={Icon.Link}
                shortcut={{ modifiers: ["cmd"], key: "l" }}
                target={<PlayLink />}
                onPop={reload}
              />
              {s.group === "Yours" ? (
                <Action
                  title={"Remove " + s.label}
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                  onAction={() => remove(s)}
                />
              ) : null}
              <Action
                title="Open Settings"
                icon={Icon.Gear}
                shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
                onAction={openExtensionPreferences}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      searchBarPlaceholder="Filter styles…"
      searchBarAccessory={
        <List.Dropdown tooltip="Noise" value={filter} onChange={setFilter}>
          <List.Dropdown.Item title="All Styles" value="all" />
          <List.Dropdown.Section title="Noise">
            <List.Dropdown.Item title="White Noise" value="white" />
            <List.Dropdown.Item title="Pink Noise" value="pink" />
            <List.Dropdown.Item title="Brown Noise" value="brown" />
            <List.Dropdown.Item title="Brown-White Noise" value="mix" />
            <List.Dropdown.Item title="No Noise" value="none" />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {grouped(state).map((g) => (
        <List.Section key={g.name} title={g.name} subtitle={String(g.items.filter(keep).length)}>
          {g.items.filter(keep).map((s) => item(s, g.name))}
        </List.Section>
      ))}
    </List>
  );
}
