import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { LookGrid } from "./components/card-views";
import { RepositoryList } from "./components/repository-list";
import { CommitForMe } from "./components/commit-for-me";
import { SetupForm, UseOnGitHub } from "./components/setup-form";
import { useSetupStatus } from "./lib/hooks";
import { github } from "./lib/github";
import { actionRef, followsLatest, movedTo, pinnedBySha, profileRepo, workflowRunUrl } from "./lib/setup";

const ago = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return days < 1 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};

/** Where glancecard stands on your GitHub, and the way to set it up or change it. */
function SetUpGlancecard() {
  const { data: status, isLoading, error, revalidate } = useSetupStatus();
  // The year in review is one line beside the profile; the view re-reads the workflow before changing it.
  const addYear =
    status?.workflow && !status.workflow.setup.year ? (
      <Action.Push
        title="Add Year in Review"
        icon={Icon.Calendar}
        target={<UseOnGitHub request={{ profile: true, year: true }} />}
      />
    ) : null;
  // With a workflow, a change is one card at a time (its file keeps everything else); starting
  // over is there, named for what it does.
  const setUp = status?.workflow ? (
    <>
      <Action.Push title="Add a Repository Card" icon={Icon.PlusCircle} target={<RepositoryList initial="" pushed />} />
      <Action.Push
        title="Change Your Profile Card"
        icon={Icon.Person}
        target={<LookGrid target={{ kind: "profile", login: status.login }} pushed />}
      />
      {addYear}
      <Action.Push title="Start over with a New Workflow" icon={Icon.Wand} target={<SetupForm />} />
    </>
  ) : (
    <Action.Push title="Set up Glancecard" icon={Icon.Wand} target={<SetupForm />} />
  );
  const refresh = (
    <Action
      title="Check Again"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );
  if (!status) {
    return (
      <List isLoading={isLoading}>
        {error ? (
          <List.EmptyView
            icon={Icon.Warning}
            title="Could not read your GitHub"
            description={error.message}
            actions={<ActionPanel>{refresh}</ActionPanel>}
          />
        ) : null}
      </List>
    );
  }
  const { login, home, workflow, dependabot, latest, lastRun, cards } = status;
  const repo = profileRepo(login);
  // Only against a release GitHub named: a guess would read a newer pin as behind and move it back.
  const behind = latest && workflow?.version && !followsLatest(workflow.version, latest) ? latest : null;
  const moveTo = behind && workflow && !pinnedBySha(workflow.text) ? actionRef(behind) : behind;

  return (
    <List isLoading={isLoading}>
      <List.Item
        title="Profile repository"
        subtitle={repo}
        icon={
          home ? { source: Icon.CheckCircle, tintColor: Color.Green } : { source: Icon.Circle, tintColor: Color.Orange }
        }
        accessories={[{ text: home ? `branch ${home.branch}` : "not created yet" }]}
        actions={
          <ActionPanel>
            {setUp}
            {home ? (
              <Action.OpenInBrowser title="Open on GitHub" url={home.url} />
            ) : (
              <Action.OpenInBrowser
                title="Create Profile Repository"
                url={`https://github.com/new?name=${login}&visibility=public`}
              />
            )}
            {refresh}
          </ActionPanel>
        }
      />
      <List.Item
        title="Workflow"
        subtitle={workflow ? workflow.path : "no glancecard workflow yet"}
        icon={
          workflow
            ? {
                source: behind ? Icon.ExclamationMark : Icon.CheckCircle,
                tintColor: behind ? Color.Yellow : Color.Green,
              }
            : { source: Icon.Circle, tintColor: Color.Orange }
        }
        accessories={
          workflow
            ? [
                ...(behind ? [{ tag: { value: `${behind} out`, color: Color.Yellow } }] : []),
                { text: workflow.version ?? "unpinned" },
              ]
            : [{ text: latest ? `${latest} is the latest` : "latest release unknown" }]
        }
        actions={
          <ActionPanel>
            {workflow && behind ? (
              <CommitForMe
                title={`Update to ${moveTo} for Me`}
                repo={repo}
                changes={async () => ({
                  workflow: { path: workflow.path, text: await movedTo(workflow.text, behind), was: workflow.text },
                })}
              />
            ) : null}
            {setUp}
            {workflow ? <Action.OpenInBrowser title="Open Workflow on GitHub" url={workflow.url} /> : null}
            {workflow ? (
              <Action.OpenInBrowser
                title="Run It on GitHub"
                icon={Icon.Play}
                url={workflowRunUrl(login, workflow.path)}
              />
            ) : null}
            <Action.OpenInBrowser
              title="Release Notes"
              icon={Icon.Document}
              url="https://github.com/gfazioli/glancecard/releases"
            />
            {refresh}
          </ActionPanel>
        }
      />
      <List.Item
        title="Dependabot"
        subtitle={
          dependabot.watchesActions
            ? "moves the workflow to each new glancecard release"
            : dependabot.present
              ? "does not watch GitHub Actions yet"
              : "not set up: new releases will not reach your cards"
        }
        icon={
          dependabot.watchesActions
            ? { source: Icon.CheckCircle, tintColor: Color.Green }
            : { source: Icon.Circle, tintColor: Color.Orange }
        }
        actions={
          <ActionPanel>
            {home && !dependabot.watchesActions ? (
              <CommitForMe title="Set up Dependabot for Me" repo={repo} changes={{ dependabot: true }} />
            ) : null}
            {setUp}
            {refresh}
          </ActionPanel>
        }
      />
      {workflow ? (
        <List.Item
          title="Last run"
          subtitle={lastRun ? (lastRun.conclusion ?? lastRun.status) : "never run: run it once from the Actions tab"}
          icon={
            !lastRun
              ? { source: Icon.Circle, tintColor: Color.Orange }
              : lastRun.conclusion === "success"
                ? { source: Icon.CheckCircle, tintColor: Color.Green }
                : lastRun.conclusion
                  ? { source: Icon.XMarkCircle, tintColor: Color.Red }
                  : { source: Icon.Clock, tintColor: Color.Blue }
          }
          accessories={lastRun ? [{ text: ago(lastRun.at) }] : []}
          actions={
            <ActionPanel>
              {lastRun ? <Action.OpenInBrowser title="Open Run on GitHub" url={lastRun.url} /> : null}
              <Action.OpenInBrowser
                title="Run It on GitHub"
                icon={Icon.Play}
                url={workflowRunUrl(login, workflow.path)}
              />
              {refresh}
            </ActionPanel>
          }
        />
      ) : null}
      {workflow ? (
        <List.Item
          title="Year in review"
          subtitle={
            workflow.setup.year
              ? "drawn beside your profile card"
              : "off: one line beside your profile card turns it on"
          }
          icon={
            workflow.setup.year
              ? { source: Icon.CheckCircle, tintColor: Color.Green }
              : { source: Icon.Circle, tintColor: Color.SecondaryText }
          }
          actions={
            <ActionPanel>
              {addYear}
              <Action.Push
                title="Show Year in Review"
                icon={Icon.Eye}
                target={<LookGrid target={{ kind: "year", login }} pushed />}
              />
              {refresh}
            </ActionPanel>
          }
        />
      ) : null}
      {workflow ? (
        <List.Item
          title="Cards"
          subtitle={cards.length ? cards.join(", ") : `none yet in ${workflow.outDir}/`}
          icon={{ source: Icon.Image, tintColor: cards.length ? Color.Green : Color.Orange }}
          accessories={[{ text: `${cards.length}` }]}
          actions={
            <ActionPanel>
              {home ? (
                <Action.OpenInBrowser
                  title="Open Cards on GitHub"
                  url={`${home.url}/tree/${home.branch}/${workflow.outDir}`}
                />
              ) : null}
              {setUp}
              {refresh}
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}

export default withAccessToken(github)(SetUpGlancecard);
