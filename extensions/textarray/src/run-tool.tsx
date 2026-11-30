/**
 * Run TextArray Tool — search a text tool and run it on the selected text (or
 * clipboard) entirely locally, then paste or copy the result.
 *
 * The tools are the exact same pure `run()` functions that power textarray.com,
 * imported through the generated catalog. Nothing is sent anywhere: the text is
 * read from the selection/clipboard, transformed in-process, and written back.
 * "Open on textarray.com" carries the input in the URL fragment (#s=…), which
 * the browser never sends to a server — same local-only guarantee as the site's
 * share links.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Icon,
  List,
  Toast,
  closeMainWindow,
  showHUD,
  showToast,
  Keyboard,
  useNavigation,
} from "@raycast/api";
import { catalog, type CatalogTool } from "./catalog.gen";
import { ClipboardHistory } from "./clipboard-history";
import { OptionsForm } from "./options-form";
import {
  NO_INPUT,
  SITE,
  type RunResult,
  pushRecent,
  readInput,
  readPinned,
  readRecents,
  runTool,
  targetDeeplink,
  toolIcon,
  toolUrl,
  writePinned,
} from "./lib";

const USE_AS_INPUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "i" },
  Windows: { modifiers: ["ctrl", "shift"], key: "i" },
};

const CLIPBOARD_HISTORY: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "h" },
  Windows: { modifiers: ["ctrl", "shift"], key: "h" },
};

const COPY_DEEPLINK: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "d" },
  Windows: { modifiers: ["ctrl", "shift"], key: "d" },
};

const ALL = "all";

/** Markdown for the result view: the output verbatim in a fenced block. */
/**
 * `text` in a fenced block longer than any backtick run inside it, so neither
 * output nor an error message — which can echo a fragment of the input — is
 * ever read as Markdown. A loop, not `Math.max(...runs)`: a large code-like
 * output has more backtick runs than a call can take arguments.
 */
function fenced(text: string): string {
  let longest = 0;
  let run = 0;
  for (const ch of text) {
    run = ch === "`" ? run + 1 : 0;
    if (run > longest) longest = run;
  }
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}\n${text}\n${fence}`;
}

function resultMarkdown(tool: CatalogTool, res: RunResult): string {
  if (res.error) return `## ${tool.name}\n\n${fenced(res.error)}`;
  return fenced(res.output ?? "");
}

function groupByCategory(tools: CatalogTool[]): [string, CatalogTool[]][] {
  const groups = new Map<string, CatalogTool[]>();
  for (const tool of tools) {
    const list = groups.get(tool.category) ?? [];
    list.push(tool);
    groups.set(tool.category, list);
  }
  return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

/** Result of one tool, shown before anything is pasted or copied. */
function ResultView(props: {
  tool: CatalogTool;
  input: string;
  onUseAsInput: (text: string) => void;
}) {
  const { tool, input, onUseAsInput } = props;
  const [res, setRes] = useState<RunResult | undefined>();
  const [optionsVersion, setOptionsVersion] = useState(0);
  const { pop } = useNavigation();

  useEffect(() => {
    // Same guard as paste/copy: a transform with nothing to transform must not
    // open a blank result that offers to paste, copy or chain it.
    if (tool.mode === "transform" && !input) {
      setRes({ error: NO_INPUT });
      return;
    }
    runTool(tool, input).then(setRes);
  }, [tool, input, optionsVersion]);

  const output = res?.output ?? "";
  return (
    <Detail
      isLoading={res === undefined}
      navigationTitle={tool.name}
      markdown={res ? resultMarkdown(tool, res) : ""}
      metadata={
        res && !res.error ? (
          <Detail.Metadata>
            <Detail.Metadata.Label
              title="Tool"
              text={tool.name}
              icon={toolIcon(tool)}
            />
            <Detail.Metadata.Label title="Category" text={tool.category} />
            {res.tally ? (
              <Detail.Metadata.Label title="Result" text={res.tally} />
            ) : null}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label
              title="Input"
              text={`${input.length} chars`}
            />
            <Detail.Metadata.Label
              title="Output"
              text={`${output.length} chars`}
            />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        res && !res.error ? (
          <ActionPanel>
            <Action.Paste title="Paste Result to App" content={output} />
            <Action.CopyToClipboard
              title="Copy Result to Clipboard"
              content={output}
            />
            <Action
              title="Use Result as Input"
              icon={Icon.ArrowRight}
              shortcut={USE_AS_INPUT}
              onAction={() => {
                onUseAsInput(output);
                pop();
              }}
            />
            <Action.OpenInBrowser
              title="Open on Textarray.com"
              url={toolUrl(tool, input)}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
            {tool.options.length > 0 ? (
              <Action.Push
                title="Set Options"
                icon={Icon.Gear}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={
                  <OptionsForm
                    tool={tool}
                    onSaved={() => setOptionsVersion((v) => v + 1)}
                  />
                }
              />
            ) : null}
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

export default function Command() {
  const [input, setInput] = useState<string>("");
  const [loadingInput, setLoadingInput] = useState(true);
  const [pinned, setPinned] = useState<string[]>([]);
  const [recents, setRecents] = useState<string[]>([]);
  const [category, setCategory] = useState(ALL);

  useEffect(() => {
    readInput()
      .then(setInput)
      .finally(() => setLoadingInput(false));
    readPinned().then(setPinned);
    readRecents().then(setRecents);
  }, []);

  const categories = useMemo(() => groupByCategory(catalog), []);
  const sections = useMemo(
    () =>
      category === ALL
        ? categories
        : categories.filter(([name]) => name === category),
    [categories, category],
  );
  const recentTools = useMemo(
    () =>
      recents
        .map((slug) => catalog.find((t) => t.slug === slug))
        .filter((t): t is CatalogTool => t !== undefined),
    [recents],
  );
  const pinnedTools = useMemo(
    () =>
      pinned
        .map((slug) => catalog.find((t) => t.slug === slug))
        .filter((t): t is CatalogTool => t !== undefined),
    [pinned],
  );

  async function togglePin(tool: CatalogTool) {
    const next = pinned.includes(tool.slug)
      ? pinned.filter((s) => s !== tool.slug)
      : [...pinned, tool.slug];
    setPinned(next);
    await writePinned(next);
    await showToast({
      style: Toast.Style.Success,
      title: next.includes(tool.slug) ? "Pinned" : "Unpinned",
      message: tool.name,
    });
  }

  /** Runs the tool, or explains why it can't. Undefined means "stop here". */
  async function result(tool: CatalogTool): Promise<RunResult | undefined> {
    if (tool.mode === "transform" && !input) {
      await showToast({
        style: Toast.Style.Failure,
        title: NO_INPUT,
      });
      return undefined;
    }
    const res = await runTool(tool, input);
    if (res.error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tool.name,
        message: res.error,
      });
      return undefined;
    }
    return res;
  }

  async function paste(tool: CatalogTool) {
    const res = await result(tool);
    if (!res) return;
    setRecents(await pushRecent(tool.slug));
    await Clipboard.paste(res.output ?? "");
    await closeMainWindow();
    await showHUD(res.tally ? `Pasted · ${res.tally}` : "Pasted");
  }

  async function copy(tool: CatalogTool) {
    const res = await result(tool);
    if (!res) return;
    setRecents(await pushRecent(tool.slug));
    await Clipboard.copy(res.output ?? "");
    await closeMainWindow();
    await showHUD(res.tally ? `Copied · ${res.tally}` : "Copied");
  }

  async function useAsInput(tool: CatalogTool) {
    const res = await result(tool);
    if (!res) return;
    setInput(res.output ?? "");
    setRecents(await pushRecent(tool.slug));
    await showToast({
      style: Toast.Style.Success,
      title: "Result is now the input",
      message: res.tally || `${(res.output ?? "").length} chars`,
    });
  }

  function item(tool: CatalogTool, section: string) {
    const isPinned = pinned.includes(tool.slug);
    return (
      <List.Item
        key={`${section}:${tool.slug}`}
        title={tool.name}
        subtitle={tool.mode === "generate" ? "generator" : undefined}
        keywords={[tool.slug, tool.category]}
        icon={toolIcon(tool)}
        accessories={
          isPinned && section !== "pinned" && section !== "recent"
            ? [{ icon: Icon.Pin, tooltip: "Pinned" }]
            : undefined
        }
        actions={
          <ActionPanel>
            {/* The original four, in their original order — new actions are appended after them. */}
            <ActionPanel.Section>
              <Action
                title="Paste Result to App"
                icon={Icon.Clipboard}
                onAction={() => paste(tool)}
              />
              <Action
                title="Copy Result to Clipboard"
                icon={Icon.CopyClipboard}
                shortcut={{
                  macOS: { modifiers: ["cmd"], key: "c" },
                  Windows: { modifiers: ["ctrl"], key: "c" },
                }}
                onAction={() => copy(tool)}
              />
              <Action.OpenInBrowser
                title="Open on Textarray.com"
                url={toolUrl(tool, input)}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
              <Action
                title="Reload Input from Selection"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={async () => {
                  setLoadingInput(true);
                  setInput(await readInput());
                  setLoadingInput(false);
                }}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              <Action.Push
                title="Preview Result"
                icon={Icon.Eye}
                shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
                target={
                  <ResultView
                    tool={tool}
                    input={input}
                    onUseAsInput={setInput}
                  />
                }
              />
              <Action
                title="Use Result as Input"
                icon={Icon.ArrowRight}
                shortcut={USE_AS_INPUT}
                onAction={() => useAsInput(tool)}
              />
              <Action
                title={isPinned ? "Unpin Tool" : "Pin Tool"}
                icon={isPinned ? Icon.PinDisabled : Icon.Pin}
                shortcut={Keyboard.Shortcut.Common.Pin}
                onAction={() => togglePin(tool)}
              />
              <Action.CopyToClipboard
                title="Copy Tool Link"
                content={`${SITE}/${tool.slug}`}
                shortcut={Keyboard.Shortcut.Common.CopyDeeplink}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              {tool.options.length > 0 ? (
                <Action.Push
                  title="Set Options"
                  icon={Icon.Gear}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={<OptionsForm tool={tool} />}
                />
              ) : null}
              <Action.Push
                title="Pick Input from Clipboard History"
                icon={Icon.Clipboard}
                shortcut={CLIPBOARD_HISTORY}
                target={<ClipboardHistory onPick={setInput} />}
              />
              <Action.CopyToClipboard
                title="Copy Tool Deeplink for Quicklink"
                content={targetDeeplink(tool.slug)}
                shortcut={COPY_DEEPLINK}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={loadingInput}
      searchBarPlaceholder="Search 900+ text tools…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Category"
          value={category}
          onChange={setCategory}
        >
          <List.Dropdown.Item title="All categories" value={ALL} />
          {categories.map(([name]) => (
            <List.Dropdown.Item key={name} title={name} value={name} />
          ))}
        </List.Dropdown>
      }
      navigationTitle={
        input ? `TextArray · ${input.length} chars in` : "TextArray"
      }
    >
      {pinnedTools.length > 0 ? (
        <List.Section title="Pinned" subtitle={`${pinnedTools.length}`}>
          {pinnedTools.map((tool) => item(tool, "pinned"))}
        </List.Section>
      ) : null}
      {recentTools.length > 0 && category === ALL ? (
        <List.Section title="Recent" subtitle={`${recentTools.length}`}>
          {recentTools.map((tool) => item(tool, "recent"))}
        </List.Section>
      ) : null}
      {sections.map(([name, tools]) => (
        <List.Section key={name} title={name} subtitle={`${tools.length}`}>
          {tools.map((tool) => item(tool, name))}
        </List.Section>
      ))}
    </List>
  );
}
