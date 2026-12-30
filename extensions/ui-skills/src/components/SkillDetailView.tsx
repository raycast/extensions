import { Action, ActionPanel, Color, Detail, Icon, Keyboard } from "@raycast/api";

import { fetchSkillContent } from "../api";
import { useSkillContent } from "../hooks/useSkillContent";
import {
  buildCliCommand,
  buildInstallCommand,
  buildSkillPageUrl,
  getSourceRepo,
  normalizeAllowedTools,
  type Skill,
} from "../skills";
import { CopySkillContentsAction } from "./actions/CopySkillContentsAction";

interface SkillDetailViewProps {
  skill: Skill;
}

export function SkillDetailView({ skill }: SkillDetailViewProps) {
  const { content, rawContent, frontmatter, isLoading, error, revalidate } = useSkillContent(skill);
  const installCommand = buildInstallCommand(skill);
  const cliCommand = buildCliCommand(skill);
  const pageUrl = buildSkillPageUrl(skill);
  const repo = getSourceRepo(skill);
  const allowedTools = normalizeAllowedTools(frontmatter["allowed-tools"]);

  const errorNote = error ? `> Could not load SKILL.md: ${error.message}\n\n` : "";
  const fallbackCommand = installCommand ?? cliCommand;
  const fallbackInstall = fallbackCommand ? `### Install\n\n\`\`\`bash\n${fallbackCommand}\n\`\`\`\n` : "";
  const markdown = isLoading
    ? `# ${skill.name}\n\nLoading SKILL.md…`
    : content
      ? content
      : `# ${skill.name}\n\n${skill.description}\n\n${errorNote}${fallbackInstall}`;

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      navigationTitle={skill.slug}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Owner" text={skill.owner} icon={Icon.Person} />
          <Detail.Metadata.Link title="UI Skills" text={skill.slug} target={pageUrl} />
          {repo ? <Detail.Metadata.Link title="Repository" text={repo.label} target={repo.url} /> : null}
          <Detail.Metadata.Link title="SKILL.md" text="Source" target={skill.sourceUrl} />
          <Detail.Metadata.Separator />
          {frontmatter.description ? (
            <Detail.Metadata.Label title="Description" text={frontmatter.description} />
          ) : null}
          {frontmatter.license ? (
            <Detail.Metadata.Label title="License" text={frontmatter.license} icon={Icon.Document} />
          ) : null}
          {frontmatter.version ? (
            <Detail.Metadata.Label title="Version" text={frontmatter.version} icon={Icon.Tag} />
          ) : null}
          {frontmatter.compatibility ? (
            <Detail.Metadata.Label title="Compatibility" text={frontmatter.compatibility} icon={Icon.Checkmark} />
          ) : null}
          {allowedTools.length > 0 ? (
            <Detail.Metadata.TagList title="Allowed Tools">
              {allowedTools.map((tool) => (
                <Detail.Metadata.TagList.Item key={tool} text={tool} color={Color.Blue} />
              ))}
            </Detail.Metadata.TagList>
          ) : null}
          <Detail.Metadata.Separator />
          {installCommand ? (
            <Detail.Metadata.Label title="Install Command" text={installCommand} icon={Icon.Terminal} />
          ) : null}
          {cliCommand ? <Detail.Metadata.Label title="UI Skills CLI" text={cliCommand} icon={Icon.Terminal} /> : null}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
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
          ) : cliCommand ? (
            <Action.CopyToClipboard title="Copy UI Skills CLI Command" content={cliCommand} icon={Icon.Terminal} />
          ) : null}
          <CopySkillContentsAction
            content={rawContent}
            loadContent={() => fetchSkillContent(skill).then((result) => result.raw)}
          />
          {installCommand && cliCommand ? (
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
          <Action
            title="Refresh"
            icon={Icon.RotateClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}
