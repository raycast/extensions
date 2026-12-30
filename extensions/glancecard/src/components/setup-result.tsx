// What a setup comes to: a whole workflow for whoever has none (or starts over), or one card's
// change to the workflow they have; then the README embeds and the GitHub pages that take them.
// Every change is a GitHub page the viewer commits, so reading is all the extension needs; whoever
// lets it write gets it committed and run in one confirmation instead ("… for Me").
import { Action, ActionPanel, Clipboard, Detail, Icon, Keyboard, open, showHUD, showToast, Toast } from "@raycast/api";
import { seasonHint } from "glancecard/setup";
import { usePromise } from "@raycast/utils";
import { useMemo } from "react";
import {
  DEPENDABOT_PATH,
  FALLBACK_RELEASE,
  WORKFLOW_PATH,
  actionRef,
  cardPatch,
  needsYearRelease,
  withYearRelease,
  dependabotEntry,
  buildPrompt,
  buildWorkflow,
  dependabotFile,
  editFileUrl,
  fileBase,
  newFileUrl,
  planOf,
  profileEmbed,
  profileRepo,
  readmeEditUrl,
  repositoryEmbed,
  workflowRunUrl,
  type FoundWorkflow,
  type SetupRequest,
  type SetupStatus,
  type Setup,
} from "../lib/setup";
import { lineDiff, outDirFor, reposBeside } from "../lib/workflow-patch";
import { REVIEWED_YEAR } from "../lib/cards";
import { CommitForMe } from "./commit-for-me";

const fence = (lang: string, text: string) => `\`\`\`${lang}\n${text.trimEnd()}\n\`\`\``;

const copy = async (text: string, what: string) => {
  await Clipboard.copy(text);
  await showHUD(`Copied ${what}`);
};

/** A README embed: where it goes, and the text. */
interface Embed {
  /** The repository whose README takes it. */
  full: string;
  title: string;
  text: string;
}

/** Copies an embed and opens the README editor of the repository it belongs in. */
function EmbedAction({ embed }: { embed: Embed }) {
  return (
    <Action
      title={`Copy ${embed.title} Embed and Edit README`}
      icon={Icon.Pencil}
      onAction={async () => {
        await Clipboard.copy(embed.text);
        const toast = await showToast({ style: Toast.Style.Animated, title: `Opening ${embed.full}'s README` });
        try {
          await open(await readmeEditUrl(embed.full));
          toast.style = Toast.Style.Success;
          toast.title = "Embed copied";
          toast.message = "Paste it where the card belongs, then commit";
        } catch (error) {
          toast.style = Toast.Style.Failure;
          toast.title = `Could not open ${embed.full}`;
          toast.message = error instanceof Error ? error.message : String(error);
        }
      }}
    />
  );
}

/** The workflow's file, put on GitHub: a filled-in "new file" page, or the copied text over the existing one. */
function WorkflowAction({
  status,
  path,
  text,
  exists,
}: {
  status: SetupStatus;
  path: string;
  text: string;
  exists: boolean;
}) {
  const branch = status.home?.branch ?? "main";
  if (!exists) {
    return (
      <Action.OpenInBrowser
        title="Add Workflow on GitHub"
        icon={Icon.Upload}
        url={newFileUrl(status.login, branch, path, text)}
      />
    );
  }
  return (
    <Action
      title="Copy Workflow and Open It on GitHub"
      icon={Icon.Upload}
      onAction={async () => {
        await Clipboard.copy(text);
        await showToast({ title: "Workflow copied", message: "Select all in GitHub's editor, paste, commit" });
        await open(editFileUrl(status.login, branch, path));
      }}
    />
  );
}

/** A whole setup's workflow, README embeds and prompt; throws when glancecard's editor cannot write the choice. */
function setupTexts(setup: Setup, login: string, version: string, branch: string) {
  const repo = profileRepo(login);
  const p = planOf(setup);
  const profile = setup.profile ? profileEmbed(p, login) : undefined;
  const embeds: Embed[] = [
    ...(profile ? [{ full: repo, title: "Profile", text: profile }] : []),
    ...setup.repos.map((full) => ({
      full,
      title: full,
      text: repositoryEmbed(p, full, fileBase(setup.repos, full), { login, branch }),
    })),
  ];
  // The prompt sets up the profile card always, so it is offered only with it.
  const prompt = setup.profile ? buildPrompt(setup, version) : undefined;
  return { p, yaml: buildWorkflow(setup, login, version), profile, embeds, prompt };
}

/** A whole workflow, for a viewer without one or starting over. */
export function SetupResult({ setup, status }: { setup: Setup; status: SetupStatus }) {
  const { login, home, workflow: existing } = status;
  const repo = profileRepo(login);
  // Before the repository exists its branch is unknown: raw.githubusercontent.com reads HEAD as the default one.
  const branch = home?.branch ?? "HEAD";
  const version = actionRef(status.latest ?? FALLBACK_RELEASE);
  let texts: ReturnType<typeof setupTexts>;
  try {
    texts = setupTexts(setup, login, version, branch);
  } catch (error) {
    return (
      <Detail
        navigationTitle="Your Glancecard Setup"
        markdown={`# Could not prepare the setup\n\n${error instanceof Error ? error.message : String(error)}\n\nGo back to the form and change the choice.`}
      />
    );
  }
  const { p, yaml, profile, embeds, prompt } = texts;
  const path = existing?.path ?? WORKFLOW_PATH;
  const unread = existing?.unread ?? [];
  const needsDependabot = !status.dependabot.watchesActions;

  const markdown = [
    `# Your glancecard setup`,
    !status.latest || version === status.latest
      ? `glancecard **${version}**, refreshing the cards in \`${repo}\`.`
      : `glancecard **${version}**, which follows every release (now ${status.latest}), refreshing the cards in \`${repo}\`.`,
    `*Set up for Me* commits all of it${setup.profile ? `, ${setup.year === "alone" ? "your year in review" : `your profile card${setup.year ? " and year in review" : ""}`} in the README included,` : ""} and runs it once, after you confirm the list of files; or put it on GitHub yourself, as below.`,
    p.season ? `> ${seasonHint(p.season, p.seasonPaired)}` : "",
    !home
      ? `**Your profile repository**, \`${repo}\`, does not exist yet: *Set up for Me* creates it. By hand, create it with a README (tick *Add a README file*): the cards live there, and its README is the first one people see. Then open *Set up Glancecard* again, and the workflow and the embeds go there in a click.`
      : "",
    existing
      ? `**This replaces \`${path}\`**, the whole file${existing.steps > 1 ? ` and its ${existing.steps} glancecard steps` : ""}: to change one card and keep the rest, open that card and use *Use on GitHub*. The action copies the whole file: in GitHub's editor, select all (⌘A) and paste over it.`
      : `**The workflow**, \`${WORKFLOW_PATH}\`:`,
    unread.length
      ? `**Not kept from your workflow**: ${unread.map((u) => `\`${u}\``).join(", ")}. The form cannot show ${unread.length > 1 ? "them" : "it"}, so this file writes the form's choice or the Action's default instead.`
      : "",
    fence("yaml", yaml),
    needsDependabot
      ? status.dependabot.present
        ? `**Let Dependabot move the version**: add this entry under \`updates:\` in \`${DEPENDABOT_PATH}\`:\n\n${fence("yaml", dependabotEntry())}`
        : `**Let Dependabot move the version**, \`${DEPENDABOT_PATH}\`:\n\n${fence("yaml", dependabotFile())}`
      : "",
    `**Run it once** from the Actions tab, then put the cards in your READMEs:`,
    ...embeds.map((e) => `**${e.title}**:\n\n${fence("html", e.text)}`),
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle="Your Glancecard Setup"
      markdown={markdown}
      actions={
        <ActionPanel>
          <ActionPanel.Section title="On GitHub">
            <CommitForMe
              title="Set up for Me"
              repo={repo}
              changes={{
                workflow: { path, text: yaml, was: existing?.text ?? null },
                dependabot: needsDependabot,
                // The profile's own step may write to a folder of its own, after a step for the repositories.
                readme: profile
                  ? {
                      embed: profile,
                      outDirs: [
                        existing?.outDir,
                        existing ? outDirFor(existing.text, { kind: "profile", login }) : undefined,
                      ],
                    }
                  : undefined,
              }}
              extra={embeds
                .filter((e) => e.full !== repo)
                .map((e) => (
                  <EmbedAction key={e.full} embed={e} />
                ))}
            />
            {!home ? (
              <Action.OpenInBrowser
                title="Create Profile Repository"
                icon={Icon.PlusCircle}
                url={`https://github.com/new?name=${encodeURIComponent(login)}&visibility=public`}
              />
            ) : null}
            {home ? <WorkflowAction status={status} path={path} text={yaml} exists={Boolean(existing)} /> : null}
            {home && needsDependabot ? (
              status.dependabot.present ? (
                <Action
                  title="Copy Dependabot Entry and Open It on GitHub"
                  icon={Icon.Repeat}
                  onAction={async () => {
                    await Clipboard.copy(dependabotEntry());
                    await open(editFileUrl(login, branch, DEPENDABOT_PATH));
                  }}
                />
              ) : (
                <Action.OpenInBrowser
                  title="Add Dependabot on GitHub"
                  icon={Icon.Repeat}
                  url={newFileUrl(login, branch, DEPENDABOT_PATH, dependabotFile())}
                />
              )
            ) : null}
            {home ? (
              <Action.OpenInBrowser title="Run It on GitHub" icon={Icon.Play} url={workflowRunUrl(login, path)} />
            ) : null}
            {embeds.map((e) =>
              // Without a profile repository there is no README to edit yet, nor a branch to name.
              home ? <EmbedAction key={e.full} embed={e} /> : null,
            )}
          </ActionPanel.Section>
          <ActionPanel.Section title="Copy">
            {prompt ? (
              <Action
                title="Copy Prompt for a Coding Agent"
                icon={Icon.Terminal}
                shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                onAction={() => copy(prompt, "the prompt: paste it into Claude Code or Codex")}
              />
            ) : null}
            <Action
              title="Copy Workflow"
              icon={Icon.CopyClipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={() => copy(yaml, "the workflow")}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

/** One card's change to the workflow the viewer has: the diff, the file, the card's new embed. */
export function PatchResult({
  request,
  status,
  workflow,
}: {
  request: SetupRequest;
  status: SetupStatus;
  workflow: FoundWorkflow;
}) {
  const { login, home } = status;
  const repo = profileRepo(login);
  const branch = home?.branch ?? "main";
  const result = useMemo(() => {
    try {
      return cardPatch(workflow, request, login);
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }, [workflow.text, JSON.stringify(request), login]);
  // The year on a release that cannot draw it moves glancecard on first, which may ask GitHub for a commit.
  const placed = "error" in result ? null : result.patched;
  const moving = Boolean(placed && needsYearRelease(placed));
  const release = usePromise(
    async (patch: typeof placed, latest: string | null) => (patch ? withYearRelease(patch, latest) : null),
    [placed, status.latest],
    { execute: moving, onError: () => undefined },
  );

  if ("error" in result || release.error) {
    const failed = "error" in result ? result.error : release.error?.message;
    return (
      <Detail
        markdown={`# Could not change \`${workflow.path}\`\n\n${failed}\n\nUse *Set up Glancecard* to start over with a new workflow.`}
      />
    );
  }
  if (moving && !release.data) return <Detail isLoading markdown="" />;
  const { card, plan: p } = result;
  const patched = release.data ?? result.patched;
  const unchanged = patched.text === workflow.text;
  const outDir = patched.outDir;
  const embed: Embed =
    card.kind === "profile"
      ? { full: repo, title: "Profile", text: profileEmbed(p, login, outDir) }
      : {
          full: card.full,
          title: card.full,
          text: repositoryEmbed(p, card.full, fileBase(reposBeside(patched.text, card), card.full), {
            login,
            branch,
            outDir,
          }),
        };
  // The year on its own: its embed is the year card, whichever card asked.
  const what =
    request.year || p.yearAlone ? "Your year in review" : card.kind === "profile" ? "Your profile card" : card.full;

  const markdown = [
    `# ${what} on GitHub`,
    p.season ? `> ${seasonHint(p.season, p.seasonPaired)}` : "",
    request.year ? `The year in review is drawn by your profile card's step, in its looks: ${REVIEWED_YEAR}.` : "",
    unchanged
      ? `Your workflow, \`${workflow.path}\`, already draws ${card.kind === "profile" ? "it" : "this card"} this way: only the embed is left.`
      : `**A change to \`${workflow.path}\`**, the rest of the file as it is:\n\n${patched.changes.map((c) => `- ${c}`).join("\n")}\n\n${fence("diff", lineDiff(workflow.text, patched.text))}`,
    unchanged
      ? ""
      : `*Commit for Me* commits it${card.kind === "profile" ? " and the card's embed in your README" : ""} and runs it once, after you confirm. By hand, *Copy Workflow and Open It on GitHub* copies the whole file: in GitHub's editor, select all (⌘A), paste over it and commit. Then **run it once** from the Actions tab.`,
    `**The embed** for ${card.kind === "profile" ? `your profile README${p.year ? (p.yearAlone ? ", the year in review on its own, in place of the profile card" : ", the year in review after the profile card") : ""}` : `${card.full}'s README`}${unchanged ? "" : ": the file names follow the look, so an embed already there needs this one"}:`,
    fence("html", embed.text),
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle={`${what} on GitHub`}
      markdown={markdown}
      actions={
        <ActionPanel>
          {!unchanged || card.kind === "profile" ? (
            <CommitForMe
              title="Commit for Me"
              repo={repo}
              changes={{
                workflow: unchanged ? undefined : { path: workflow.path, text: patched.text, was: workflow.text },
                readme: card.kind === "profile" ? { embed: embed.text, outDirs: [outDir, workflow.outDir] } : undefined,
              }}
              extra={card.kind === "repo" ? <EmbedAction embed={embed} /> : undefined}
            />
          ) : null}
          {unchanged ? null : <WorkflowAction status={status} path={workflow.path} text={patched.text} exists />}
          <EmbedAction embed={embed} />
          <Action.OpenInBrowser title="Run It on GitHub" icon={Icon.Play} url={workflowRunUrl(login, workflow.path)} />
          <Action title="Copy Embed" icon={Icon.Code} onAction={() => copy(embed.text, "the embed")} />
          {unchanged ? null : (
            <Action
              title="Copy Workflow"
              icon={Icon.CopyClipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={() => copy(patched.text, "the workflow")}
            />
          )}
          <Action.OpenInBrowser title="Open Workflow on GitHub" url={workflow.url} />
        </ActionPanel>
      }
    />
  );
}
