import { Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { BrelloActions } from "./components/BrelloActions";
import { FileItem } from "./components/FileItem";
import { ProblemView } from "./components/ProblemView";
import { Folder, ShutFoldersActions, ShutFoldersSection, shutSentence, useShutFolders } from "./components/ShutFolders";
import { helper } from "./lib/brello";
import { FileRow, problemOf, readers } from "./lib/helper";

/** Where a download came from: the site's address, without the path. */
function source(file: FileRow): string | undefined {
  const first = file.from?.find((address) => /^https?:\/\//i.test(address)) ?? file.from?.[0];
  if (!first) return undefined;
  try {
    return new URL(first).hostname.replace(/^www\./, "");
  } catch {
    return first;
  }
}

const FOLDERS: Folder[] = ["Downloads"];

export default function LatestDownloads() {
  const { shut, recheck: recheckFolders } = useShutFolders(FOLDERS);
  const { data, error, isLoading, revalidate } = useCachedPromise(() => readers.downloads(helper()), [], {
    keepPreviousData: true,
  });

  const recheck = () => {
    recheckFolders();
    revalidate();
  };

  if (error && !data) return <ProblemView problem={problemOf(error)} onRetry={revalidate} />;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter your latest downloads">
      {!isLoading && (
        <List.EmptyView
          icon={shut.length ? Icon.Lock : Icon.Download}
          title={shut.length ? "Raycast Can't Open Your Downloads" : "Downloads Is Empty"}
          description={shutSentence(shut)}
          actions={shut.length > 0 ? <ShutFoldersActions recheck={recheck} /> : undefined}
        />
      )}
      <ShutFoldersSection shut={shut} recheck={recheck} />
      <List.Section title="Newest First">
        {(data ?? []).map((file) => (
          <FileItem
            key={file.path}
            file={file}
            subtitle={source(file)}
            extraActions={<BrelloActions openTitle="Open Brello" onReload={revalidate} />}
          />
        ))}
      </List.Section>
    </List>
  );
}
