import { Action, ActionPanel, Icon, LaunchType, launchCommand, open, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { pond } from "../api/client";
import { problemCopy, problemOf, toError } from "../api/problems";
import { ProblemActions } from "../components/problem";
import { saveIcon } from "../components/save-item";
import { saveTitle, sourceName } from "../lib/display";
import { isWebUrl, saveLink } from "../lib/links";
import { recordOpened } from "../lib/recent";
import { downloadThumbnail, thumbnailKey } from "../lib/thumbnails";

const RECENT = 12;

async function loadRecent() {
  const page = await pond().query({ sortKey: "savedAt", sortDir: "desc", limit: RECENT, include: ["saves"] });
  const saves = page.saves ?? [];
  const thumbnails = await Promise.all(
    saves.map(async (save) => {
      const path = await downloadThumbnail(save, "small").catch(() => null);
      return [thumbnailKey(save), path] as const;
    }),
  );
  return { saves, thumbnails };
}

export default function RecentSaves() {
  const recent = useCachedPromise(loadRecent, [], { keepPreviousData: true });
  const problem = recent.error ? problemOf(toError(recent.error)) : null;
  const copy = problem ? problemCopy(problem) : null;
  const saves = recent.data?.saves ?? [];
  const icons = new Map(recent.data?.thumbnails);

  return (
    <Widget.List
      layout="rows"
      isLoading={recent.isLoading}
      actions={
        <ActionPanel>
          {problem ? (
            <ProblemActions problem={problem} onRetry={recent.revalidate} />
          ) : (
            <>
              <Action
                title="Search Saves"
                icon={Icon.MagnifyingGlass}
                onAction={() => launchCommand({ name: "search-saves", type: LaunchType.UserInitiated })}
              />
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={recent.revalidate} />
            </>
          )}
        </ActionPanel>
      }
    >
      {saves.map((save) => (
        <Widget.List.Item
          key={save.id}
          id={save.id}
          title={saveTitle(save)}
          icon={saveIcon(save, icons)}
          accessories={[{ text: sourceName(save.source), tooltip: `Saved ${new Date(save.savedAt).toLocaleString()}` }]}
          actions={
            <ActionPanel>
              <Action
                title="Open in Pond"
                icon={Icon.AppWindow}
                onAction={async () => {
                  await recordOpened(save);
                  await open(saveLink(save));
                }}
              />
              {isWebUrl(save.url) && (
                <Action.OpenInBrowser title="Open Original" url={save.url} onOpen={() => void recordOpened(save)} />
              )}
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState title={copy?.title ?? "No saves yet"} subtitle={copy?.description} />
    </Widget.List>
  );
}
