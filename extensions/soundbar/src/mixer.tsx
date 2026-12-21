import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useEffect, useState } from "react";
import { Unavailable } from "./lib/components";
import { changer, useSoundBar } from "./lib/live";
import {
  appIcon,
  batteryText,
  clock,
  connectionText,
  deviceIcon,
  equalizerColor,
  fineColor,
  levelAccessory,
  levelBars,
  micColor,
  mutedColor,
  percent,
  slider,
  songApp,
  songCover,
  tint,
  useAppPaths,
} from "./lib/look";
import { openMixer, showFailure, soundbar, wholeNumber } from "./lib/soundbar";
import { AppSound, Devices, Done, Profiles, Song, Status } from "./lib/types";
import OutputCommand from "./output";

const APP_LEVELS = [0, 25, 50, 75, 100, 125, 150, 200];
const MAC_LEVELS = [0, 10, 25, 40, 50, 60, 75, 100];

/** Every app with sound open, the ones playing first, then the Mac's own output and microphone. */
/** A deeplink or quicklink may open it with the panel shown or hidden: `launchContext={"detail":true}`. */
export default function Mixer(props: LaunchProps<{ launchContext?: { detail?: boolean } }>) {
  const { data, error, isLoading, revalidate } = useSoundBar<Status>(["status"]);
  const { data: devices } = useSoundBar<Devices>(["devices"], 10_000);
  const { data: profiles } = useSoundBar<Profiles>(["profiles"], 60_000);
  const [showsDetail, setShowsDetail] = useCachedState("mixer-detail", false);
  useEffect(() => {
    const asked = props.launchContext?.detail;
    if (typeof asked === "boolean") setShowsDetail(asked);
  }, []);
  const paths = useAppPaths();
  const run = changer(revalidate);

  if (error && !data) {
    return (
      <List isLoading={isLoading}>
        <Unavailable error={error} />
      </List>
    );
  }

  const apps = data?.apps ?? [];
  const playing = apps.filter((app) => app.playing);
  const others = apps.filter((app) => !app.playing);
  const outputs = (devices?.outputs ?? []).filter((device) => device.connection !== "group");
  const presets = profiles?.equalizer_presets ?? [];
  const everythingMuted = data?.everything_muted ?? false;
  const output = data?.output;
  const input = data?.input;
  const song = data?.song;
  const macPlaysOn = output?.devices.length ? output.devices.join(" + ") : (output?.device ?? "No output");

  const general = (
    <ActionPanel.Section>
      <Action
        title={showsDetail ? "Hide Details" : "Show Details"}
        icon={Icon.Sidebar}
        shortcut={{ modifiers: ["cmd"], key: "d" }}
        onAction={() => setShowsDetail(!showsDetail)}
      />
      <Action
        title={everythingMuted ? "Unmute Every App" : "Mute Every App"}
        icon={everythingMuted ? Icon.SpeakerOn : Icon.SpeakerOff}
        shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
        onAction={() => run([everythingMuted ? "unmute" : "mute", "all"], "Couldn't change every app")}
      />
      <Action
        title="Open SoundBar"
        icon={Icon.AppWindow}
        shortcut={Keyboard.Shortcut.Common.Save}
        onAction={openMixer}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel.Section>
  );

  const appItem = (app: AppSound) => {
    const itsSong = song && songApp(song, apps)?.id === app.id ? song : undefined;
    const accessories: List.Item.Accessory[] = [];
    if (!showsDetail) {
      if (app.on_call) accessories.push({ tag: { value: "On a call", color: fineColor() } });
      if (app.outputs.length)
        accessories.push({
          icon: { source: Icon.Headphones, tintColor: Color.Blue },
          text: { value: app.outputs.join(", "), color: Color.Blue },
          tooltip: "This app alone plays here",
        });
      if (app.equalizer)
        accessories.push({ tag: { value: app.equalizer, color: equalizerColor() }, tooltip: "Equalizer" });
      if (app.channels === "mono") accessories.push({ tag: "Mono" });
      if (app.channels === "swapped") accessories.push({ tag: "L ⇄ R", tooltip: "Left and right swapped" });
    }
    accessories.push(levelAccessory(app.volume_percent, app.muted));
    return (
      <List.Item
        key={app.id}
        id={app.id}
        title={app.name}
        subtitle={showsDetail || !itsSong ? undefined : [itsSong.title, itsSong.artist].filter(Boolean).join(" · ")}
        keywords={[app.id, ...(itsSong ? [itsSong.title, itsSong.artist ?? ""] : [])]}
        icon={appIcon(app, paths)}
        accessories={accessories}
        detail={<AppDetail app={app} song={itsSong} macPlaysOn={macPlaysOn} />}
        actions={
          <ActionPanel>
            <ActionPanel.Section title={app.name}>
              <Action
                title={app.muted ? "Unmute" : "Mute"}
                icon={app.muted ? Icon.SpeakerOn : Icon.SpeakerOff}
                onAction={() => run([app.muted ? "unmute" : "mute", app.id], `Couldn't change ${app.name}`)}
              />
              <Action
                title="Turn up"
                icon={Icon.SpeakerUp}
                shortcut={{ modifiers: ["cmd"], key: "arrowUp" }}
                onAction={() => run(["up", app.id], `Couldn't turn ${app.name} up`)}
              />
              <Action
                title="Turn Down"
                icon={Icon.SpeakerDown}
                shortcut={{ modifiers: ["cmd"], key: "arrowDown" }}
                onAction={() => run(["down", app.id], `Couldn't turn ${app.name} down`)}
              />
              <ActionPanel.Submenu
                title="Set Volume"
                icon={Icon.SpeakerHigh}
                shortcut={{ modifiers: ["cmd"], key: "l" }}
              >
                {APP_LEVELS.map((level) => (
                  <Action
                    key={level}
                    title={level === 100 ? "100% (as Without SoundBar)" : `${level}%`}
                    icon={levelBars(level)}
                    onAction={() => run(["set", app.id, String(level)], `Couldn't set ${app.name}`)}
                  />
                ))}
                <Action.Push title="Other…" icon={Icon.Pencil} target={<VolumeForm app={app} onDone={revalidate} />} />
              </ActionPanel.Submenu>
              <ActionPanel.Submenu title="Equalizer" icon={Icon.Waveform} shortcut={Keyboard.Shortcut.Common.Edit}>
                <Action
                  title="Off"
                  icon={app.equalizer ? Icon.Circle : Icon.CheckCircle}
                  onAction={() => run(["eq", app.id, "off"], `Couldn't change ${app.name}`)}
                />
                {presets.map((preset) => (
                  <Action
                    key={preset}
                    title={preset}
                    icon={
                      app.equalizer === preset ? { source: Icon.CheckCircle, tintColor: equalizerColor() } : Icon.Circle
                    }
                    onAction={() => run(["eq", app.id, preset], `Couldn't change ${app.name}`)}
                  />
                ))}
              </ActionPanel.Submenu>
              <ActionPanel.Submenu title="Play Through" icon={Icon.Headphones} shortcut={Keyboard.Shortcut.Common.Open}>
                <Action
                  title="The Mac’s Output"
                  icon={app.outputs.length ? Icon.Circle : Icon.CheckCircle}
                  onAction={() => run(["output", "default", "--app", app.id], `Couldn't change ${app.name}`)}
                />
                {outputs.map((device) => (
                  <Action
                    key={device.name}
                    title={device.name}
                    icon={
                      app.outputs.includes(device.name)
                        ? { source: Icon.CheckCircle, tintColor: Color.Blue }
                        : deviceIcon(device)
                    }
                    onAction={() => run(["output", device.name, "--app", app.id], `Couldn't change ${app.name}`)}
                  />
                ))}
              </ActionPanel.Submenu>
              <Action
                title="Play or Pause This App"
                icon={Icon.Play}
                shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                onAction={() => run(["play-pause", app.id], `Couldn't play or pause ${app.name}`)}
              />
              {itsSong && (
                <>
                  <Action
                    title="Next Song"
                    icon={Icon.Forward}
                    shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
                    onAction={() => run(["next"], "Couldn't skip")}
                  />
                  <Action
                    title="Previous Song"
                    icon={Icon.Rewind}
                    shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
                    onAction={() => run(["previous"], "Couldn't go back")}
                  />
                </>
              )}
              <Action
                title="Reset to How It Plays Without SoundBar"
                icon={Icon.Undo}
                shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                onAction={() => run(["reset", app.id], `Couldn't reset ${app.name}`)}
              />
            </ActionPanel.Section>
            {general}
          </ActionPanel>
        }
      />
    );
  };

  // The song's own row, only when the app playing it isn't in the list to carry it.
  const loneSong = song && !songApp(song, apps) ? song : undefined;
  const outputDevice = devices?.outputs.find((device) => device.name === output?.device);
  const inputDevice = devices?.inputs.find((device) => device.name === input?.device);

  return (
    <List isLoading={isLoading && !data} isShowingDetail={showsDetail} searchBarPlaceholder="Search apps">
      <List.Section title="Playing" subtitle={playing.length ? String(playing.length) : undefined}>
        {playing.map(appItem)}
        {loneSong && (
          <List.Item
            id="song"
            title={loneSong.title}
            subtitle={showsDetail ? undefined : (loneSong.artist ?? undefined)}
            icon={songCover(loneSong) ?? { source: Icon.Music, tintColor: tint() }}
            accessories={[{ text: loneSong.app }]}
            detail={
              <List.Item.Detail
                markdown={`# ${loneSong.title}\n\n${loneSong.artist ?? ""}`}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Playing In" text={loneSong.app} />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section title={loneSong.title}>
                  <Action
                    title="Play or Pause"
                    icon={Icon.Play}
                    onAction={() => run(["play-pause"], "Couldn't play or pause")}
                  />
                  <Action
                    title="Next Song"
                    icon={Icon.Forward}
                    shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
                    onAction={() => run(["next"], "Couldn't skip")}
                  />
                  <Action
                    title="Previous Song"
                    icon={Icon.Rewind}
                    shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
                    onAction={() => run(["previous"], "Couldn't go back")}
                  />
                </ActionPanel.Section>
                {general}
              </ActionPanel>
            }
          />
        )}
      </List.Section>
      {output && (
        <List.Section title="This Mac">
          <List.Item
            id="output"
            title={macPlaysOn}
            subtitle={showsDetail ? undefined : "Output"}
            keywords={["output", "speakers", "mac", "volume"]}
            icon={deviceIcon(outputDevice ?? { name: macPlaysOn, connection: "" }, true)}
            accessories={[levelAccessory(output.volume_percent, output.muted)]}
            detail={
              <List.Item.Detail
                markdown={`# ${output.muted ? "Muted" : percent(output.volume_percent)}\n\n![The Mac’s volume](${slider(
                  output.volume_percent,
                  { muted: output.muted },
                )})\n\nThe Mac’s own volume, for every app at once.`}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title="Plays On"
                      text={macPlaysOn}
                      icon={deviceIcon(outputDevice ?? { name: macPlaysOn, connection: "" }, true)}
                    />
                    {outputDevice && connectionText(outputDevice.connection) && (
                      <List.Item.Detail.Metadata.Label
                        title="Connection"
                        text={connectionText(outputDevice.connection)}
                      />
                    )}
                    {outputDevice && batteryText(outputDevice) && (
                      <List.Item.Detail.Metadata.Label
                        title="Battery"
                        text={batteryText(outputDevice)}
                        icon={Icon.Battery}
                      />
                    )}
                    <List.Item.Detail.Metadata.Label
                      title="Apps Playing"
                      text={playing.length ? playing.map((app) => app.name).join(", ") : "None"}
                    />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section title="The Mac’s Output">
                  <Action
                    title={output.muted ? "Unmute the Mac" : "Mute the Mac"}
                    icon={output.muted ? Icon.SpeakerOn : Icon.SpeakerOff}
                    onAction={() =>
                      run(["volume", output.muted ? "unmute" : "mute"], "Couldn't change the Mac's volume")
                    }
                  />
                  <Action
                    title="Turn up"
                    icon={Icon.SpeakerUp}
                    shortcut={{ modifiers: ["cmd"], key: "arrowUp" }}
                    onAction={() => run(["volume", "up"], "Couldn't change the Mac's volume")}
                  />
                  <Action
                    title="Turn Down"
                    icon={Icon.SpeakerDown}
                    shortcut={{ modifiers: ["cmd"], key: "arrowDown" }}
                    onAction={() => run(["volume", "down"], "Couldn't change the Mac's volume")}
                  />
                  <ActionPanel.Submenu
                    title="Set Volume"
                    icon={Icon.SpeakerHigh}
                    shortcut={{ modifiers: ["cmd"], key: "l" }}
                  >
                    {MAC_LEVELS.map((level) => (
                      <Action
                        key={level}
                        title={`${level}%`}
                        icon={levelBars(level)}
                        onAction={() => run(["volume", String(level)], "Couldn't change the Mac's volume")}
                      />
                    ))}
                  </ActionPanel.Submenu>
                  <Action.Push
                    title="Switch Output Device"
                    icon={Icon.Headphones}
                    shortcut={Keyboard.Shortcut.Common.Open}
                    target={<OutputCommand />}
                  />
                </ActionPanel.Section>
                {general}
              </ActionPanel>
            }
          />
          {input && (
            <List.Item
              id="microphone"
              title={input.device ?? "No microphone"}
              subtitle={showsDetail ? undefined : "Microphone"}
              keywords={["microphone", "mic", "input"]}
              icon={
                input.muted
                  ? { source: Icon.MicrophoneDisabled, tintColor: Color.Red }
                  : { source: Icon.Microphone, tintColor: micColor() }
              }
              accessories={[
                input.muted
                  ? {
                      icon: { source: Icon.MicrophoneDisabled, tintColor: Color.Red },
                      text: { value: "Muted", color: Color.Red },
                    }
                  : levelAccessory(input.volume_percent, false, { color: micColor(), tooltip: "Input level" }),
              ]}
              detail={
                <List.Item.Detail
                  markdown={`# ${input.muted ? "Muted" : percent(input.volume_percent)}\n\n![The microphone’s level](${slider(
                    input.volume_percent,
                    { muted: input.muted, color: micColor() },
                  )})\n\n${input.muted ? "No app hears the microphone." : "The microphone’s input level."}`}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label
                        title="Microphone"
                        text={input.device ?? "None"}
                        icon={{ source: Icon.Microphone, tintColor: micColor() }}
                      />
                      {inputDevice && connectionText(inputDevice.connection) && (
                        <List.Item.Detail.Metadata.Label
                          title="Connection"
                          text={connectionText(inputDevice.connection)}
                        />
                      )}
                      {data?.call && (
                        <List.Item.Detail.Metadata.Label title="On a Call" text={data.call.apps.join(", ")} />
                      )}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="The Microphone">
                    <Action
                      title={input.muted ? "Unmute the Microphone" : "Mute the Microphone"}
                      icon={input.muted ? Icon.Microphone : Icon.MicrophoneDisabled}
                      onAction={() => run(["mic", input.muted ? "unmute" : "mute"], "Couldn't change the microphone")}
                    />
                  </ActionPanel.Section>
                  {general}
                </ActionPanel>
              }
            />
          )}
        </List.Section>
      )}
      <List.Section title="Not Playing Now" subtitle={others.length ? String(others.length) : undefined}>
        {others.map(appItem)}
      </List.Section>
    </List>
  );
}

/** One app in full: its level drawn as SoundBar's slider, and everything else SoundBar holds for it. */
function AppDetail({ app, song, macPlaysOn }: { app: AppSound; song?: Song; macPlaysOn: string }) {
  const level = app.volume_percent;
  const said = app.muted
    ? `At ${percent(level)} when it is unmuted.`
    : level > 100
      ? "Boosted past its own volume."
      : level === 100
        ? "As it plays without SoundBar."
        : "Quieter than it plays without SoundBar.";
  const balance = app.balance ?? 0;
  const balanceText =
    Math.abs(balance) < 0.01 ? "Center" : `${Math.round(Math.abs(balance) * 100)}% ${balance < 0 ? "left" : "right"}`;
  return (
    <List.Item.Detail
      markdown={`# ${app.muted ? "Muted" : percent(level)}\n\n![${app.name}’s volume](${slider(level, {
        max: 200,
        muted: app.muted,
      })})\n\n${said}`}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.TagList title="Now">
            <List.Item.Detail.Metadata.TagList.Item
              text={app.playing ? "Playing" : "Not playing"}
              color={app.playing ? tint() : Color.SecondaryText}
            />
            {app.muted && <List.Item.Detail.Metadata.TagList.Item text="Muted" color={mutedColor()} />}
            {app.on_call && <List.Item.Detail.Metadata.TagList.Item text="On a call" color={fineColor()} />}
          </List.Item.Detail.Metadata.TagList>
          {song && (
            <List.Item.Detail.Metadata.Label
              title="Song"
              text={[song.title, song.artist].filter(Boolean).join(" · ")}
              icon={songCover(song) ?? Icon.Music}
            />
          )}
          {song && typeof song.position_seconds === "number" && (
            <List.Item.Detail.Metadata.Label
              title={song.playing === false ? "Paused At" : "Position"}
              text={
                typeof song.duration_seconds === "number"
                  ? `${clock(song.position_seconds)} of ${clock(song.duration_seconds)}`
                  : clock(song.position_seconds)
              }
            />
          )}
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label
            title="Equalizer"
            text={app.equalizer ?? "Off"}
            icon={{ source: Icon.Waveform, tintColor: app.equalizer ? equalizerColor() : Color.SecondaryText }}
          />
          <List.Item.Detail.Metadata.Label
            title="Plays On"
            text={app.outputs.length ? app.outputs.join(", ") : macPlaysOn}
            icon={{ source: Icon.Headphones, tintColor: app.outputs.length ? Color.Blue : Color.SecondaryText }}
          />
          <List.Item.Detail.Metadata.Label title="Balance" text={balanceText} />
          <List.Item.Detail.Metadata.Label
            title="Channels"
            text={app.channels === "mono" ? "Mono" : app.channels === "swapped" ? "Left and right swapped" : "Stereo"}
          />
        </List.Item.Detail.Metadata>
      }
    />
  );
}

/** Any volume from 0 to 200%, typed. */
function VolumeForm({ app, onDone }: { app: AppSound; onDone: () => void }) {
  const { pop } = useNavigation();
  const [problem, setProblem] = useState<string>();
  return (
    <Form
      navigationTitle={`${app.name}’s Volume`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Set Volume"
            onSubmit={async (values: { percent: string }) => {
              const level = wholeNumber(values.percent, 0, 200);
              if (level === undefined) return setProblem("A number from 0 to 200");
              try {
                const done = await soundbar<Done>(["set", app.id, String(level)]);
                await showToast({ style: Toast.Style.Success, title: done.message ?? "Done" });
                onDone();
                pop();
              } catch (caught) {
                await showFailure(caught, `Couldn't set ${app.name}`);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="percent"
        title="Volume"
        placeholder="0 to 200"
        info="100% is the app as it plays without SoundBar. Past 100% it is boosted, through a limiter."
        defaultValue={String(app.volume_percent)}
        error={problem}
        onChange={() => setProblem(undefined)}
      />
    </Form>
  );
}
