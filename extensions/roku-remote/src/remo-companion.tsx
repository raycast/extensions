import { Action, ActionPanel, Form, Icon, List } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { handOffToRemo, openRemo, pasteLinkToTV } from "./lib/remo";

const shortcuts = [
  {
    action: "play",
    title: "Play on TV",
    subtitle: "Find a title and open it on Remo’s selected TV",
    icon: Icon.Play,
    label: "Title",
    placeholder: "Enter a movie or show",
  },
  {
    action: "ask",
    title: "Tell Remo",
    subtitle: "Send a request to the Mac app",
    icon: Icon.Message,
    label: "Request",
    placeholder: "Enter a request for Remo",
  },
] as const;

const controls = [
  { action: "scene", title: "Run a Scene", label: "Scene Name", icon: Icon.Stars, placeholder: "Movie Night" },
  { action: "device", title: "Switch Remo TV", label: "TV Name", icon: Icon.Monitor, placeholder: "Living Room" },
  { action: "sleep", title: "Set a Sleep Timer", label: "Minutes", icon: Icon.Clock, placeholder: "30" },
] as const;

async function perform(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Remo Command" });
  }
}

export default function RemoCompanion({ navigationTitle }: { navigationTitle?: string } = {}) {
  return (
    <List navigationTitle={navigationTitle} searchBarPlaceholder="Search Remo features">
      <List.Section title="Playback">
        {shortcuts.map((control) => (
          <List.Item
            key={control.action}
            title={control.title}
            subtitle={control.subtitle}
            icon={control.icon}
            actions={
              <ActionPanel>
                <Action.Push title={control.title} icon={control.icon} target={<ControlForm control={control} />} />
              </ActionPanel>
            }
          />
        ))}
        <List.Item
          title="Paste Link to TV"
          subtitle="Send the web link on your clipboard"
          icon={Icon.Link}
          actions={
            <ActionPanel>
              <Action title="Send Clipboard Link" onAction={() => perform(pasteLinkToTV)} />
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Remo App Controls">
        {controls.map((control) => (
          <List.Item
            key={control.action}
            title={control.title}
            icon={control.icon}
            actions={
              <ActionPanel>
                <Action.Push title={control.title} icon={control.icon} target={<ControlForm control={control} />} />
              </ActionPanel>
            }
          />
        ))}
        <List.Item
          title="Private Listening"
          subtitle="Listen to your TV through your Mac"
          icon={Icon.Headphones}
          actions={
            <ActionPanel>
              <Action
                title="Start Private Listening"
                onAction={() => perform(() => handOffToRemo("headphones", "on"))}
              />
              <Action
                title="Stop Private Listening"
                onAction={() => perform(() => handOffToRemo("headphones", "off"))}
              />
            </ActionPanel>
          }
        />
        <List.Item
          title="Open the Remo Mac App"
          icon="icon.png"
          actions={
            <ActionPanel>
              <Action title="Open Remo" onAction={() => perform(openRemo)} />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

function ControlForm({ control }: { control: (typeof controls)[number] | (typeof shortcuts)[number] }) {
  const { action, title, label, placeholder } = control;
  const { handleSubmit, itemProps } = useForm<{ value: string; channel?: string }>({
    validation: {
      value: (value) => {
        if (!value?.trim()) return `Enter ${label.toLowerCase()}.`;
        if (action === "sleep" && (!/^\d+$/.test(value.trim()) || Number(value) < 1 || Number(value) > 1440)) {
          return "Enter a whole number from 1 to 1440.";
        }
      },
    },
    onSubmit: ({ value, channel }) => perform(() => handOffToRemo(action, value.trim(), channel)),
  });

  return (
    <Form
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={title} onSubmit={handleSubmit} />
          {action === "sleep" ? (
            <Action title="Cancel Sleep Timer" onAction={() => perform(() => handOffToRemo("sleep", "off"))} />
          ) : null}
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.value} title={label} placeholder={placeholder} />
      {action === "play" ? (
        <Form.TextField {...itemProps.channel} title="Streaming App" placeholder="Optional" />
      ) : null}
      <Form.Description text="Uses the devices and scenes you’ve set up in the Remo Mac app." />
    </Form>
  );
}
