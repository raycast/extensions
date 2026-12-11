import { Action, ActionPanel, Clipboard, Icon, Widget } from "@raycast/api";
import { cleanLink, duplicateTab, frontPage, toggleTweak, zapElement } from "../orb";
import { hud, problem, run } from "../run";
import { useLive } from "./live";

type Page = { title: string; url: string; blocked: number };

async function load(): Promise<Page | string> {
  const output = await run(frontPage);
  return problem(output, "") ?? (JSON.parse(output) as Page);
}

function host(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export default function FrontTabWidget() {
  const { data, error, isLoading, revalidate } = useLive(load);
  if (error || typeof data === "string" || !data) {
    return (
      <Widget.Status
        isLoading={isLoading}
        title={error ? "Could not reach Orb" : typeof data === "string" ? data : "Orb"}
        subtitle={error ? error.message : undefined}
        actions={
          <ActionPanel>
            <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
          </ActionPanel>
        }
      />
    );
  }
  return (
    <Widget.Status
      isLoading={isLoading}
      title={data.title || host(data.url)}
      subtitle={`${data.blocked} blocked · ${host(data.url)}`}
      actions={
        <ActionPanel>
          <Action
            title="Copy Clean Link"
            icon={Icon.Link}
            onAction={() =>
              hud<{ url: string }>(cleanLink, async (tab) => {
                await Clipboard.copy(tab.url);
                return "Copied clean link";
              })
            }
          />
          <Action
            title="Duplicate Tab"
            icon={Icon.Duplicate}
            onAction={() => hud(duplicateTab, () => "Duplicated tab").then(revalidate)}
          />
          <Action
            title="Toggle Tweak"
            icon={Icon.Wand}
            onAction={() => hud(toggleTweak, () => "Toggled Tweak").then(revalidate)}
          />
          <Action
            title="Zap Element"
            icon={Icon.Eraser}
            onAction={() => hud(zapElement, () => "Pick an element in Orb").then(revalidate)}
          />
        </ActionPanel>
      }
    />
  );
}
