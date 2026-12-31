import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";

import { fetchSkillContent } from "../api";
import { buildCliCommand, buildInstallCommand, buildSkillPageUrl, getSourceRepo, type Skill } from "../skills";
import { CopySkillContentsAction } from "./actions/CopySkillContentsAction";
import { SkillDetailView } from "./SkillDetailView";

interface SkillListItemProps {
  skill: Skill;
  active: boolean;
}

export function SkillListItem({ skill, active }: SkillListItemProps) {
  return (
    <List.Item
      id={skill.slug}
      title={skill.name}
      subtitle={skill.owner}
      keywords={[skill.slug, skill.owner, skill.name]}
      icon={{ source: Icon.Hammer, tintColor: Color.SecondaryText }}
      actions={active ? <SkillActions skill={skill} /> : undefined}
    />
  );
}

function SkillActions({ skill }: { skill: Skill }) {
  const installCommand = buildInstallCommand(skill);
  const cliCommand = buildCliCommand(skill);
  const pageUrl = buildSkillPageUrl(skill);
  const repo = getSourceRepo(skill);

  return (
    <ActionPanel>
      <Action.Push title="View Skill" icon={Icon.Sidebar} target={<SkillDetailView skill={skill} />} />
      {installCommand ? (
        <Action.CopyToClipboard
          title="Copy Install Command"
          content={installCommand}
          icon={Icon.Terminal}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "i" },
            Windows: { modifiers: ["ctrl", "shift"], key: "i" },
          }}
        />
      ) : null}
      <CopySkillContentsAction loadContent={() => fetchSkillContent(skill).then((result) => result.raw)} />
      {cliCommand ? (
        <Action.CopyToClipboard
          title="Copy UI Skills CLI Command"
          content={cliCommand}
          icon={Icon.Terminal}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "k" },
            Windows: { modifiers: ["ctrl", "shift"], key: "k" },
          }}
        />
      ) : null}
      <Action.OpenInBrowser
        title="Open on UI Skills"
        url={pageUrl}
        icon={Icon.Globe}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
      <Action.OpenInBrowser
        title="Open SKILL.md"
        url={skill.sourceUrl}
        icon={Icon.Document}
        shortcut={Keyboard.Shortcut.Common.OpenWith}
      />
      {repo ? <Action.OpenInBrowser title="Open Repository" url={repo.url} icon={Icon.Globe} /> : null}
    </ActionPanel>
  );
}
