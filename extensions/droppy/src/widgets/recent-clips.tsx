import { Action, ActionPanel, Clipboard, Icon, launchCommand, LaunchType, showHUD, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ClipSummary, clipIcon, clipTitle, filePath, searchClips } from "../lib/clipboard";
import { tool, widgetDeadline } from "../lib/droppy";
import { parseDate, relativeTime } from "../lib/format";
import { useLiveRefresh } from "../lib/hooks";
import { runWidgetAction, widgetProblem } from "../lib/widgets";

const REFRESH_MS = 4000;

async function loadRecentClips(): Promise<ClipSummary[]> {
  const page = await searchClips("", "all", 12, widgetDeadline());
  return page.items.filter((item) => !item.hidden);
}

export default function RecentClips() {
  const { data, error, isLoading, revalidate } = useCachedPromise(loadRecentClips, [], {
    keepPreviousData: true,
    // The empty state shows the failure; a widget never toasts on its own.
    onError: () => undefined,
  });
  useLiveRefresh(revalidate, REFRESH_MS, true, isLoading);
  // The clips last read stay up when a refresh fails; the failure shows only with nothing to show.
  const items = data ?? [];

  const openSearch = (
    <Action
      title="Search Clipboard"
      icon={Icon.MagnifyingGlass}
      onAction={() => launchCommand({ name: "search-clipboard", type: LaunchType.UserInitiated })}
    />
  );
  const empty = error && items.length === 0 ? widgetProblem(error) : undefined;

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={<ActionPanel>{openSearch}</ActionPanel>}
    >
      {items.map((clip) => (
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
        subtitle={empty ? empty.subtitle : "Copy something and it shows up here."}
      />
    </Widget.List>
  );
}

/** Text, links and colors come back as typed; images, files and app clips through Droppy, as they were copied. */
async function copy(clip: ClipSummary) {
  const file = filePath(clip);
  if (clip.type === "file" && file) {
    await Clipboard.copy({ file });
    await showHUD("Copied to clipboard");
    return;
  }
  if ((clip.type === "url" || clip.type === "color") && clip.preview) {
    await Clipboard.copy(clip.preview);
    await showHUD("Copied to clipboard");
    return;
  }
  // Text previews stop at 300 characters: Droppy copies the whole item.
  let copied = false;
  await runWidgetAction("search-clipboard", async (options) => {
    await tool("clipboard_copy_item", { id: clip.id }, options);
    copied = true;
  });
  if (copied) await showHUD("Copied to clipboard");
}
