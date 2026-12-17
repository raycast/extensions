import { Action, ActionPanel, Icon, launchCommand, LaunchType, open, Widget } from "@raycast/api";
import { getFavicon, usePromise } from "@raycast/utils";
import {
  displayTitle,
  HyperduckError,
  HyperduckErrorKind,
  HyperduckLink,
  readHyperduckHistory,
  recentLinks,
  relativeAge,
} from "../hyperduck";
import { loadArchive, loadHidden } from "../storage";

/** A widget list shows up to twelve items. */
const MAX_LINKS = 12;

type LoadResult =
  { ok: true; enabled: boolean; links: HyperduckLink[] } | { ok: false; kind: HyperduckErrorKind; message: string };

/**
 * Reads the same list as the command, without writing it back: the command owns the saved list,
 * and a widget run can overlap with a change the person makes there.
 * Failures are returned, not thrown, because a widget cannot show a toast on its own.
 */
async function load(): Promise<LoadResult> {
  try {
    const history = await readHyperduckHistory();
    const [archive, hidden] = await Promise.all([loadArchive(), loadHidden()]);
    return { ok: true, enabled: history.enabled, links: recentLinks(archive, history.links, hidden, MAX_LINKS) };
  } catch (error) {
    return {
      ok: false,
      kind: error instanceof HyperduckError ? error.kind : "unreadable",
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

function emptyState(result: LoadResult | undefined): { title: string; subtitle?: string } {
  if (result === undefined) return { title: "No links yet" };
  if (!result.ok) {
    if (result.kind === "missing") {
      return { title: "No Hyperduck history found", subtitle: "Is Hyperduck installed on this Mac?" };
    }
    if (result.kind === "denied") {
      return {
        title: "Could not read Hyperduck history",
        subtitle: "Allow Raycast to access data from other apps",
      };
    }
    return { title: "Could not read Hyperduck history", subtitle: result.message };
  }
  if (!result.enabled) {
    return { title: "Hyperduck history is off", subtitle: "Turn on history in Hyperduck settings" };
  }
  return { title: "No links yet", subtitle: "Links you send to this Mac appear here" };
}

export default function RecentLinks() {
  const { data, isLoading, revalidate } = usePromise(load);
  const links = data?.ok ? data.links : [];
  const historyOff = data?.ok === true && !data.enabled;
  const now = Date.now();

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <Action
            title="Open Hyperduck History"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "hyperduck-history", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
          {historyOff ? (
            <Action title="Open Hyperduck" icon={Icon.AppWindow} onAction={() => open("/Applications/Hyperduck.app")} />
          ) : null}
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...emptyState(data)} />
      {links.map((link) => (
        <Widget.List.Item
          key={link.id}
          id={link.id}
          icon={/^https?:\/\//i.test(link.url) ? getFavicon(link.url, { fallback: Icon.Globe }) : Icon.Link}
          title={displayTitle(link.url, 60)}
          accessories={[{ text: relativeAge(link.date, now), tooltip: new Date(link.date).toLocaleString() }]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={link.url} />
              <Action.CopyToClipboard title="Copy URL" content={link.url} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
