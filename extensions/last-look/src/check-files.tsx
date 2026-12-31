import { Action, ActionPanel, Color, Icon, Image, List, getSelectedFinderItems, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { extname } from "path";
import { useState } from "react";
import { checkFiles } from "swift:../swift";

type Level = "stop" | "look" | "ok";
type Report = {
  findings: { level: Level; title: string; detail: string }[];
  confirm: { kind: string; value: string }[];
};

const SUPPORTED = [".png", ".jpg", ".jpeg", ".heic", ".tif", ".tiff", ".pdf"];

const LEVELS: { level: Level; title: string; icon: Image.ImageLike }[] = [
  { level: "stop", title: "Stop", icon: { source: Icon.XMarkCircleFilled, tintColor: Color.Red } },
  { level: "look", title: "Look", icon: { source: Icon.Warning, tintColor: Color.Orange } },
  { level: "ok", title: "OK", icon: { source: Icon.CheckCircle, tintColor: Color.Green } },
];

async function check(mode: string): Promise<Report | null> {
  let paths: string[];
  try {
    paths = (await getSelectedFinderItems()).map((item) => item.path);
  } catch (error) {
    // Raycast also throws when Finder isn't in front, which only means nothing is selected.
    if (!/frontmost/i.test(String(error))) {
      throw new Error(
        "Select your file in a Finder window. If you already have, allow Raycast to control Finder in System Settings › Privacy & Security › Automation, then check again.",
      );
    }
    paths = [];
  }
  paths = paths.filter((path) => SUPPORTED.includes(extname(path).toLowerCase())).sort();
  return paths.length > 0 ? checkFiles(paths, mode) : null;
}

/** Text from a file is shown as it is, never read as Markdown. */
function plain(text: string) {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&");
}

export default function Command() {
  const [mode, setMode] = useState<string>();
  // Kept in memory only, so phone numbers are gone once the window closes.
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const { data, isLoading, error, revalidate } = usePromise(check, [mode ?? "print"], { execute: mode !== undefined });

  function toggle(key: string) {
    setTicked((old) => {
      const next = new Set(old);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  const recheck = (
    <Action
      title="Check Again"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );
  const loading = isLoading || mode === undefined;

  return (
    <List
      isLoading={loading}
      isShowingDetail={!!data && !error}
      searchBarPlaceholder="Filter results"
      searchBarAccessory={
        <List.Dropdown tooltip="Where It's Going" storeValue onChange={setMode}>
          <List.Dropdown.Item title="Print" value="print" icon={Icon.Print} />
          <List.Dropdown.Item title="Screen" value="screen" icon={Icon.Monitor} />
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.XMarkCircle}
          title="Couldn't Check Your Files"
          description={error.message}
          actions={<ActionPanel>{recheck}</ActionPanel>}
        />
      ) : data ? (
        <>
          {LEVELS.slice(0, 2).map(findings)}
          <List.Section title="Confirm Each One Yourself" subtitle={`${ticked.size} of ${data.confirm.length}`}>
            {data.confirm.map(({ kind, value }) => {
              const key = `${kind}:${value}`;
              const done = ticked.has(key);
              return (
                <List.Item
                  key={key}
                  title={value}
                  icon={done ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
                  accessories={[{ tag: kind }]}
                  detail={<List.Item.Detail markdown={`${kind}\n\n# ${plain(value)}\n\nIs this right?`} />}
                  actions={
                    <ActionPanel>
                      <Action
                        title={done ? "Untick" : "Tick as Right"}
                        icon={done ? Icon.Circle : Icon.CheckCircle}
                        onAction={() => toggle(key)}
                      />
                      {recheck}
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
          {LEVELS.slice(2).map(findings)}
        </>
      ) : (
        <List.EmptyView
          icon={Icon.Finder}
          title={loading ? "Checking…" : "Select a Poster, PDF or Carousel in Finder"}
          description={
            loading
              ? "The first check after installing can take a minute while macOS prepares its text reader."
              : "Then run this command again. PNG, JPG, HEIC, TIFF and PDF files work."
          }
          actions={<ActionPanel>{recheck}</ActionPanel>}
        />
      )}
    </List>
  );

  function findings({ level, title, icon }: (typeof LEVELS)[number]) {
    return (
      <List.Section key={level} title={title}>
        {data?.findings
          .filter((finding) => finding.level === level)
          .map((finding) => (
            <List.Item
              key={finding.title + finding.detail}
              title={finding.title}
              icon={icon}
              detail={<List.Item.Detail markdown={`## ${plain(finding.title)}\n\n${plain(finding.detail)}`} />}
              actions={<ActionPanel>{recheck}</ActionPanel>}
            />
          ))}
      </List.Section>
    );
  }
}
