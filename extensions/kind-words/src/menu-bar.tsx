import { Icon, launchCommand, LaunchType, MenuBarExtra, showHUD } from "@raycast/api";
import { prompts } from "./data/prompts.schema";
import { dailyIndex } from "./lib/pick";

function open(name: string, title: string, context?: Record<string, string>) {
  return () =>
    launchCommand({ name, type: LaunchType.UserInitiated, context }).catch(() =>
      showHUD(`Turn on ${title} in Raycast's Kind Words settings`),
    );
}

export default function Command() {
  const prompt = prompts[dailyIndex(prompts.length, new Date())];
  const answer = open("gratitude-note", "Reflect", { promptId: prompt.id });

  return (
    <MenuBarExtra icon={Icon.Heart} tooltip="Today's gratitude question">
      <MenuBarExtra.Section title="Today's Question">
        <MenuBarExtra.Item title={prompt.text} onAction={answer} />
        <MenuBarExtra.Item title="Answer This" icon={Icon.Pencil} onAction={answer} />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Write a Kind Note"
          icon={Icon.Envelope}
          onAction={open("kind-note", "Write a Kind Note")}
        />
        <MenuBarExtra.Item title="Open Saved" icon={Icon.Bookmark} onAction={open("saved", "Saved")} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
