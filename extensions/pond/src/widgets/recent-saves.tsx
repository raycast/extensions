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
// Raycast stops a widget refresh after 30 seconds, well before Pond's own request timeout.
const QUERY_DEADLINE_MS = 15_000;
const THUMBNAIL_DEADLINE_MS = 8_000;

function within<T>(promise: Promise<T>, ms: number, onTimeout: () => T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      try {
        resolve(onTimeout());
      } catch (error) {
        reject(error);
      }
    }, ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

async function loadRecent() {
  const page = await within(
    pond().query({ sortKey: "savedAt", sortDir: "desc", limit: RECENT, include: ["saves"] }),
    QUERY_DEADLINE_MS,
    () => {
      throw new Error("Pond took too long to respond");
    },
  );
  const saves = page.saves ?? [];
  const thumbnails = await within(
    Promise.all(
      saves.map(async (save) => {
        const path = await downloadThumbnail(save, "small").catch(() => null);
        return [thumbnailKey(save), path] as const;
      }),
    ),
    THUMBNAIL_DEADLINE_MS,
    () => [],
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
