import {
  Action,
  ActionPanel,
  Form,
  Icon,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { useState } from "react";
import { useRadar } from "./radar";
import { configure, positions, defaultSlots, useLibrary } from "./storage";
import { Channel, channels } from "./stories";
import { channelTile } from "./icons";

export default function Customize() {
  const { checks, trackIds, loading, syncError } = useRadar();
  const { library, error } = useLibrary();
  const [size, setSize] = useState<string>();
  const [selected, setSelected] = useState<string[]>();
  const [message, setMessage] = useState<string>();
  const width = size ?? String(library?.width ?? 4);
  const slots = selected ?? positions(library, trackIds);
  const tracks = checks.map((c) => ({ id: c.id, name: c.filters.name }));
  const missing = slots.filter(
    (id) => !(id in channels) && !tracks.some((t) => t.id === id),
  );
  const count = Number(width);
  async function save() {
    if (new Set(slots.slice(0, count)).size !== count) {
      setMessage("Choose a different source for each position.");
      return;
    }
    await configure(slots, count);
    await showToast({ style: Toast.Style.Success, title: "Widget updated" });
    await popToRoot({ clearSearchBar: true });
  }
  return (
    <Form
      isLoading={loading}
      actions={
        <ActionPanel>
          {library && !loading && !error && (
            <Action.SubmitForm title="Save Changes" onSubmit={save} />
          )}
          <Action
            title="Restore Defaults"
            icon={Icon.ArrowCounterClockwise}
            onAction={() => {
              setSelected(defaultSlots);
              setSize("4");
              setMessage(undefined);
            }}
          />
        </ActionPanel>
      }
    >
      {error && (
        <Form.Description text="Cannot load widget settings. Reopen the command to retry." />
      )}
      <Form.Dropdown
        id="width"
        title="Columns"
        value={width}
        onChange={setSize}
      >
        {["1", "2", "3", "4"].map((n) => (
          <Form.Dropdown.Item
            key={n}
            value={n}
            title={n + " " + (n === "1" ? "column" : "columns")}
          />
        ))}
      </Form.Dropdown>
      <Form.Description text="Match the width in Raycast. Full width fits 4 Cards or 3 Compact List columns. Half width fits 2. At three-quarter width use 3." />
      {slots.slice(0, count).map((value, index) => (
        <Form.Dropdown
          key={index}
          id={"slot" + index}
          title={
            index === 3 ? "Position 4 (Cards only)" : "Position " + (index + 1)
          }
          value={value}
          onChange={(id) => {
            const copy = [...slots];
            const before = copy.indexOf(id);
            if (before !== -1) copy[before] = value;
            copy[index] = id;
            setSelected(copy);
            setMessage(undefined);
          }}
        >
          <Form.Dropdown.Section title="Public Channels">
            {(Object.keys(channels) as Channel[]).map((k) => (
              <Form.Dropdown.Item
                key={k}
                value={k}
                title={channels[k].title}
                icon={channelTile(k)}
              />
            ))}
          </Form.Dropdown.Section>
          <Form.Dropdown.Section title="My Tracks">
            {tracks.map((t) => (
              <Form.Dropdown.Item
                key={t.id}
                value={t.id}
                title={t.name}
                icon={Icon.Rss}
              />
            ))}
            {missing.map((id) => (
              <Form.Dropdown.Item
                key={id}
                value={id}
                title="Track unavailable"
                icon={Icon.ExclamationMark}
              />
            ))}
          </Form.Dropdown.Section>
        </Form.Dropdown>
      ))}
      {message && <Form.Description text={message} />}
      {syncError && (
        <Form.Description text="Open Manage Feeds to reconnect before choosing a personal track." />
      )}
      <Form.Description text="Hiding a track does not stop paid searches. To stop charges, open Manage Feeds and choose Stop Updates." />
    </Form>
  );
}
