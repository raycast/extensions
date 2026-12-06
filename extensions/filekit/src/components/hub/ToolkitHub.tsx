import {
  Action,
  ActionPanel,
  Icon,
  type Image,
  Keyboard,
  LaunchType,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import type { ComponentType } from "react";
import manifest from "../../../package.json";
import { showFailure } from "../../lib/feedback";

/** Props a command component gets when Raycast launches it; a toolkit passes the same. */
export const LAUNCH_PROPS = {
  arguments: {},
  launchType: LaunchType.UserInitiated,
  launchContext: undefined,
  fallbackText: undefined,
};

/** A command inside a toolkit: a view to push, or a no-view command to run. */
export interface HubTool {
  command: string;
  view?: ComponentType<never>;
  run?: (props: typeof LAUNCH_PROPS) => unknown;
}

export interface HubSection {
  title: string;
  tools: HubTool[];
}

interface ManifestCommand {
  name: string;
  title: string;
  description: string;
  icon?: string;
  disabledByDefault?: boolean;
}

const COMMANDS = new Map((manifest.commands as ManifestCommand[]).map((c) => [c.name, c]));

export function commandInfo(name: string): ManifestCommand {
  const c = COMMANDS.get(name);
  if (!c) throw new Error(`Unknown command ${name}`);
  return c;
}

/**
 * A toolkit: related commands under one name, like PDF Toolkit. Each tool opens right here, so the
 * commands behind it can stay turned off and out of Raycast's root search.
 */
export function ToolkitHub({ title, sections }: { title: string; sections: HubSection[] }) {
  return (
    <List navigationTitle={title} searchBarPlaceholder={`Search ${title}…`}>
      {sections.map((section) => (
        <List.Section key={section.title} title={section.title}>
          {section.tools.map((tool) => {
            const c = commandInfo(tool.command);
            const icon: Image.ImageLike = c.icon ? { source: c.icon } : Icon.Dot;
            const View = tool.view as ComponentType<typeof LAUNCH_PROPS> | undefined;
            return (
              <List.Item
                key={tool.command}
                title={c.title}
                subtitle={c.description}
                icon={icon}
                keywords={[tool.command, section.title]}
                actions={
                  <ActionPanel>
                    {View ? (
                      <Action.Push
                        title={`Open ${c.title}`}
                        icon={Icon.ArrowRight}
                        target={<View {...LAUNCH_PROPS} />}
                      />
                    ) : (
                      <Action
                        title={c.title}
                        icon={Icon.Play}
                        onAction={() => void Promise.resolve(tool.run?.(LAUNCH_PROPS)).catch(showFailure)}
                      />
                    )}
                    <Action
                      title="Give It Its Own Command…"
                      icon={Icon.Gear}
                      shortcut={Keyboard.Shortcut.Common.Edit}
                      onAction={openExtensionPreferences}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
