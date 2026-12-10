import { Action, ActionPanel, Color, Icon, Image, Keyboard, List } from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils";
import path from "node:path";
import { FileActions } from "./components/FileActions";
import { FixAction } from "./components/fixes";
import { MigrationPreview } from "./components/MigrationPreview";
import { SectionList } from "./components/SectionList";
import { readConfigFile } from "./lib/config-file";
import { diagnoseDocument, diagnoseLegacyDirs, diagnoseMarkdown, Issue, Severity, sortIssues } from "./lib/doctor";
import { contractHome, globalConfigDir } from "./lib/paths";
import { listProjectEntries, loadExtensionSchema } from "./lib/raycast";
import { globalScopes, projectScopes, Scope, scopeDisplayName } from "./lib/scope";
import { LoadErrorList } from "./components/LoadErrorList";

interface FileReport {
  scope: Scope;
  issues: Issue[];
}

interface DoctorReport {
  files: FileReport[];
  checked: number;
}

async function checkScope(scope: Scope): Promise<Issue[]> {
  if (!scope.exists) return [];
  const [{ schema }, doc] = await Promise.all([loadExtensionSchema(scope.fileKind), readConfigFile(scope.path)]);
  return diagnoseDocument(scope, doc, schema);
}

async function runDoctor(): Promise<DoctorReport> {
  const global = globalScopes();
  const globalScope = global.find((s) => s.kind === "global")!;
  const projects = await listProjectEntries();

  const reports = new Map<string, FileReport>();
  const add = (scope: Scope, issues: Issue[]) => {
    if (issues.length === 0) return;
    const report = reports.get(scope.id) ?? { scope, issues: [] };
    report.issues.push(...issues);
    reports.set(scope.id, report);
  };

  let checked = 0;
  const tasks: Promise<void>[] = [];
  for (const scope of global) {
    if (scope.exists) checked++;
    tasks.push(checkScope(scope).then((issues) => add(scope, issues)));
  }
  tasks.push(diagnoseLegacyDirs(globalScope, globalConfigDir()).then((issues) => add(globalScope, issues)));
  const { schema } = await loadExtensionSchema("opencode");
  tasks.push(diagnoseMarkdown(globalScope, schema).then((issues) => add(globalScope, issues)));
  for (const project of projects) {
    const [direct, dotDir] = projectScopes(project.dir);
    for (const scope of [direct, dotDir]) {
      if (scope.exists) checked++;
      tasks.push(checkScope(scope).then((issues) => add(scope, issues)));
    }
    tasks.push(diagnoseLegacyDirs(dotDir, path.join(project.dir, ".opencode")).then((issues) => add(dotDir, issues)));
    tasks.push(diagnoseMarkdown(dotDir, schema).then((issues) => add(dotDir, issues)));
  }
  await Promise.all(tasks);

  const rank = (report: FileReport) =>
    Math.min(...report.issues.map((i) => ["error", "warning", "info"].indexOf(i.severity)));
  const files = [...reports.values()]
    .map((report) => ({ ...report, issues: sortIssues(report.issues) }))
    .sort((a, b) => rank(a) - rank(b) || scopeDisplayName(a.scope).localeCompare(scopeDisplayName(b.scope)));
  return { files, checked };
}

const SEVERITY: Record<Severity, { icon: Image.ImageLike; label: string; color: Color }> = {
  error: { icon: { source: Icon.XMarkCircle, tintColor: Color.Red }, label: "Error", color: Color.Red },
  warning: { icon: { source: Icon.Warning, tintColor: Color.Orange }, label: "Warning", color: Color.Orange },
  info: { icon: { source: Icon.LightBulb, tintColor: Color.Blue }, label: "Suggestion", color: Color.Blue },
};

const FIX_DESCRIPTIONS: Record<NonNullable<Issue["fix"]>["type"], string> = {
  migrate:
    "Press ↵ to preview the migration. The new settings mean the same as the old ones, and a backup is saved first.",
  "move-secret": "Press ↵ to move the value to a private file and reference it with `{file:…}`.",
  "add-schema": "Press ↵ to add the `$schema` line at the top of the file.",
  "rename-dir": "Press ↵ to rename the folder.",
};

function issueMarkdown(issue: Issue): string {
  const lines = [`## ${issue.title}`, "", issue.detail, "", `**File:** \`${contractHome(issue.scope.path)}\``];
  if (issue.path) lines.push("", `**Setting:** \`${issue.path.join(".")}\``);
  lines.push(
    "",
    issue.fix ? `**Fix:** ${FIX_DESCRIPTIONS[issue.fix.type]}` : "_No automatic fix. Open the file to change it._",
  );
  return lines.join("\n");
}

export default function Command() {
  const [showDetail, setShowDetail] = useCachedState("doctor.showDetail", true);
  const { data, isLoading, error, revalidate } = useCachedPromise(runDoctor, [], {
    onError: (error) => {
      void showFailureToast(error, { title: "Couldn't check OpenCode config" });
    },
  });

  const total = data?.files.reduce((sum, f) => sum + f.issues.length, 0) ?? 0;

  // A failed check must never read as "No Problems Found", nor show an earlier, cached report.
  if (error) {
    return (
      <LoadErrorList error={error} isLoading={isLoading} title="Couldn't Check OpenCode Config" onRetry={revalidate} />
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail && total > 0}
      searchBarPlaceholder={data ? `Search ${total} issue${total === 1 ? "" : "s"}` : "Search issues"}
    >
      {data && (
        <List.EmptyView
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          title="No Problems Found"
          description={`Checked ${data.checked} config file${data.checked === 1 ? "" : "s"}.`}
          actions={
            <ActionPanel>
              <Action title="Check Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {data?.files.map((file) => {
        const outdated = file.issues.some((i) => i.fix?.type === "migrate");
        return (
          <List.Section
            key={file.scope.id}
            title={scopeDisplayName(file.scope)}
            subtitle={`${file.issues.length} issue${file.issues.length === 1 ? "" : "s"}`}
          >
            {file.issues.map((issue) => (
              <List.Item
                key={issue.id}
                icon={SEVERITY[issue.severity].icon}
                title={issue.title}
                keywords={[file.scope.path, SEVERITY[issue.severity].label]}
                accessories={
                  showDetail
                    ? undefined
                    : [
                        ...(issue.fix ? [{ tag: { value: "Fixable", color: Color.Green } }] : []),
                        { tag: { value: SEVERITY[issue.severity].label, color: SEVERITY[issue.severity].color } },
                      ]
                }
                detail={<List.Item.Detail markdown={issueMarkdown(issue)} />}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <FixAction issue={issue} onDidChange={revalidate} />
                      {outdated && !file.scope.readOnly && (
                        <Action.Push
                          title="Migrate All Outdated in This File…"
                          icon={Icon.Wand}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                          target={<MigrationPreview scope={file.scope} onDidChange={revalidate} />}
                        />
                      )}
                      {file.scope.exists && (
                        <Action.Push
                          title="Open Settings"
                          icon={Icon.Gear}
                          target={<SectionList scope={file.scope} onDidChange={revalidate} />}
                        />
                      )}
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action
                        title={showDetail ? "Hide Details" : "Show Details"}
                        icon={Icon.Sidebar}
                        shortcut={{ modifiers: ["cmd"], key: "d" }}
                        onAction={() => setShowDetail(!showDetail)}
                      />
                      <Action
                        title="Check Again"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={revalidate}
                      />
                    </ActionPanel.Section>
                    <FileActions scope={file.scope} onDidChange={revalidate} />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}
