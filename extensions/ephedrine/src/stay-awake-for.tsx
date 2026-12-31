import { Action, ActionPanel, Icon, List, popToRoot } from "@raycast/api";
import { useState } from "react";
import { startStayAwake } from "./ephedrine";
import { clock, formatMinutes, parseDuration } from "./lib";

const PRESETS = [15, 30, 60, 90, 120, 240, 480];

export default function Command() {
  const [text, setText] = useState("");
  const typed = parseDuration(text);
  const start = async (minutes: number) => {
    if (await startStayAwake(minutes)) await popToRoot();
  };
  const now = new Date();
  const until = (minutes: number) => [{ text: `until ${clock(new Date(now.getTime() + minutes * 60_000), now)}` }];
  return (
    <List searchBarPlaceholder="Type a duration, like 45m, 1h30 or 2d" onSearchTextChange={setText} filtering={false}>
      {typed !== null && (
        <List.Item
          icon={Icon.Clock}
          title={`Stay Awake for ${formatMinutes(typed)}`}
          accessories={until(typed)}
          actions={
            <ActionPanel>
              <Action title="Stay Awake" icon={Icon.Clock} onAction={() => start(typed)} />
            </ActionPanel>
          }
        />
      )}
      {text.trim() !== "" && typed === null && (
        <List.EmptyView icon={Icon.QuestionMark} title="Try 45m, 1h30, 2 hours or 2d" description="Up to 30 days." />
      )}
      {text.trim() === "" && (
        <>
          {PRESETS.map((m) => (
            <List.Item
              key={m}
              icon={Icon.Clock}
              title={formatMinutes(m)}
              accessories={until(m)}
              actions={
                <ActionPanel>
                  <Action title="Stay Awake" icon={Icon.Clock} onAction={() => start(m)} />
                </ActionPanel>
              }
            />
          ))}
          <List.Item
            icon={Icon.Sun}
            title="Until you turn it off"
            actions={
              <ActionPanel>
                <Action title="Stay Awake" icon={Icon.Sun} onAction={() => start(0)} />
              </ActionPanel>
            }
          />
        </>
      )}
    </List>
  );
}
