import {
  Grid,
  ActionPanel,
  Action,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { connect, send, close } from "./tv";
import Manage from "./manage";
import buttons from "../buttons.json";
const shortcuts: Record<string, Keyboard.KeyEquivalent> = {
  HOME: "h",
  RETURN: "b",
  ENTER: "return",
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
  const [status, setStatus] = useState("Connecting…");
  useEffect(() => {
    let active = true;
    connect()
      .then((s) => {
        if (active) {
          setStatus("Connected");
          s.once("close", () => {
            if (active) setStatus("Disconnected");
          });
        }
      })
      .catch((error: Error) => {
        if (active) setStatus(error.message);
      });
    return () => {
      active = false;
      close();
    };
  }, []);
  async function press(key: string) {
    try {
      await send(key);
      setStatus("Connected");
    } catch (error) {
      setStatus("Disconnected");
      await showToast({
        style: Toast.Style.Failure,
        title: (error as Error).message,
      });
    }
  }
  return (
    <Grid
      columns={5}
      aspectRatio="16/9"
      inset={Grid.Inset.Zero}
      navigationTitle={"Samsung TV · " + status}
      searchBarPlaceholder="Find a button · ⌘ + arrows to navigate the TV"
    >
      {buttons.map(([title, key]) => (
        <Grid.Item
          key={key}
          id={key}
          keywords={[title, key]}
          content={{ value: key + ".png", tooltip: title }}
          actions={
            <ActionPanel>
              <Action title={title} onAction={() => press(key)} />
              <Action.Push title="Manage Samsung TVs" target={<Manage />} />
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
    </Grid>
  );
}
