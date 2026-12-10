import { Action, ActionPanel, Clipboard, Icon, launchCommand, LaunchType, showHUD, Widget } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { ClipSummary, clipIcon, clipTitle, filePath, searchClips } from "../lib/clipboard";
import { asDroppyError, DroppyError, tool } from "../lib/droppy";
import { describeError, showDroppyFailure } from "../lib/feedback";
import { parseDate, relativeTime } from "../lib/format";

const REFRESH_MS = 4000;

export default function RecentClips() {
  const [items, setItems] = useState<ClipSummary[]>();
  const [problem, setProblem] = useState<DroppyError>();

  const load = useCallback(async () => {
    try {
      const page = await searchClips("", "all", 12);
      setItems(page.items.filter((item) => !item.hidden));
      setProblem(undefined);
    } catch (error) {
      setProblem(asDroppyError(error));
      setItems([]);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const openSearch = (
    <Action
      title="Search Clipboard"
      icon={Icon.MagnifyingGlass}
      onAction={() => launchCommand({ name: "search-clipboard", type: LaunchType.UserInitiated })}
    />
  );
  const empty = problem ? describeError(problem) : undefined;

  return (
    <Widget.List
      isLoading={items === undefined}
      layout={Widget.List.Layout.Rows}
      actions={<ActionPanel>{openSearch}</ActionPanel>}
    >
      {(items ?? []).map((clip) => (
        <Widget.List.Item
          key={clip.id}
          id={clip.id}
          title={clipTitle(clip)}
          icon={clipIcon(clip)}
          accessories={[{ text: relativeTime(parseDate(clip.date)) }]}
          actions={
            <ActionPanel>
              <Action title="Copy to Clipboard" icon={Icon.CopyClipboard} onAction={() => copy(clip)} />
              {openSearch}
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState
        title={empty ? empty.title : "Nothing copied yet"}
        subtitle={empty ? "Open Search Clipboard to finish setup." : "Copy something and it shows up here."}
      />
    </Widget.List>
  );
}

/** Text, links and colors come back as typed; images, files and app clips through Droppy, as they were copied. */
async function copy(clip: ClipSummary) {
  try {
    const file = filePath(clip);
    if (clip.type === "file" && file) {
      await Clipboard.copy({ file });
    } else if ((clip.type === "url" || clip.type === "color") && clip.preview) {
      await Clipboard.copy(clip.preview);
    } else {
      // Text previews stop at 300 characters: Droppy copies the whole item.
      await tool("clipboard_copy_item", { id: clip.id });
    }
    await showHUD("Copied to clipboard");
  } catch (error) {
    await showDroppyFailure(error);
  }
}
