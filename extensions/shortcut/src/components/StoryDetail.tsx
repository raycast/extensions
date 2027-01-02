import { useMemo } from "react";
import { ActionPanel, Detail } from "@raycast/api";
import { getMemberAvatar, getStoryColor } from "../helpers/storyHelpers";
import { Story } from "@useshortcut/client";
import { useProject, useStory, useWorkspace, Workspace } from "../hooks";
import { capitalize } from "../utils/string";
import StoryActions from "./StoryActions";

const storyTasksMarkdown = (story: Story) => {
  if (story.tasks.length === 0) {
    return "";
  }

  const tasklist = story.tasks
    .map((task) => {
      const checkboxFiller = task.complete ? "x" : " ";

      return `- [${checkboxFiller}] ${task.description}`;
    })
    .join("\n");

  return `### Tasks

${tasklist}
`;
};

export default function StoryDetail({ storyId, mutate }: { storyId: number; mutate?: () => void }) {
  const { data: story, isLoading, mutate: mutateStory } = useStory(storyId);
  const workspace = useWorkspace();
  const { groups, iterations, memberMap, workflowMap } = workspace;
  const storyMarkdown = useStoryMarkdown(story, memberMap);
  const { data: project } = useProject(story?.project_id as number);

  const workflow = story && workflowMap[story.workflow_id];

  const storyState = useMemo(() => {
    if (!workflow || !story) {
      return;
    }

    return workflow.states.find((state) => state.id === story.workflow_state_id);
  }, [workflow, story]);

  const storyTeam = useMemo(() => {
    if (!groups || !story?.group_id) {
      return;
    }

    return groups.find((group) => group.id === story.group_id);
  }, [story, groups]);

  const storyIteration = useMemo(() => {
    if (!iterations || !story?.iteration_id) {
      return;
    }

    return iterations.find((iteration) => iteration.id === story.iteration_id);
  }, [story, iterations]);

  const requester = useMemo(() => {
    if (!memberMap || !story) {
      return;
    }

    return memberMap[story.requested_by_id];
  }, [story]);

  const owners = useMemo(() => {
    if (!memberMap || !story) {
      return;
    }

    return story.owner_ids.map((ownerId) => memberMap[ownerId]);
  }, [story]);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={story?.name}
      markdown={storyMarkdown}
      actions={
        <ActionPanel title="Story Actions">
          <StoryActions
            mutate={async () => {
              await mutateStory();
              if (mutate) {
                mutate();
              }
            }}
            story={story}
            workspace={workspace}
          />
        </ActionPanel>
      }
      metadata={
        story && (
          <Detail.Metadata>
            <Detail.Metadata.Link target={story.app_url} title="Open Story URL" text="Link" />

            {storyTeam && (
              <Detail.Metadata.TagList title="Team">
                <Detail.Metadata.TagList.Item text={storyTeam.name} color={storyTeam.color} />
              </Detail.Metadata.TagList>
            )}

            {storyState && <Detail.Metadata.Label title="Status" text={storyState.name} />}

            {story.labels.length > 0 && (
              <Detail.Metadata.TagList title="Labels">
                {story.labels.map((label) => (
                  <Detail.Metadata.TagList.Item text={label.name} color={label.color} key={label.id} />
                ))}
              </Detail.Metadata.TagList>
            )}

            {project && <Detail.Metadata.Label title="Project" text={project.name} />}

            <Detail.Metadata.Separator />

            {storyIteration && <Detail.Metadata.Label title="Iteration" text={storyIteration.name} />}

            {story.story_type && (
              <Detail.Metadata.TagList title="Type">
                <Detail.Metadata.TagList.Item
                  text={capitalize(story.story_type)}
                  color={getStoryColor(story.story_type)}
                />
              </Detail.Metadata.TagList>
            )}

            <Detail.Metadata.Separator />

            {requester && (
              <Detail.Metadata.TagList title="Requester">
                <Detail.Metadata.TagList.Item text={requester?.profile.name || ""} icon={getMemberAvatar(requester)} />
              </Detail.Metadata.TagList>
            )}

            {owners && (
              <Detail.Metadata.TagList title="Owners">
                {owners?.map((owner) => {
                  return (
                    <Detail.Metadata.TagList.Item
                      key={owner.id}
                      text={owner?.profile?.name || ""}
                      icon={getMemberAvatar(owner)}
                    />
                  );
                })}

                {owners?.length === 0 && <Detail.Metadata.TagList.Item text="No owners" />}
              </Detail.Metadata.TagList>
            )}

            {(story.estimate || story.deadline) && <Detail.Metadata.Separator />}

            {story.estimate && <Detail.Metadata.Label title="Estimate" text={String(story.estimate)} />}

            {story.deadline && (
              <Detail.Metadata.Label title="Deadline" text={new Date(story.deadline).toLocaleString()} />
            )}
          </Detail.Metadata>
        )
      }
    />
  );
}

function useStoryMarkdown(story: Story | undefined, memberMap: Workspace["memberMap"]) {
  const storyCommentsMarkdown = (story: Story) => {
    if (story.comments.length === 0) {
      return "";
    }

    const comments = story.comments
      .map((comment) => {
        const author = memberMap?.[comment.author_id!];
        const commentLines = (comment.text ?? "").split("\n");

        const commentText = commentLines
          .map((line) => {
            if (line.length === 0) {
              return `>    `;
            } else {
              return `> ${line}`;
            }
          })
          .join("\n");

        const createdAt = new Date(comment.created_at);
        const createdText = createdAt.toLocaleString();

        return `> ${author?.profile?.name} - ${createdText} \\
${commentText}
>

---

`;
      })
      .join("\n");

    return `### Comments

${comments}
`;
  };

  function generateStoryMarkdown(story?: Story) {
    if (!story) {
      return "";
    }

    return `# ${story.name}
  
${story.description}

---

${storyTasksMarkdown(story)}
${storyCommentsMarkdown(story)}
  `;
  }

  const storyMarkdown = useMemo(() => {
    return generateStoryMarkdown(story);
  }, [story, memberMap]);

  return storyMarkdown;
}
