import { Action, ActionPanel, Color, Form, Icon, List, showToast, Toast, useNavigation, Keyboard } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { changeHeadphones, readHeadphones } from "swift:../swift";

type Headphones = Awaited<ReturnType<typeof readHeadphones>>;
type Change = Parameters<typeof changeHeadphones>[0];
type Apply = (change: Change, done: string) => Promise<boolean>;

const MODES = [
  { value: "nc", title: "Noise Cancelling", icon: Icon.SpeakerOff },
  { value: "ambient", title: "Ambient Sound", icon: Icon.SpeakerOn },
  { value: "off", title: "Off", icon: Icon.CircleDisabled },
];
const LEVELS = [
  { value: 5, title: "Low" },
  { value: 12, title: "Medium" },
  { value: 20, title: "High" },
];
const PRESETS = [
  { value: "off", title: "Off" },
  { value: "bright", title: "Bright" },
  { value: "excited", title: "Excited" },
  { value: "mellow", title: "Mellow" },
  { value: "relaxed", title: "Relaxed" },
  { value: "vocal", title: "Vocal" },
  { value: "treble", title: "Treble Boost" },
  { value: "bass", title: "Bass Boost" },
  { value: "speech", title: "Speech" },
  { value: "manual", title: "Manual" },
  { value: "custom1", title: "Custom 1" },
  { value: "custom2", title: "Custom 2" },
];
const BANDS = ["Clear Bass", "400 Hz", "1 kHz", "2.5 kHz", "6.3 kHz", "16 kHz"];
const STEPS = Array.from({ length: 21 }, (_, i) => 10 - i);

const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);
const current = (on: boolean): List.Item.Accessory[] =>
  on ? [{ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Current" }] : [];

export default function Command() {
  const { data, error, isLoading, revalidate, mutate } = useCachedPromise(readHeadphones, [], {
    failureToastOptions: { title: "Could not read the headphones" },
  });

  const apply: Apply = async (change, done) => {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Applying" });
    try {
      const state = await changeHeadphones(change);
      await mutate(Promise.resolve(state), { optimisticUpdate: () => state, shouldRevalidateAfter: false });
      toast.style = Toast.Style.Success;
      toast.title = done;
      return true;
    } catch (error) {
      await showFailureToast(error, { title: "Could not change the headphones" });
      return false;
    }
  };

  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  // A failed refresh shows a toast and keeps the last known settings on screen.
  if (!data) {
    return (
      <List isLoading={isLoading}>
        {!isLoading && (
          <List.EmptyView
            icon={Icon.Headphones}
            title="Headphones Not Available"
            description={error?.message ?? "Connect your WH-1000XM5 to this Mac."}
            actions={<ActionPanel>{refresh}</ActionPanel>}
          />
        )}
      </List>
    );
  }

  const row = (title: string, change: Change, done: string) => (
    <ActionPanel>
      <Action title={title} icon={Icon.Checkmark} onAction={() => apply(change, done)} />
      {refresh}
    </ActionPanel>
  );
  const status = `${data.battery}%${data.charging ? " charging" : ""}  ·  ${data.codec}`;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search settings">
      <List.Section title="Noise Control" subtitle={status}>
        {MODES.map(({ value, title, icon }) => (
          <List.Item
            key={value}
            icon={icon}
            title={title}
            accessories={current(data.mode === value)}
            actions={row(`Switch to ${title}`, { mode: value }, title)}
          />
        ))}
      </List.Section>
      <List.Section title="Ambient Sound" subtitle={`Level ${data.level} of 20`}>
        {LEVELS.map(({ value, title }) => (
          <List.Item
            key={value}
            icon={Icon.Gauge}
            title={`Ambient Level: ${title}`}
            accessories={current(data.level === value)}
            actions={row("Set Ambient Level", { level: value }, `Ambient level: ${title}`)}
          />
        ))}
        <Switch title="Focus on Voice" icon={Icon.Person} on={data.voice} change={(voice) => ({ voice })} row={row} />
      </List.Section>
      <List.Section title="Extras">
        <Switch title="Speak-to-Chat" icon={Icon.SpeechBubble} on={data.chat} change={(chat) => ({ chat })} row={row} />
        <Switch title="DSEE Extreme" icon={Icon.Stars} on={data.dsee} change={(dsee) => ({ dsee })} row={row} />
      </List.Section>
      <List.Section title="Equalizer">
        <List.Item
          icon={Icon.Pencil}
          title="Edit Equalizer"
          subtitle={data.eq.map(signed).join("  ")}
          actions={
            <ActionPanel>
              <Action.Push title="Edit Equalizer" icon={Icon.Pencil} target={<Equalizer data={data} apply={apply} />} />
              {refresh}
            </ActionPanel>
          }
        />
        {PRESETS.map(({ value, title }) => (
          <List.Item
            key={value}
            icon={Icon.Music}
            title={`Preset: ${title}`}
            accessories={current(data.preset === value)}
            actions={row("Use Preset", { preset: value }, `Equalizer: ${title}`)}
          />
        ))}
      </List.Section>
    </List>
  );
}

function Switch(props: {
  title: string;
  icon: Icon;
  on: boolean;
  change: (on: boolean) => Change;
  row: (title: string, change: Change, done: string) => React.JSX.Element;
}) {
  const next = props.on ? "Off" : "On";
  return (
    <List.Item
      icon={props.icon}
      title={props.title}
      accessories={[{ tag: { value: props.on ? "On" : "Off", color: props.on ? Color.Green : Color.SecondaryText } }]}
      actions={props.row(`Turn ${next}`, props.change(!props.on), `${props.title}: ${next}`)}
    />
  );
}

function Equalizer({ data, apply }: { data: Headphones; apply: Apply }) {
  const { pop } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Apply Equalizer"
            icon={Icon.Checkmark}
            onSubmit={async (values: Record<string, string>) => {
              if (await apply({ eq: BANDS.map((_, i) => Number(values[`band${i}`])) }, "Equalizer applied")) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Applying saves these values in the headphones' Manual preset and replaces what is there." />
      {BANDS.map((band, i) => (
        <Form.Dropdown key={band} id={`band${i}`} title={band} defaultValue={String(data.eq[i])}>
          {STEPS.map((step) => (
            <Form.Dropdown.Item key={step} value={String(step)} title={signed(step)} />
          ))}
        </Form.Dropdown>
      ))}
    </Form>
  );
}
