import { Action, ActionPanel, Icon, Keyboard, List, showInFinder } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { listSkills, showSkill, Skill, skillsPath } from "./lib/agent";
import { withoutImages } from "./lib/markdown";
import { bringYabForward } from "./lib/ui";
import { errorMessage } from "./lib/yab";

async function showSkillsFolder() {
  try {
    await showInFinder(await skillsPath());
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't Show the Folder" });
  }
}

export default function Command() {
  const [selected, setSelected] = useState<string>();
  const { data, isLoading, error, revalidate } = useCachedPromise(listSkills, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't Read Yab's Skills" },
  });
  const skills = data ?? [];
  const siteSkills = skills.filter((skill) => skill.sites.length > 0);
  const systemSkills = skills.filter((skill) => skill.sites.length === 0);

  // Only the selected skill's instructions are loaded, one `yab skills show` at a time.
  const { data: document, isLoading: isLoadingDocument } = useCachedPromise(showSkill, [selected ?? ""], {
    execute: Boolean(selected),
    keepPreviousData: false,
    failureToastOptions: { title: "Couldn't Read the Skill" },
  });

  const renderItem = (skill: Skill) => (
    <List.Item
      key={skill.name}
      id={skill.name}
      icon={skill.sites.length ? Icon.Globe : Icon.Stars}
      title={skill.name}
      keywords={[...skill.sites, ...skill.description.split(/\W+/).filter((word) => word.length > 3)]}
      detail={
        <List.Item.Detail
          isLoading={selected === skill.name && isLoadingDocument}
          markdown={withoutImages(
            selected === skill.name && document ? document : `# ${skill.name}\n\n${skill.description}`,
          )}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label title="About" text={skill.description} />
              {skill.sites.length ? (
                <List.Item.Detail.Metadata.TagList title="Sites">
                  {skill.sites.map((site) => (
                    <List.Item.Detail.Metadata.TagList.Item key={site} text={site} />
                  ))}
                </List.Item.Detail.Metadata.TagList>
              ) : null}
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel title={skill.name}>
          <ActionPanel.Section>
            {selected === skill.name && document ? (
              <Action.CopyToClipboard
                title="Copy Skill Instructions"
                content={document}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            ) : null}
            <Action.CopyToClipboard title="Copy Skill Name" content={skill.name} />
            <Action title="Show Skills Folder" icon={Icon.Finder} onAction={showSkillsFolder} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={skills.length > 0}
      searchBarPlaceholder="Search skills by name or site"
      onSelectionChange={(id) => setSelected(id ?? undefined)}
    >
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.Stars}
        title={error ? "Couldn't Read Yab's Skills" : "No Skills Found"}
        description={error ? errorMessage(error) : undefined}
        actions={
          <ActionPanel>
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            <Action title="Open Yab" icon={Icon.AppWindow} onAction={bringYabForward} />
          </ActionPanel>
        }
      />
      <List.Section title="Sites" subtitle={String(siteSkills.length)}>
        {siteSkills.map(renderItem)}
      </List.Section>
      <List.Section title="System" subtitle={String(systemSkills.length)}>
        {systemSkills.map(renderItem)}
      </List.Section>
    </List>
  );
}
