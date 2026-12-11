import {
  Action,
  ActionPanel,
  Clipboard,
  getSelectedFinderItems,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import {
  describeFiles,
  listTools,
  MBTool,
  NotInstalledError,
  openInMightyBench,
  textTools,
  toolsForFiles,
  WEBSITE,
} from "./mightybench";
import { runAndReport } from "./report";

interface Context {
  tools: MBTool[];
  files: string[];
  clipboard?: string;
}

type Input = { files?: string[]; text?: string };

async function load(): Promise<Context> {
  const [tools, files, clipboard] = await Promise.all([
    listTools(),
    getSelectedFinderItems()
      .then((items) => items.map((i) => i.path))
      .catch(() => [] as string[]),
    Clipboard.readText(),
  ]);
  return { tools, files, clipboard: clipboard?.trim() ? clipboard : undefined };
}

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(load);

  if (error) {
    const missing = error instanceof NotInstalledError;
    return (
      <List>
        <List.EmptyView
          icon={missing ? Icon.Download : Icon.Warning}
          title={missing ? "MightyBench isn't installed" : "Couldn't reach MightyBench"}
          description={missing ? "Get MightyBench for your Mac, then try again." : error.message}
          actions={
            <ActionPanel>
              {!missing && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />}
              <Action.OpenInBrowser title="Get MightyBench" url={WEBSITE} />
              {!missing && (
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              )}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const files = data?.files ?? [];
  const clipboard = data?.clipboard;
  const forFiles = data ? toolsForFiles(data.tools, files) : [];
  const forText = data && files.length === 0 && clipboard ? textTools(data.tools) : [];

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={files.length ? `Tools for ${describeFiles(files)}…` : "Search tools for the copied text…"}
    >
      {!isLoading && (
        <List.EmptyView
          icon={Icon.Finder}
          title={files.length ? `No tools for ${describeFiles(files)}` : "Select files in Finder first"}
          description={
            files.length
              ? "Try fewer kinds of file at once, or open them in MightyBench."
              : "Then open this command to pick a MightyBench tool for them. Text tools work on what you've copied."
          }
        />
      )}
      {forFiles.length > 0 && (
        <List.Section title={`For ${describeFiles(files)} from Finder`} subtitle={summarizeNames(files)}>
          {forFiles.map((tool) => (
            <ToolItem key={tool.name} tool={tool} input={{ files }} />
          ))}
        </List.Section>
      )}
      {forText.length > 0 && clipboard && (
        <List.Section title="For the copied text" subtitle={`${clipboard.length} characters`}>
          {forText.map((tool) => (
            <ToolItem key={tool.name} tool={tool} input={{ text: clipboard }} />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function summarizeNames(files: string[]): string {
  const names = files.slice(0, 2).map((f) => basename(f));
  return files.length > 2 ? `${names.join(", ")} and ${files.length - 2} more` : names.join(", ");
}

function ToolItem({ tool, input }: { tool: MBTool; input: Input }) {
  return (
    <List.Item
      title={tool.title}
      subtitle={tool.description}
      icon={iconFor(tool.category)}
      keywords={[tool.name, tool.category ?? ""]}
      actions={
        <ActionPanel>
          <Action title={`Run ${tool.title}`} icon={Icon.Play} onAction={() => runAndReport(tool, input)} />
          {input.files && (
            <Action
              title="Open in MightyBench"
              icon={Icon.AppWindow}
              shortcut={Keyboard.Shortcut.Common.Open}
              onAction={() => openInMightyBench(input.files!)}
            />
          )}
          <Action.CopyToClipboard
            title="Copy Terminal Command"
            content={terminalCommand(tool, input)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel>
      }
    />
  );
}

/** The same run as a Terminal command, for scripts. Uses the `mightybench` command MightyBench can install. */
function terminalCommand(tool: MBTool, input: Input): string {
  if (input.files) return `mightybench ${tool.name} ${input.files.map(shellQuote).join(" ")}`;
  return `printf '%s' ${shellQuote(input.text ?? "")} | mightybench ${tool.name} -`;
}

function shellQuote(s: string): string {
  return `'${s.replace(/'/g, "'\\''")}'`;
}

function iconFor(category?: string) {
  switch (category) {
    case "video":
      return Icon.Video;
    case "audio":
      return Icon.Music;
    case "images":
      return Icon.Image;
    case "pdf":
      return Icon.Document;
    case "ai":
      return Icon.Stars;
    case "files":
      return Icon.Folder;
    case "developer":
      return Icon.Code;
    case "mac":
      return Icon.Monitor;
    default:
      return Icon.Hammer;
  }
}
