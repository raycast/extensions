import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { Project, Story, StorySlim, StorySearchResult } from "@useshortcut/client";
import { Workspace } from "../hooks";
import { getOwnersAccessoryItems, getStoryColor } from "../helpers/storyHelpers";
import StoryDetail from "./StoryDetail";
import StoryActions from "./StoryActions";

export default function StoryListItem({
  project,
  story,
  workspace,
  mutate,
}: {
  project?: Project;
  story: Story | StorySlim | StorySearchResult;
  workspace: Workspace;
  mutate?: () => void;
}) {
  const owners = story.owner_ids.map((ownerId) => workspace.memberMap?.[ownerId]);

  return (
    <List.Item
      key={story.id}
      title={story.name}
      icon={Icon.Ellipsis}
      subtitle={`#${story.id}`}
      accessories={
        [
          story.estimate &&
            ({
              text: story.estimate.toString(),
              tooltip: "Estimate",
            } as List.Item.Accessory),

          ...getOwnersAccessoryItems(owners),

          project
            ? {
                icon: {
                  source: Icon.CircleFilled,
                  tintColor: project.color,
                },
                tooltip: project.name,
              }
            : ({
                icon: Icon.Circle,
                tooltip: "No project",
              } as List.Item.Accessory),

          story.story_type &&
            ({
              icon: {
                source: Icon.Dot,
                tintColor: getStoryColor(story.story_type),
              },
              tooltip: story.story_type,
            } as List.Item.Accessory),
        ].filter(Boolean) as List.Item.Accessory[]
      }
      actions={
        <ActionPanel>
          <Action.Push
            icon={Icon.Sidebar}
            title="View Story"
            target={<StoryDetail storyId={story.id} mutate={mutate} />}
          />

          <StoryActions
            mutate={async () => {
              if (mutate) {
                mutate();
              }
            }}
            story={story}
            workspace={workspace}
          />
        </ActionPanel>
      }
    />
  );
}
