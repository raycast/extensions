import { Action, ActionPanel, Color, Icon, List, open } from "@raycast/api";
import { Unavailable } from "./lib/components";
import { changer, useSoundBar } from "./lib/live";
import { tint } from "./lib/look";
import { rememberSleep, sleepWords } from "./lib/soundbar";
import { Status } from "./lib/types";
import { SWITCHES } from "./lib/switches";

const TIMER = [15, 30, 45, 60, 90];

/** Night mode and the rest of SoundBar's switches, and the sleep timer. */
export default function SettingsCommand() {
  const { data, error, hasAnswered, revalidate } = useSoundBar<Status>(["status"], 3_000);

  const run = changer(revalidate);

  if (error && !data) {
    return (
      <List isLoading={!hasAnswered}>
        <Unavailable error={error} />
      </List>
    );
  }

  const left = data?.sleep_timer_minutes_left ?? null;
  return (
    <List isLoading={!hasAnswered && !data} searchBarPlaceholder="Search settings">
      <List.Section title="Sound">
        {data &&
          SWITCHES.map((item) => {
            const on = data.switches[item.key];
            return (
              <List.Item
                key={item.key}
                title={item.title}
                subtitle={item.text}
                icon={{ source: item.icon, tintColor: on ? tint() : Color.SecondaryText }}
                accessories={[
                  { tag: on ? { value: "On", color: tint() } : { value: "Off", color: Color.SecondaryText } },
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title={on ? `Turn ${item.title} Off` : `Turn ${item.title} On`}
                      icon={on ? Icon.XMarkCircle : Icon.CheckCircle}
                      onAction={() => run([item.word, on ? "off" : "on"], `Couldn't change ${item.title}`)}
                    />
                    <Action
                      title="Open Sound Settings"
                      icon={Icon.Gear}
                      onAction={() => open("soundbar://settings?page=sound")}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
      </List.Section>
      {data && (
        <List.Section title="Sleep Timer">
          <List.Item
            title="Sleep Timer"
            subtitle="Every app fades out, then mutes"
            icon={{ source: Icon.Clock, tintColor: left === null ? Color.SecondaryText : tint() }}
            accessories={[
              {
                tag:
                  left === null
                    ? { value: "Off", color: Color.SecondaryText }
                    : { value: `${left} min left`, color: tint() },
              },
            ]}
            actions={
              <ActionPanel>
                {left !== null && (
                  <Action
                    title="Cancel Sleep Timer"
                    icon={Icon.XMarkCircle}
                    onAction={async () =>
                      (await run(sleepWords("off"), "Couldn't cancel the timer")) && rememberSleep("off")
                    }
                  />
                )}
                {TIMER.map((minutes) => (
                  <Action
                    key={minutes}
                    title={`${minutes} Minutes`}
                    icon={Icon.Clock}
                    onAction={async () =>
                      (await run(sleepWords(minutes), "Couldn't start the timer")) && rememberSleep(minutes)
                    }
                  />
                ))}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
    </List>
  );
}
