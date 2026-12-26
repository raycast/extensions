import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  Form,
  Icon,
  List,
  open,
  showHUD,
  showInFinder,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { useState } from "react";
import { applyEdits, saveNextTo } from "../../lib/actions/dev-flows";
import { tildePath } from "../../lib/actions/paths";
import { conflictHandlers } from "../../lib/create-flow";
import { buildProjectContext, type ContextFormat } from "../../lib/dev/context";
import { fileLink, gitStatus, mermaidStructure, projectHealth, repoInfo } from "../../lib/dev/git";
import { BUILT_IN_EXCLUDES } from "../../lib/dev/ignore";
import {
  analyzeLog,
  codeStats,
  diffEnv,
  inspectInfra,
  jsonLinesToCsv,
  parseConfig,
  planProjectReplace,
  structuralDiff,
} from "../../lib/dev/projectdev";
import { showFailure } from "../../lib/feedback";
import { createFile } from "../../lib/filesystem/create";
import type { Preferences } from "../../lib/prefs";

const name = (p: string) => basename(p);

// MARK: Export Project Context

export function ExportContextForm({ root, prefs }: { root: string; prefs: Preferences }) {
  const { push } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Build Context"
            icon={Icon.Document}
            onSubmit={(v: {
              format: ContextFormat;
              tests: boolean;
              docs: boolean;
              tree: boolean;
              maxKB: string;
              budget: string;
            }) =>
              push(
                <ContextResultView
                  root={root}
                  prefs={prefs}
                  format={v.format}
                  options={{
                    includeTests: v.tests,
                    includeDocs: v.docs,
                    tree: v.tree,
                    maxFileKB: Number(v.maxKB),
                    maxChars: Number(v.budget) * 4,
                  }}
                />,
              )
            }
          />
        </ActionPanel>
      }
    >
      <Form.Description title="Project" text={tildePath(root)} />
      <Form.Dropdown id="format" title="Format" defaultValue="md">
        <Form.Dropdown.Item value="md" title="Markdown" />
        <Form.Dropdown.Item value="txt" title="Plain text" />
        <Form.Dropdown.Item value="xml" title="XML (for Claude)" />
        <Form.Dropdown.Item value="json" title="JSON" />
      </Form.Dropdown>
      <Form.Checkbox id="tree" title="Include" label="File tree" defaultValue={true} />
      <Form.Checkbox id="tests" label="Tests" defaultValue={false} />
      <Form.Checkbox id="docs" label="Documentation" defaultValue={false} />
      <Form.Dropdown id="maxKB" title="Largest File" defaultValue="256">
        <Form.Dropdown.Item value="64" title="64 KB" />
        <Form.Dropdown.Item value="256" title="256 KB" />
        <Form.Dropdown.Item value="1024" title="1 MB" />
      </Form.Dropdown>
      <Form.Dropdown id="budget" title="Token Budget" defaultValue="200000">
        <Form.Dropdown.Item value="32000" title="32K tokens" />
        <Form.Dropdown.Item value="128000" title="128K tokens" />
        <Form.Dropdown.Item value="200000" title="200K tokens" />
        <Form.Dropdown.Item value="1000000" title="1M tokens" />
      </Form.Dropdown>
      <Form.Description text="Follows .gitignore and skips dependencies, build output, lockfiles, binaries, hidden files such as .env, and any file that looks like it holds a secret. That check is a safety net, not a guarantee: look before you share." />
    </Form>
  );
}

function ContextResultView({
  root,
  prefs,
  format,
  options,
}: {
  root: string;
  prefs: Preferences;
  format: ContextFormat;
  options: Parameters<typeof buildProjectContext>[2];
}) {
  const { data, isLoading, error } = usePromise(() => buildProjectContext(root, format, options), [], {
    onError: () => undefined,
  });
  const save = async () => {
    if (!data) return;
    try {
      const r = await createFile(
        { dir: join(homedir(), "Downloads"), name: `${name(root)} context.${format}`, content: data.text },
        { ...conflictHandlers(prefs), policy: "keep-both" },
      );
      if (r.status === "created") {
        await showInFinder(r.path);
        await showHUD("Saved the project context to Downloads");
      }
    } catch (e) {
      await showFailure(e);
    }
  };
  const md = error
    ? `## Couldn't build the context\n\n${error.message}`
    : data
      ? [
          `## ${name(root)}`,
          `**${data.files.length} files · about ${data.tokens.toLocaleString()} tokens** (${(data.chars / 1024).toFixed(0)} KB)`,
          data.excluded.length
            ? `### Left out\n\n${data.excluded
                .slice(0, 40)
                .map((e) => `- \`${e.path}\`: ${e.reason}`)
                .join("\n")}`
            : "",
          `### Included\n\n${data.files
            .slice(0, 200)
            .map((f) => `- \`${f}\``)
            .join("\n")}`,
        ].join("\n\n")
      : "Collecting files…";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Project Context"
      markdown={md}
      actions={
        data ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Context" content={data.text} />
            <Action
              title="Save to Downloads"
              icon={Icon.SaveDocument}
              shortcut={Keyboard.Shortcut.Common.Save}
              onAction={save}
            />
            <Action.Paste title="Paste Context" content={data.text} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

// MARK: Replace in Project

export function ReplaceInProjectForm({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { push } = useNavigation();
  const [error, setError] = useState<string>();
  return (
    <Form
      navigationTitle="Replace in Files"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Preview Changes"
            icon={Icon.Eye}
            onSubmit={(v: {
              find: string;
              replace: string;
              regex: boolean;
              caseSensitive: boolean;
              wholeWord: boolean;
            }) => {
              if (!v.find) return setError("Enter what to find");
              if (v.regex) {
                try {
                  new RegExp(v.find);
                } catch {
                  return setError("That isn't a valid pattern");
                }
              }
              push(<ReplacePreviewView paths={paths} prefs={prefs} {...v} />);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description title="In" text={paths.length === 1 ? tildePath(paths[0]) : `${paths.length} items`} />
      <Form.TextField
        placeholder="Text or pattern to find"
        id="find"
        title="Find"
        error={error}
        onChange={() => setError(undefined)}
        autoFocus
      />
      <Form.TextField
        placeholder="Replace with"
        id="replace"
        title="Replace With"
        info="With a pattern, $1, $2… insert groups and $& the whole match"
      />
      <Form.Checkbox id="regex" title="Options" label="Pattern (regular expression)" defaultValue={false} />
      <Form.Checkbox id="caseSensitive" label="Match case" defaultValue={false} />
      <Form.Checkbox id="wholeWord" label="Whole words" defaultValue={false} />
      <Form.Description text="Follows .gitignore and skips dependencies and binaries. You see every change first; originals are backed up, and Undo restores them." />
    </Form>
  );
}

function ReplacePreviewView(props: {
  paths: string[];
  prefs: Preferences;
  find: string;
  replace: string;
  regex: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
}) {
  const { pop } = useNavigation();
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const { data, isLoading } = usePromise(() => planProjectReplace(props.paths, props.find, props.replace, props), []);
  const files = data ?? [];
  const total = files.filter((f) => !skip.has(f.path)).reduce((n, f) => n + f.count, 0);
  const root = props.paths.length === 1 ? props.paths[0] : dirname(props.paths[0]);
  const apply = async () => {
    try {
      const edits = files.filter((f) => !skip.has(f.path)).map((f) => ({ path: f.path, contents: f.newText }));
      if (edits.length === 0) return;
      await applyEdits(edits, `Replaced “${props.find.slice(0, 30)}”`, props.prefs);
      pop();
    } catch (e) {
      await showFailure(e);
    }
  };
  return (
    <List
      isLoading={isLoading}
      navigationTitle="Preview"
      searchBarPlaceholder={`${total} replacements in ${files.length - skip.size} files`}
    >
      <List.EmptyView icon={Icon.MagnifyingGlass} title={isLoading ? "Searching…" : "No matches"} />
      {files.map((f) => (
        <List.Section key={f.path} title={relative(root, f.path) || name(f.path)} subtitle={`${f.count}`}>
          {(f.lines.length ? f.lines : [{ line: 0, before: "(changes span several lines)", after: "" }]).map((l) => (
            <List.Item
              key={`${f.path}-${l.line}`}
              title={l.after || l.before}
              subtitle={l.after ? l.before : undefined}
              icon={
                skip.has(f.path)
                  ? { source: Icon.Circle, tintColor: Color.SecondaryText }
                  : { source: Icon.ArrowRight, tintColor: Color.Green }
              }
              accessories={l.line ? [{ text: `line ${l.line}` }] : []}
              actions={
                <ActionPanel>
                  <Action title={`Replace ${total} Matches`} icon={Icon.Checkmark} onAction={apply} />
                  <Action
                    title={skip.has(f.path) ? "Include This File" : "Skip This File"}
                    icon={Icon.Circle}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    onAction={() =>
                      setSkip((s) => {
                        const n = new Set(s);
                        if (n.has(f.path)) n.delete(f.path);
                        else n.add(f.path);
                        return n;
                      })
                    }
                  />
                  <Action.ShowInFinder path={f.path} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

// MARK: Project insights (code stats, health, structure)

export function ProjectInsightsView({ root }: { root: string }) {
  const { data, isLoading } = usePromise(async () => {
    const [stats, health, mermaid, repo] = await Promise.all([
      codeStats(root),
      projectHealth(root),
      mermaidStructure(root, 2, (rel) => BUILT_IN_EXCLUDES.has(rel.split("/").pop() ?? "")),
      repoInfo(root).catch(() => undefined),
    ]);
    const changes = repo ? await gitStatus(repo.root).catch(() => undefined) : undefined;
    const counts = new Map<string, number>();
    for (const st of changes?.values() ?? []) counts.set(st, (counts.get(st) ?? 0) + 1);
    return { stats, health, mermaid, repo, changes: [...counts.entries()].map(([k, v]) => `${v} ${k}`).join(", ") };
  });
  const s = data?.stats;
  const pct = (n: number) =>
    s && s.total.code + s.total.comment ? Math.round((n / (s.total.code + s.total.comment)) * 100) : 0;
  const md = data
    ? [
        `## ${name(root)}`,
        s
          ? `| Language | Files | Code | Comments | Blank |\n| --- | ---: | ---: | ---: | ---: |\n${s.languages
              .map(
                (l) =>
                  `| ${l.language} | ${l.files} | ${l.code.toLocaleString()} | ${l.comment.toLocaleString()} | ${l.blank.toLocaleString()} |`,
              )
              .join(
                "\n",
              )}\n| **Total** | **${s.total.files}** | **${s.total.code.toLocaleString()}** | **${s.total.comment.toLocaleString()}** (${pct(s.total.comment)}%) | **${s.total.blank.toLocaleString()}** |`
          : "",
        `### Health\n\n${data.health.map((h) => `${h.ok ? "✅" : "⚠️"} **${h.title}**: ${h.detail}`).join("\n\n")}`,
        s?.largest.length
          ? `### Largest files\n\n${s.largest.map((f) => `- \`${f.path}\`: ${f.lines.toLocaleString()} lines`).join("\n")}`
          : "",
        `### Structure\n\n\`\`\`mermaid\n${data.mermaid}\n\`\`\``,
      ]
        .filter(Boolean)
        .join("\n\n")
    : "Reading the project…";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Project Insights"
      markdown={md}
      metadata={
        data?.repo ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Branch" text={data.repo.branch ?? "(detached)"} />
            <Detail.Metadata.Label title="Commit" text={data.repo.commit.slice(0, 10)} />
            <Detail.Metadata.Label title="Changes" text={data.changes || "None"} />
            {data.repo.web && (
              <Detail.Metadata.Link
                title="Remote"
                text={data.repo.web.replace(/^https:\/\//, "")}
                target={data.repo.web}
              />
            )}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        data ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Mermaid Diagram" content={data.mermaid} />
            <Action.CopyToClipboard title="Copy Report" content={md} />
            {data.repo?.web && <Action.OpenInBrowser title="Open Repository" url={data.repo.web} />}
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

// MARK: Git links

export async function copyGitLink(path: string, permalink: boolean) {
  try {
    const info = await repoInfo(path);
    const url = fileLink(info, path, { permalink });
    await Clipboard.copy(url);
    await showHUD(`Copied ${permalink ? "permalink" : "link"} to ${name(path)}`);
  } catch (e) {
    await showFailure(e, "Couldn't make a link");
  }
}

export async function openRepository(path: string) {
  try {
    const info = await repoInfo(path);
    if (!info.web) throw new Error("This repository has no web remote");
    await open(info.web);
  } catch (e) {
    await showFailure(e, "Couldn't open the repository");
  }
}

// MARK: Comparisons, infrastructure, logs

export function EnvCompareView({ paths }: { paths: string[] }) {
  const { data, isLoading, error } = usePromise(
    async () => diffEnv(await readFile(paths[0], "utf8"), await readFile(paths[1], "utf8")),
    [],
    { onError: () => undefined },
  );
  const [a, b] = paths.map(name);
  const sections: [string, string[], Color][] = data
    ? [
        [`Only in ${a}`, data.onlyA, Color.Orange],
        [`Only in ${b}`, data.onlyB, Color.Orange],
        ["Different values", data.different, Color.Blue],
        ["Same", data.same, Color.SecondaryText],
      ]
    : [];
  return (
    <List
      isLoading={isLoading}
      navigationTitle={`${a} ↔ ${b}`}
      searchBarPlaceholder="Values are compared but never shown"
    >
      <List.EmptyView title={error ? "Couldn't read the files" : "No keys"} description={error?.message} />
      {sections.map(([title, keys, color]) => (
        <List.Section key={title} title={title} subtitle={String(keys.length)}>
          {keys.map((k) => (
            <List.Item
              key={k}
              title={k}
              icon={{ source: Icon.Key, tintColor: color }}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Key" content={k} />
                  <Action.CopyToClipboard
                    title="Copy All Missing Keys"
                    content={[...(data?.onlyA ?? []), ...(data?.onlyB ?? [])].join("\n")}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

export function DriftView({ paths }: { paths: string[] }) {
  const { data, isLoading, error } = usePromise(
    async () =>
      structuralDiff(parseConfig(await readFile(paths[0], "utf8")), parseConfig(await readFile(paths[1], "utf8"))),
    [],
    { onError: () => undefined },
  );
  const colors = { added: Color.Green, removed: Color.Red, changed: Color.Blue } as const;
  return (
    <List
      searchBarPlaceholder="Search differences…"
      isLoading={isLoading}
      navigationTitle={`${name(paths[0])} → ${name(paths[1])}`}
    >
      <List.EmptyView
        icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
        title={error ? "Couldn't parse the files" : "Same configuration"}
        description={error?.message ?? "Every key and value matches (formatting and key order don't count)."}
      />
      {(data ?? []).map((d) => (
        <List.Item
          key={`${d.kind}-${d.path}`}
          title={d.path}
          subtitle={d.kind === "changed" ? `${d.from} → ${d.to}` : (d.to ?? d.from)}
          icon={{
            source: d.kind === "added" ? Icon.PlusCircle : d.kind === "removed" ? Icon.MinusCircle : Icon.ArrowRight,
            tintColor: colors[d.kind],
          }}
          accessories={[{ tag: { value: d.kind, color: colors[d.kind] } }]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Path" content={d.path} />
              <Action.CopyToClipboard
                title="Copy All Differences"
                content={(data ?? [])
                  .map((x) => `${x.kind} ${x.path}${x.from ? ` ${x.from}` : ""}${x.to ? ` → ${x.to}` : ""}`)
                  .join("\n")}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export function InfraView({ path }: { path: string }) {
  const { data, isLoading, error } = usePromise(
    async () => inspectInfra(name(path), await readFile(path, "utf8")),
    [],
    { onError: () => undefined },
  );
  return (
    <List searchBarPlaceholder="Search this file…" isLoading={isLoading} navigationTitle={name(path)}>
      <List.EmptyView
        title={error ? "Couldn't read it" : "Nothing recognized"}
        description={error?.message ?? "Dockerfiles, Compose files, Kubernetes manifests and Terraform are supported."}
      />
      {["warning", "info"].map((level) => (
        <List.Section key={level} title={level === "warning" ? "Worth a Look" : "Overview"}>
          {(data ?? [])
            .filter((f) => f.level === level)
            .map((f, i) => (
              <List.Item
                key={`${f.title}-${i}`}
                title={f.title}
                subtitle={f.detail}
                icon={level === "warning" ? { source: Icon.Warning, tintColor: Color.Orange } : Icon.Info}
                actions={
                  <ActionPanel>
                    <Action.CopyToClipboard
                      title="Copy Findings"
                      content={(data ?? [])
                        .map((x) => `${x.level === "warning" ? "!" : "-"} ${x.title}: ${x.detail}`)
                        .join("\n")}
                    />
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}

export function LogView({ path, prefs }: { path: string; prefs: Preferences }) {
  const { data, isLoading, error } = usePromise(
    async () => {
      const text = await readFile(path, "utf8");
      return { report: analyzeLog(text.length > 50 * 1024 * 1024 ? text.slice(-50 * 1024 * 1024) : text), text };
    },
    [],
    { onError: () => undefined },
  );
  const r = data?.report;
  const peak = r ? Math.max(1, ...r.perHour.map(([, n]) => n)) : 1;
  const md = error
    ? `## Couldn't read the log\n\n${error.message}`
    : r
      ? [
          `## ${name(path)}`,
          `**${r.lines.toLocaleString()} lines**${r.first ? ` · ${r.first} → ${r.last}` : ""}${r.jsonLines ? ` · ${r.jsonLines.toLocaleString()} JSON lines` : ""}`,
          Object.keys(r.levels).length
            ? `| Level | Lines |\n| --- | ---: |\n${Object.entries(r.levels)
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => `| ${k} | ${v.toLocaleString()} |`)
                .join("\n")}`
            : "",
          r.perHour.length
            ? `### By hour\n\n\`\`\`\n${r.perHour
                .slice(-48)
                .map(([h, n]) => `${h}h ${"█".repeat(Math.max(1, Math.round((n / peak) * 30)))} ${n}`)
                .join("\n")}\n\`\`\``
            : "",
          `### Most frequent\n\n${r.top.map((t) => `- ${t.count}× ${t.level ? `**${t.level}** ` : ""}\`${t.message.replace(/`/g, "'")}\``).join("\n")}`,
        ]
          .filter(Boolean)
          .join("\n\n")
      : "Reading…";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Log Analysis"
      markdown={md}
      actions={
        data ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Summary" content={md} />
            {r?.jsonLines ? (
              <Action
                title="Save JSON Lines as CSV"
                icon={Icon.SaveDocument}
                onAction={() =>
                  saveNextTo(path, `${name(path).replace(/\.[^.]+$/, "")}.csv`, jsonLinesToCsv(data.text), prefs).catch(
                    showFailure,
                  )
                }
              />
            ) : null}
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
