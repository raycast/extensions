import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Form,
  Icon,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { lstat, readdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { useState } from "react";
import { tildePath } from "../../lib/actions/paths";
import { journalFor } from "../../lib/create-flow";
import { showFailure } from "../../lib/feedback";
import { getTargetFolder } from "../../lib/finder/target";
import {
  type IntelligentPlan,
  planFromRules,
  planPrompt,
  planToWorkflow,
  PLAN_SYSTEM,
  validatePlan,
} from "../../lib/intelligence/plan";
import { extractJson } from "../../lib/intelligence/providers";
import { ensureConsent, getAiSettings, getCompleter } from "../../lib/intelligence/settings";
import {
  type Category,
  type NameSuggestion,
  suggestFolders,
  suggestNames,
  summarize,
} from "../../lib/intelligence/smart";
import { executeMoves, planIntoFolder } from "../../lib/organize/execute";
import type { Preferences } from "../../lib/prefs";
import { relocateAll } from "../../lib/rename/relocate";
import { fingerprint } from "../../lib/filesystem/stat";
import { walk } from "../../lib/scan/walk";
import { raycastStorage } from "../../lib/storage/kv";
import { createWorkflowStore, describeStep } from "../../lib/workflows/engine";
import type { OperationItem } from "../../lib/operations/types";
import { AnalyzeView } from "../AnalyzeView";
import { DuplicatesView } from "../DuplicatesView";
import { DryRunView } from "../workflows/DryRunView";
import { RunWorkflowView } from "../workflows/RunWorkflowView";

const EXAMPLES = [
  "Move PDFs older than 30 days to Archive",
  "Put invoices into Documents/Invoices",
  "Optimize images larger than 5 MB",
  "Rename photos with the date taken",
  "Zip videos larger than 1 GB",
  "Clean up installers in Downloads",
  "Show me duplicate files in Downloads",
];

function providerLabel(): string {
  try {
    return getCompleter()?.label ?? "built-in rules";
  } catch (e) {
    return (e as Error).message;
  }
}

async function makePlan(request: string, folder: string, signal?: AbortSignal) {
  const completer = getCompleter();
  if (!completer) return { plan: planFromRules(request, { folder }), problems: [] as string[], by: "built-in rules" };
  if (!(await ensureConsent(completer, false))) throw new Error("Not sent: you didn't allow it");
  const sample = (await readdir(folder).catch(() => [] as string[])).filter((n) => !n.startsWith(".")).slice(0, 40);
  const answer = await completer.complete(PLAN_SYSTEM, planPrompt(request, { folder, sample }), signal);
  const check = validatePlan(extractJson(answer), { folder });
  if (!check.plan) throw new Error(check.problems.join(". "));
  return { plan: check.plan, problems: check.problems, by: completer.label };
}

async function filesFor(plan: IntelligentPlan): Promise<string[]> {
  const out: string[] = [];
  for await (const e of walk(plan.folder, { maxDepth: plan.recursive ? undefined : 0, maxEntries: 20_000 })) {
    if (!e.isDir || e.isBundle) out.push(e.path);
  }
  return out;
}

function PlanView({ request, folder, prefs }: { request: string; folder: string; prefs: Preferences }) {
  const { data, isLoading, error } = usePromise(
    async () => {
      const r = await makePlan(request, folder);
      return { ...r, files: await filesFor(r.plan) };
    },
    [],
    { onError: () => undefined },
  );
  if (error)
    return (
      <Detail
        navigationTitle="Ask FileKit"
        markdown={`## Couldn't make a plan\n\n${error.message}\n\n${(error as { hint?: string }).hint ?? ""}`}
        actions={
          <ActionPanel>
            <Action title="Choose Intelligence…" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    );
  const plan = data?.plan;
  const workflow = plan ? planToWorkflow(plan, request.slice(0, 60)) : undefined;
  const files = data?.files ?? [];
  const save = async () => {
    if (!workflow) return;
    await createWorkflowStore(raycastStorage).update((list) => [...list, workflow]);
    await showToast({ style: Toast.Style.Success, title: "Saved as a workflow", message: "Find it in Run Workflow" });
  };
  const runActions = workflow ? (
    <>
      <Action.Push
        title="Preview Changes"
        icon={Icon.Eye}
        target={<DryRunView paths={files} workflow={workflow} inputs={{}} prefs={prefs} />}
      />
      <Action.Push
        title="Run Plan"
        icon={Icon.Play}
        shortcut={{ modifiers: ["cmd"], key: "return" }}
        target={<RunWorkflowView paths={files} workflow={workflow} prefs={prefs} />}
      />
      <Action
        title="Save as Workflow"
        icon={Icon.SaveDocument}
        shortcut={Keyboard.Shortcut.Common.Save}
        onAction={() => void save().catch(showFailure)}
      />
    </>
  ) : null;
  return (
    <List isLoading={isLoading} navigationTitle="Plan" searchBarPlaceholder={plan?.summary || request}>
      {plan && (
        <>
          <List.Section title="Plan" subtitle={`by ${data?.by}`}>
            <List.Item
              title={tildePath(plan.folder)}
              subtitle={`${files.length} ${files.length === 1 ? "item" : "items"}${plan.recursive ? ", including subfolders" : ""}`}
              icon={Icon.Folder}
              accessories={[{ text: "No changes yet" }]}
              actions={<ActionPanel>{runActions}</ActionPanel>}
            />
            {plan.steps.map((s, i) => (
              <List.Item
                key={i}
                title={`${i + 1}. ${describeStep(s)}`}
                icon={Icon.ChevronRight}
                actions={<ActionPanel>{runActions}</ActionPanel>}
              />
            ))}
          </List.Section>
          {plan.extras.length > 0 && (
            <List.Section title="Also">
              {plan.extras.map((x) => (
                <List.Item
                  key={x}
                  title={x === "find-duplicates" ? "Find Duplicates" : "Analyze Folder"}
                  subtitle={tildePath(plan.folder)}
                  icon={x === "find-duplicates" ? { source: "find-duplicates.png" } : { source: "analyze-folder.png" }}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="Open"
                        target={
                          x === "find-duplicates" ? (
                            <DuplicatesView root={plan.folder} prefs={prefs} />
                          ) : (
                            <AnalyzeView root={plan.folder} prefs={prefs} />
                          )
                        }
                      />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
          {(data?.problems.length ?? 0) > 0 && (
            <List.Section title="Left Out">
              {data?.problems.map((p) => (
                <List.Item key={p} title={p} icon={{ source: Icon.Warning, tintColor: Color.Orange }} />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}

/** Type what you want done; get a reviewable plan built from FileKit's own safe steps. */
export function AskFileKit({ prefs }: { prefs: Preferences }) {
  const { push } = useNavigation();
  const [text, setText] = useState("");
  const folder = usePromise(async () => (await getTargetFolder(prefs.defaultFolder)).path, [], {
    onError: () => undefined,
  });
  const where = folder.data ?? prefs.defaultFolder;
  const ask = (request: string) => push(<PlanView request={request} folder={where} prefs={prefs} />);
  return (
    <List
      isLoading={folder.isLoading}
      searchText={text}
      onSearchTextChange={setText}
      filtering={false}
      searchBarPlaceholder="Describe what to do, e.g. move PDFs older than 30 days to Archive"
    >
      {text.trim().length > 2 && (
        <List.Section title="Request">
          <List.Item
            title={text}
            subtitle={`in ${tildePath(where)}`}
            icon={Icon.Wand}
            accessories={[{ text: providerLabel() }]}
            actions={
              <ActionPanel>
                <Action title="Make a Plan" icon={Icon.Wand} onAction={() => ask(text)} />
                <Action title="Choose Intelligence…" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title="Try" subtitle={`Plans are made with ${providerLabel()}; nothing runs until you say so`}>
        {EXAMPLES.map((e) => (
          <List.Item
            key={e}
            title={e}
            icon={Icon.LightBulb}
            actions={
              <ActionPanel>
                <Action title="Make a Plan" icon={Icon.Wand} onAction={() => ask(e)} />
                <Action title="Edit Request" icon={Icon.Pencil} onAction={() => setText(e)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

// MARK: Smart Rename

export function SmartRenameView({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const { data, isLoading, error, revalidate } = usePromise(
    async () => {
      const completer = getCompleter();
      const send = getAiSettings().sendContents;
      if (!(await ensureConsent(completer, Boolean(send && completer?.remote))))
        throw new Error("Not sent: you didn't allow it");
      return {
        list: await suggestNames(paths, completer, { sendContents: send }),
        by: completer?.label ?? "built-in rules",
      };
    },
    [],
    { onError: () => undefined },
  );
  const list = (data?.list ?? []).map((s) => ({ ...s, name: edits[s.path] ?? s.name }));
  const apply = async () => {
    const todo = list.filter((s) => !skip.has(s.path));
    try {
      const result = await relocateAll(todo.map((s) => ({ from: s.path, to: join(dirname(s.path), s.name) })));
      const items: OperationItem[] = [];
      for (const r of result.done) {
        const print = await fingerprint(r.to, { tree: true });
        if (print) items.push({ path: r.to, originalPath: r.from, fingerprint: print });
      }
      if (items.length)
        await journalFor(prefs).record({ type: "rename", label: `Smart Rename: ${items.length} files`, items });
      await showToast({
        style: result.failed.length ? Toast.Style.Failure : Toast.Style.Success,
        title: `Renamed ${result.done.length}`,
        message: result.failed[0]?.reason ?? "Undo puts the old names back",
      });
      revalidate();
    } catch (e) {
      await showFailure(e);
    }
  };
  return (
    <List
      isLoading={isLoading}
      navigationTitle="Smart Rename"
      searchBarPlaceholder={data ? `Suggestions by ${data.by}` : "Reading files…"}
    >
      <List.EmptyView
        icon={Icon.Pencil}
        title={error ? "Couldn't suggest names" : isLoading ? "Reading files…" : "No better names found"}
        description={error?.message ?? "Files without a title, heading, date or readable text keep their names."}
      />
      {list.map((s: NameSuggestion) => (
        <List.Item
          key={s.path}
          title={s.name}
          subtitle={basename(s.path)}
          icon={
            skip.has(s.path)
              ? { source: Icon.Circle, tintColor: Color.SecondaryText }
              : { source: Icon.CheckCircle, tintColor: Color.Green }
          }
          accessories={[{ text: s.from }]}
          actions={
            <ActionPanel>
              <Action title="Rename All Checked" icon={Icon.Pencil} onAction={apply} />
              <Action
                title={skip.has(s.path) ? "Include" : "Skip This File"}
                icon={Icon.Circle}
                shortcut={Keyboard.Shortcut.Common.Edit}
                onAction={() =>
                  setSkip((x) => {
                    const n = new Set(x);
                    if (n.has(s.path)) n.delete(s.path);
                    else n.add(s.path);
                    return n;
                  })
                }
              />
              <Action.Push
                title="Edit Name"
                icon={Icon.Text}
                target={<EditNameForm initial={s.name} onDone={(v) => setEdits((e) => ({ ...e, [s.path]: v }))} />}
              />
              <Action.ShowInFinder path={s.path} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function EditNameForm({ initial, onDone }: { initial: string; onDone: (name: string) => void }) {
  const { pop } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Use Name"
            onSubmit={(v: { name: string }) => {
              if (v.name.trim()) onDone(v.name.trim());
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField placeholder="Folder name" id="name" title="Name" defaultValue={initial} />
    </Form>
  );
}

// MARK: Suggest Folders

/**
 * Where to sort into, and what: one selected folder means "the files in it"; anything else means the
 * selected files themselves, sorted within their own folder.
 */
export async function sortTargets(paths: string[]): Promise<{ root: string; targets: string[] }> {
  if (paths.length === 1 && (await lstat(paths[0]).catch(() => undefined))?.isDirectory()) {
    const root = paths[0];
    return { root, targets: (await readdir(root)).filter((n) => !n.startsWith(".")).map((n) => join(root, n)) };
  }
  return { root: dirname(paths[0]), targets: paths };
}

export function SuggestFoldersView({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { data, isLoading, error, revalidate } = usePromise(
    async () => {
      const completer = getCompleter();
      const send = getAiSettings().sendContents;
      if (!(await ensureConsent(completer, Boolean(send && completer?.remote))))
        throw new Error("Not sent: you didn't allow it");
      const { root, targets } = await sortTargets(paths);
      return {
        root,
        cats: await suggestFolders(targets, completer, { sendContents: send }),
        by: completer?.label ?? "built-in rules",
      };
    },
    [],
    { onError: () => undefined },
  );
  const groups = new Map<string, Category[]>();
  for (const c of data?.cats ?? []) groups.set(c.folder, [...(groups.get(c.folder) ?? []), c]);
  const apply = async () => {
    const root = data?.root;
    if (!root) return;
    try {
      const plan = [];
      for (const [folder, cats] of groups)
        plan.push(
          ...(await planIntoFolder(
            cats.map((c) => c.path),
            join(root, folder),
          )),
        );
      const r = await executeMoves(
        root,
        plan.map((p) => ({ ...p, toRel: relativeTo(root, p.toDir) })),
      );
      if (r.items.length)
        await journalFor(prefs).record({
          type: "organize",
          label: `Sorted ${r.items.length} files into folders`,
          items: r.items,
          createdFolders: r.createdFolders,
        });
      await showToast({
        style: Toast.Style.Success,
        title: `Moved ${r.items.length} files`,
        message: r.failed[0]?.reason ?? "Undo puts them back",
      });
      revalidate();
    } catch (e) {
      await showFailure(e);
    }
  };
  return (
    <List
      isLoading={isLoading}
      navigationTitle="Suggest Folders"
      searchBarPlaceholder={data ? `${groups.size} folders, by ${data.by}` : "Reading files…"}
    >
      <List.EmptyView
        icon={Icon.Folder}
        title={error ? "Couldn't suggest folders" : isLoading ? "Reading files…" : "Nothing to sort"}
        description={error?.message}
      />
      {[...groups.entries()].map(([folder, cats]) => (
        <List.Section key={folder} title={folder} subtitle={`${cats.length}`}>
          {cats.map((c) => (
            <List.Item
              key={c.path}
              title={basename(c.path)}
              icon={{ fileIcon: c.path }}
              accessories={[{ text: c.reason }]}
              actions={
                <ActionPanel>
                  <Action title="Move All into These Folders" icon={Icon.Folder} onAction={apply} />
                  <Action.ShowInFinder path={c.path} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

const relativeTo = (root: string, dir: string) => (dir.startsWith(`${root}/`) ? dir.slice(root.length + 1) : dir);

// MARK: Summary

export function SummaryView({ path }: { path: string }) {
  const { data, isLoading, error } = usePromise(
    async () => {
      const completer = getCompleter();
      const send = getAiSettings().sendContents;
      if (completer?.remote && send && !(await ensureConsent(completer, true)))
        throw new Error("Not sent: you didn't allow it");
      return summarize(path, completer, { sendContents: send });
    },
    [],
    { onError: () => undefined },
  );
  const md = error
    ? `## Couldn't summarize\n\n${error.message}`
    : data
      ? [
          `## ${data.title ?? basename(path)}`,
          data.points.length ? data.points.map((p) => `- ${p}`).join("\n") : "_No readable text found._",
          data.keywords.length ? `**Keywords:** ${data.keywords.join(", ")}` : "",
          `_Summary by ${data.from}_`,
        ].join("\n\n")
      : "";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Summary"
      markdown={md}
      metadata={
        data && Object.keys(data.facts).length ? (
          <Detail.Metadata>
            {Object.entries(data.facts).map(([k, v]) => (
              <Detail.Metadata.Label key={k} title={k} text={v} />
            ))}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        data ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Summary" content={md} />
            <Action title="Choose Intelligence…" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
