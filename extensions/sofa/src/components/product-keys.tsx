import { Action, ActionPanel, Icon } from "@raycast/api";
import { productKeysFor } from "../sofa/normalize";
import { installTonightCommand } from "../sofa/planner";
import { Dataset, ProductKey, Release } from "../sofa/types";
import { UpdatePlanner } from "./planner";

interface KeyGroup {
  title: string;
  keys: ProductKey[];
}

/** The keys of a release grouped by build and by where the Mac starts: "26C62 – Update from 27.x". */
function groupKeys(keys: ProductKey[]): KeyGroup[] {
  const groups = new Map<string, KeyGroup>();
  for (const key of keys) {
    const how = key.kind === "major" ? "Upgrade" : key.kind === "rsr" ? "Background Security Improvement" : "Update";
    const title = `${key.build} – ${how} from ${key.fromMajor}.x`;
    const group = groups.get(title) ?? { title, keys: [] };
    group.keys.push(key);
    groups.set(title, group);
  }
  return [...groups.values()];
}

/** Planner and product key actions for a macOS release; nothing for other platforms. */
export function UpdateActions(props: { release: Release; dataset: Dataset }) {
  const { release, dataset } = props;
  if (release.platform !== "macos") return null;
  const groups = groupKeys(productKeysFor(dataset.productKeys, release.version));
  return (
    <ActionPanel.Section title="Update Planning">
      <Action.Push
        title="Plan Update…"
        icon={Icon.Calendar}
        shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
        target={
          <UpdatePlanner dataset={dataset} initialVersion={release.version} navigationTitle="Plan macOS Update" />
        }
      />
      {groups.length > 0 && (
        <ActionPanel.Submenu
          title="Copy Product Keys…"
          icon={Icon.Key}
          shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
        >
          {groups.map((group) => (
            <Action.CopyToClipboard
              key={group.title}
              title={group.title}
              content={group.keys.map((key) => key.key).join("\n")}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      {groups.length > 0 && (
        <ActionPanel.Submenu
          title="Copy Install Tonight Command…"
          icon={Icon.Terminal}
          shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
        >
          {groups.map((group) => (
            <Action.CopyToClipboard
              key={group.title}
              title={group.title}
              content={installTonightCommand(group.keys.map((key) => key.key))}
            />
          ))}
        </ActionPanel.Submenu>
      )}
    </ActionPanel.Section>
  );
}
