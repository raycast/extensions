import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Image,
  List,
  getPreferenceValues,
  open,
  openExtensionPreferences,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, useExec } from "@raycast/utils";
import { execFile } from "child_process";
import { existsSync } from "fs";
import { homedir } from "os";
import { useState } from "react";

/** One item as `bedrock find --json` prints it (Agent.ItemView in Core). */
interface Item {
  id: string;
  title: string;
  type: string;
  path: string;
  url?: string;
  modified?: string;
  tags: string[];
  spaces: string[];
  pinned: boolean;
  link: string;
  snippet?: string;
}

const TYPES: { value: string; title: string; icon: Image.ImageLike }[] = [
  // Same list as Library.types in Core.
  { value: "note", title: "Notes", icon: Icon.Text },
  { value: "pdf", title: "PDFs", icon: Icon.BlankDocument },
  { value: "book", title: "Books", icon: Icon.Book },
  { value: "doc", title: "Documents", icon: Icon.Document },
  { value: "image", title: "Images", icon: Icon.Image },
  { value: "screenshot", title: "Screenshots", icon: Icon.Desktop },
  { value: "video", title: "Videos", icon: Icon.FilmStrip },
  { value: "audio", title: "Audio", icon: Icon.Music },
  { value: "link", title: "Links", icon: Icon.Link },
  { value: "email", title: "Emails", icon: Icon.Envelope },
  { value: "file", title: "Files", icon: Icon.Paperclip },
];

// Same list as Media.colorWords in Core.
const COLORS = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "pink",
  "brown",
  "black",
  "white",
  "gray",
];

function cli(): string | undefined {
  const { bedrockPath } = getPreferenceValues<Preferences>();
  const candidates = [
    bedrockPath?.trim().replace(/^~/, homedir()),
    "/Applications/Bedrock.app/Contents/Helpers/bedrock",
    `${homedir()}/Applications/Bedrock.app/Contents/Helpers/bedrock`,
    `${homedir()}/.local/bin/bedrock`,
  ];
  return candidates.find((p) => p && existsSync(p));
}

/** `bedrock find` arguments for the search text and type. */
function findArgs(query: string, type: string): string[] {
  const args = ["find", "--json", "--non-interactive", "--limit", "50"];
  if (type) args.push("--type", type);
  // A color word or #hex filters pictures and videos by color, as in the app; the other words are searched.
  const words = query.trim().split(/\s+/).filter(Boolean);
  const isColor = (w: string) => COLORS.includes(w.toLowerCase()) || /^#[0-9a-f]{6}$/i.test(w);
  for (const c of words.filter(isColor)) args.push("--color", c);
  // `--` so a query starting with "-" is read as words, not a flag.
  args.push("--", ...words.filter((w) => !isColor(w)));
  return args;
}

export default function Command() {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  // Raycast relaunches the command when preferences change, so one lookup per launch is enough.
  const [bin] = useState(cli);
  const { data, error, isLoading, revalidate } = useExec(bin ?? "", findArgs(query, type), {
    execute: !!bin,
    keepPreviousData: true,
    timeout: 30_000,
    parseOutput: ({ stdout, error }) => {
      // Failures also print a JSON envelope: {ok: false, error: {message}}.
      let r: { ok: boolean; data: Item[]; page?: { total: number }; error?: { message: string } };
      try {
        r = JSON.parse(stdout);
      } catch {
        throw error ?? new Error("Bedrock's reply couldn't be read");
      }
      if (!r.ok) throw new Error(r.error?.message ?? "Search failed");
      return { items: r.data, total: r.page?.total ?? r.data.length };
    },
    // The view shows the error with Retry and preferences actions, so no toast as well.
    onError: () => {},
  });
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const problem = bin
    ? error?.message
    : "Bedrock isn't installed in /Applications. Set the CLI path in the extension's preferences.";

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      throttle
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search Bedrock by words or meaning"
      searchBarAccessory={
        <List.Dropdown tooltip="Type" onChange={setType} storeValue>
          <List.Dropdown.Item title="All Types" value="" icon={Icon.AppWindowGrid3x3} />
          {TYPES.map((t) => (
            <List.Dropdown.Item key={t.value} title={t.title} value={t.value} icon={t.icon} />
          ))}
        </List.Dropdown>
      }
    >
      {problem ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Can't search Bedrock"
          description={problem}
          actions={
            <ActionPanel>
              {bin && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />}
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={query.trim() ? "Results" : "Newest"}
          subtitle={total > items.length ? `${items.length} of ${total}` : `${items.length}`}
        >
          {items.map((item) => (
            <Row key={item.id} item={item} />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function Row({ item }: { item: Item }) {
  const isLink = item.type === "link";
  const target = isLink ? (item.url ?? item.path) : item.path;
  // Snippets mark matches with **bold** and keep newlines; a subtitle is one plain line.
  const subtitle = (item.snippet ?? (isLink ? target : item.path)).replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const accessories: List.Item.Accessory[] = [
    ...(item.pinned ? [{ icon: { source: Icon.Pin, tintColor: Color.Orange }, tooltip: "Pinned" }] : []),
    ...item.tags.slice(0, 3).map((t) => ({ tag: `#${t}` })),
    ...(item.modified ? [{ date: new Date(item.modified), tooltip: "Modified" }] : []),
    { text: item.type },
  ];
  return (
    <List.Item
      title={item.title || target}
      subtitle={subtitle}
      icon={icon(item)}
      keywords={item.tags}
      accessories={accessories}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action title="Open in Bedrock" icon={Icon.AppWindow} onAction={() => open(item.link)} />
            {isLink ? (
              <Action.OpenInBrowser url={target} />
            ) : (
              <>
                <Action.Open title="Open File" target={target} shortcut={Keyboard.Shortcut.Common.Open} />
                <Action.ShowInFinder path={target} shortcut={{ modifiers: ["cmd"], key: "f" }} />
                {/* macOS's own Quick Look panel: Tinycast has no Action.ToggleQuickLook. */}
                <Action
                  title="Quick Look"
                  icon={Icon.Eye}
                  shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
                  onAction={() => quickLook(target)}
                />
              </>
            )}
          </ActionPanel.Section>
          <ActionPanel.Section>
            {/* The file itself, so an image or PDF pastes into Messages, Slack or Finder. */}
            {!isLink && (
              <Action.CopyToClipboard
                title="Copy to Clipboard"
                content={{ file: target }}
                shortcut={{ modifiers: ["cmd"], key: "c" }}
              />
            )}
            <Action.CopyToClipboard
              title={isLink ? "Copy URL" : "Copy Path"}
              content={target}
              shortcut={{ modifiers: isLink ? ["cmd"] : ["cmd", "opt"], key: "c" }}
            />
            <Action.CopyToClipboard
              title="Copy Bedrock Link"
              content={item.link}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function quickLook(path: string) {
  // qlmanage waits silently on a missing file, so check first.
  if (!existsSync(path)) {
    showFailureToast(new Error(`${path} was moved or deleted`), { title: "Can't preview" });
    return;
  }
  execFile("/usr/bin/qlmanage", ["-p", path], (err) => {
    if (err) showFailureToast(err, { title: "Can't preview" });
  });
}

function icon(item: Item): Image.ImageLike {
  if (item.type === "link") return Icon.Link;
  if (item.type === "image" || item.type === "screenshot") return { source: item.path, fallback: Icon.Image };
  return { fileIcon: item.path };
}
