import { Grid, ActionPanel, Action, Keyboard } from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { connect, send, close } from "./tv";
import Manage from "./manage";
import { activeName, devices } from "./devices";
import buttons from "../buttons.json";
const shortcuts: Record<string, Keyboard.KeyEquivalent> = {
  HOME: "h",
  RETURN: "b",

  UP: "arrowUp",
  DOWN: "arrowDown",
  LEFT: "arrowLeft",
  RIGHT: "arrowRight",
  SOURCE: "s",
  VOLUP: "=",
  VOLDOWN: "-",
  MUTE: "m",
};
export default function Remote() {
  const [revision, reload] = useState(0);
  const { data: list = [], revalidate } = usePromise(devices);
  const name = activeName(list);
  const [status, setStatus] = useState("Connecting…");
  const tracked = useRef<Awaited<ReturnType<typeof connect>>>(undefined);
  function track(socket: Awaited<ReturnType<typeof connect>>) {
    setStatus("Connected");
    if (tracked.current === socket) return;
    tracked.current = socket;
    socket.once("close", () => {
      if (tracked.current !== socket) return;
      tracked.current = undefined;
      setStatus("Disconnected");
    });
  }
  useEffect(() => {
    let active = true;
    setStatus("Connecting…");
    connect()
      .then((s) => {
        if (active) track(s);
      })
      .catch((error: Error) => {
        if (active) setStatus(error.message);
      });
    return () => {
      active = false;
      tracked.current = undefined;
      close();
    };
  }, [revision]);
  async function press(key: string) {
    if (status !== "Connected") setStatus("Connecting…");
    try {
      track(await connect());
      await send(key);
    } catch (error) {
      setStatus("Disconnected");
      await showFailureToast(error, { title: "Could not control TV" });
    }
  }
  return (
    <Grid
      isLoading={status === "Connecting…"}
      columns={5}
      aspectRatio="16/9"
      inset={Grid.Inset.Zero}

      searchBarPlaceholder="Find a button · ⌘ + arrows to navigate the TV"
    >
      <Grid.Section title={name + " · " + status}>
        {buttons.map(([title, key]) => (
          <Grid.Item
            key={key}
            id={key}
            keywords={[title, key]}
            content={{ value: key + ".png", tooltip: title }}
            actions={
              <ActionPanel>
                <Action title={title} onAction={() => press(key)} />
                <Action title="Select on TV" onAction={() => press("ENTER")} />
                <Action.Push
                  title="Manage Samsung TVs"
                  target={
                    <Manage
                      onChange={() => {
                        void revalidate();
                        reload((v) => v + 1);
                      }}
                    />
                  }
                />
                {buttons
                  .filter(([, k]) => shortcuts[k])
                  .map(([label, k]) => (
                    <Action
                      key={k}
                      title={label}
                      shortcut={{ modifiers: ["cmd"], key: shortcuts[k] }}
                      onAction={() => press(k)}
                    />
                  ))}
              </ActionPanel>
            }
          />
        ))}
      </Grid.Section>
    </Grid>
  );
}
