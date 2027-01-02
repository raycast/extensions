import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Icon,
  Keyboard,
  List,
  closeMainWindow,
  confirmAlert,
  environment,
  getPreferenceValues,
  openExtensionPreferences,
  showHUD,
  useNavigation,
} from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { statSync } from "fs";
import { join } from "path";
import { listRuns, startRun, status } from "./run";
import { RunView, STATUS } from "./run-view";
import {
  command,
  expand,
  commandLine,
  inRepo,
  inventory,
  inventoryOption,
  isReadOnly,
  playbooks,
  shortcuts,
  Playbook,
  CommandOptions,
} from "./repo";

const SCRIPTS = {
  Terminal: `on run argv
  tell application "Terminal"
    activate
    do script (item 1 of argv)
  end tell
end run`,
  iTerm: `on run argv
  tell application "iTerm"
    activate
    set w to (create window with default profile)
    tell current session of w to write text (item 1 of argv)
  end tell
end run`,
};

const RUNS = join(environment.supportPath, "runs");

async function confirmed(args: string[], needsConfirm: boolean) {
  if (!needsConfirm) return true;
  const running = listRuns(RUNS).filter((r) => status(RUNS, r) === "running").length;
  return confirmAlert({
    title: "Really run on the servers?",
    message: running ? `Warning: another run is already active (${running}).\n${commandLine(args)}` : commandLine(args),
    primaryAction: { title: "Run", style: Alert.ActionStyle.Destructive },
  });
}

function useRunner(repo: string) {
  const { push } = useNavigation();
  return async (args: string[], needsConfirm: boolean) => {
    if (!(await confirmed(args, needsConfirm))) return;
    try {
      const { environment: variables } = getPreferenceValues<Preferences>();
      push(<RunView dir={RUNS} run={startRun(RUNS, repo, args, variables)} />);
    } catch (error) {
      await showFailureToast(error, { title: "Could not start" });
    }
  };
}

async function runInTerminal(repo: string, args: string[], needsConfirm: boolean) {
  if (!(await confirmed(args, needsConfirm))) return;
  const { terminal } = getPreferenceValues<Preferences>();
  try {
    await closeMainWindow();
    await runAppleScript(SCRIPTS[terminal], [inRepo(repo, args)]);
  } catch (error) {
    await Clipboard.copy(inRepo(repo, args));
    await showHUD(`${terminal} unavailable, command copied`);
    await showFailureToast(error, { title: terminal });
  }
}

function PlaybookActions({ repo, playbook }: { repo: string; playbook: Playbook }) {
  const run = useRunner(repo);
  const { editor, terminal, inventory: preference, playbookDir } = getPreferenceValues<Preferences>();
  const option = inventoryOption(repo, preference);
  const path = join(playbookDir?.trim() || ".", playbook.file);
  const build = (options: CommandOptions = {}) => command(path, { inventory: option, ...options });
  const { groups, hosts } = inventory(repo, option);
  const targets = [
    ...groups.map((g) => ({ name: g, icon: Icon.TwoPeople })),
    ...hosts.map((h) => ({ name: h, icon: Icon.HardDrive })),
  ];
  const targetMenu = (title: string, dryRun: boolean, shortcut: { modifiers: ("cmd" | "shift")[]; key: "l" | "d" }) => (
    <ActionPanel.Submenu title={title} icon={dryRun ? Icon.Eye : Icon.Play} shortcut={shortcut}>
      {targets.map((t) => (
        <Action
          key={t.name + t.icon}
          title={t.name}
          icon={t.icon}
          onAction={() => run(build({ limit: t.name, dryRun }), !dryRun)}
        />
      ))}
    </ActionPanel.Submenu>
  );

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action title="Dry Run" icon={Icon.Eye} onAction={() => run(build({ dryRun: true }), false)} />
        <Action title="Run on All Targets" icon={Icon.Play} onAction={() => run(build(), true)} />
        {targetMenu("Dry Run on Host or Group…", true, { modifiers: ["cmd"], key: "d" })}
        {targetMenu("Run on Host or Group…", false, { modifiers: ["cmd"], key: "l" })}
        {playbook.tags.length > 0 && (
          <ActionPanel.Submenu title="Run Only Tag…" icon={Icon.Tag} shortcut={{ modifiers: ["cmd"], key: "t" }}>
            {playbook.tags.map((tag) => (
              <Action key={tag} title={tag} icon={Icon.Tag} onAction={() => run(build({ tag }), true)} />
            ))}
          </ActionPanel.Submenu>
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title={`In ${terminal}`}>
        <Action
          title={`Dry Run in ${terminal}`}
          icon={Icon.Terminal}
          shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
          onAction={() => runInTerminal(repo, build({ dryRun: true }), false)}
        />
        <Action
          title={`Run in ${terminal}`}
          icon={Icon.Terminal}
          shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
          onAction={() => runInTerminal(repo, build(), true)}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Command"
          content={inRepo(repo, build())}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        <Action.Open
          title="Open Playbook"
          target={playbook.path}
          application={editor}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function ShortcutActions({ repo, args }: { repo: string; args: string[] }) {
  const run = useRunner(repo);
  const needsConfirm = !isReadOnly(args);
  const { terminal } = getPreferenceValues<Preferences>();
  return (
    <ActionPanel>
      <Action title="Run" icon={Icon.Play} onAction={() => run(args, needsConfirm)} />
      <Action
        title={`Run in ${terminal}`}
        icon={Icon.Terminal}
        onAction={() => runInTerminal(repo, args, needsConfirm)}
      />
      <Action.CopyToClipboard title="Copy Command" content={inRepo(repo, args)} />
    </ActionPanel>
  );
}

export default function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const repo = expand(preferences.repo);
  const dir = preferences.playbookDir?.trim() || ".";
  if (!statSync(join(repo, dir), { throwIfNoEntry: false })?.isDirectory()) {
    return (
      <List>
        <List.EmptyView
          title="Playbook folder not found"
          description={join(repo, dir)}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  return (
    <List searchBarPlaceholder="Search playbooks or tasks…">
      <List.Section title="Recent Runs">
        {listRuns(RUNS)
          .filter((r) => r.repo === repo)
          .slice(0, 5)
          .map((r) => {
            const state = STATUS[status(RUNS, r)];
            return (
              <List.Item
                key={r.id}
                title={r.command.replace(/^ansible(-playbook)? (-i \S+ )?/, "")}
                icon={state.icon}
                accessories={[{ text: state.title }, { date: new Date(r.started) }]}
                keywords={["run", "log"]}
                actions={
                  <ActionPanel>
                    <Action.Push title="Show Output" icon={Icon.Eye} target={<RunView dir={RUNS} run={r} />} />
                  </ActionPanel>
                }
              />
            );
          })}
      </List.Section>
      <List.Section title="README Shortcuts">
        {shortcuts(repo).map((s) => (
          <List.Item
            key={commandLine(s.args)}
            title={s.title}
            icon={Icon.Bolt}
            keywords={s.args.flatMap((a) => a.split(/[\s/]+/))}
            actions={<ShortcutActions repo={repo} args={s.args} />}
          />
        ))}
      </List.Section>
      <List.Section title="Playbooks">
        {playbooks(repo, dir).map((p) => (
          <List.Item
            key={p.file}
            title={p.file.replace(/\.ya?ml$/, "")}
            subtitle={p.description}
            icon={Icon.Document}
            keywords={[...p.tags, ...p.description.split(/\W+/)]}
            actions={<PlaybookActions repo={repo} playbook={p} />}
          />
        ))}
      </List.Section>
    </List>
  );
}
