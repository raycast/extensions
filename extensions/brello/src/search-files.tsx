import { Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { FileItem } from "./components/FileItem";
import { ProblemView } from "./components/ProblemView";
import { helper } from "./lib/brello";
import { problemOf, readers } from "./lib/helper";

export default function SearchFiles() {
  const [query, setQuery] = useState("");
  const words = query.trim();
  const { data, error, isLoading, revalidate } = useCachedPromise(
    (text: string) => readers.search(helper(), text),
    [words],
    { execute: words.length > 0, keepPreviousData: true },
  );

  if (error && !data) return <ProblemView problem={problemOf(error)} onRetry={revalidate} />;

  const files = words ? (data?.files ?? []) : [];
  const shown = files.length;
  const total = data?.total ?? shown;

  return (
    <List
      isLoading={isLoading && words.length > 0}
      filtering={false}
      throttle
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search your files, like pdfs from last week or large videos"
    >
      {words.length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Find Your Files in Your Own Words"
          description={'Try "invoices", "pdfs from last week", "large videos" or "screenshots from yesterday".'}
        />
      ) : shown === 0 && !isLoading ? (
        <List.EmptyView icon={Icon.MagnifyingGlass} title={`No Files Match "${words}"`} description={data?.note} />
      ) : (
        <List.Section
          title={total > shown ? `The First ${shown} of ${total}` : `${total} ${total === 1 ? "File" : "Files"}`}
          subtitle={data?.note}
        >
          {files.map((file) => (
            <FileItem key={file.path} file={file} />
          ))}
        </List.Section>
      )}
    </List>
  );
}
