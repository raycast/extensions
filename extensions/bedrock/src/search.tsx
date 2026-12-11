import { Action, ActionPanel, Color, Icon, Image, List, getPreferenceValues, open, Keyboard } from "@raycast/api";
import { ChildProcess, execFile } from "child_process";
import { existsSync } from "fs";
import { homedir } from "os";
import { useEffect, useRef, useState } from "react";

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
  const { bedrockPath } = getPreferenceValues<{ bedrockPath?: string }>();
  const candidates = [
    bedrockPath?.trim().replace(/^~/, homedir()),
    "/Applications/Bedrock.app/Contents/Helpers/bedrock",
    `${homedir()}/Applications/Bedrock.app/Contents/Helpers/bedrock`,
    `${homedir()}/.local/bin/bedrock`,
  ];
  return candidates.find((p) => p && existsSync(p));
}

export default function Command() {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const running = useRef<ChildProcess>(undefined);

  useEffect(() => {
    const bin = cli();
    if (!bin) {
      setError("Bedrock isn't installed in /Applications. Set the CLI path in the extension's preferences.");
      setLoading(false);
      return;
    }
    running.current?.kill();
    setLoading(true);
    const args = ["find", "--json", "--non-interactive", "--limit", "50"];
    if (type) args.push("--type", type);
    // A color word or #hex filters pictures and videos by color, as in the app; the other words are searched.
    const words = query.trim().split(/\s+/).filter(Boolean);
    const isColor = (w: string) => COLORS.includes(w.toLowerCase()) || /^#[0-9a-f]{6}$/i.test(w);
    for (const c of words.filter(isColor)) args.push("--color", c);
    // `--` so a query starting with "-" is read as words, not a flag.
    args.push("--", ...words.filter((w) => !isColor(w)));
    let stale = false;
    running.current = execFile(bin, args, { maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => {
      if (stale) return;
      setLoading(false);
      try {
        // Failures also print a JSON envelope: {ok: false, error: {message}}.
        const r = JSON.parse(stdout);
        if (!r.ok) throw new Error(r.error?.message ?? "Search failed");
        setItems(r.data);
        setTotal(r.page?.total ?? r.data.length);
        setError(undefined);
      } catch (e) {
        setItems([]);
        setError(err && !stdout ? err.message : (e as Error).message);
      }
    });
    return () => {
      stale = true;
    };
  }, [query, type]);

  return (
    <List
      isLoading={loading}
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
      {error ? (
        <List.EmptyView icon={Icon.Warning} title="Can't search Bedrock" description={error} />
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
                  onAction={() => execFile("/usr/bin/qlmanage", ["-p", target], () => {})}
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

function icon(item: Item): Image.ImageLike {
  if (item.type === "link") return Icon.Link;
  if (item.type === "image" || item.type === "screenshot") return { source: item.path, fallback: Icon.Image };
  return { fileIcon: item.path };
}
