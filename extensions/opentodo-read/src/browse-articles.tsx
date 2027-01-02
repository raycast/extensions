import { Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { ArticleItem } from "./components/article";
import { Empty } from "./components/common";
import { readApi } from "./connections";
import type { Article, Shelf } from "./lib/read";

const SHELVES: { value: Shelf; title: string; icon: Icon }[] = [
  { value: "unread", title: "Unread", icon: Icon.CircleFilled },
  { value: "edition", title: "Today's Edition", icon: Icon.Document },
  { value: "explore", title: "Explore", icon: Icon.Compass },
  { value: "later", title: "Later", icon: Icon.Clock },
  { value: "toread", title: "To Read", icon: Icon.Book },
  { value: "halfway", title: "Left Halfway", icon: Icon.CircleProgress50 },
  { value: "recent", title: "Recent", icon: Icon.RotateAntiClockwise },
  { value: "episodes", title: "Podcast Episodes", icon: Icon.Microphone },
  { value: "listening", title: "Half Heard", icon: Icon.Headphones },
  { value: "read", title: "Read", icon: Icon.CheckCircle },
  { value: "new", title: "Never Opened", icon: Icon.Circle },
  { value: "all", title: "All Articles", icon: Icon.List },
];

export default function BrowseArticles(props: { place?: string; title?: string }) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState("show:unread");
  const place = props.place ?? chosen;
  const { data, isLoading, error, revalidate, pagination } = usePromise(
    (where: string, words: string) =>
      async ({ cursor }: { cursor?: string }) => {
        const page = await readApi().articles(where, words, cursor);
        return { data: page.items as Article[], hasMore: Boolean(page.next), cursor: page.next };
      },
    [place, query.trim()],
  );
  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      throttle
      onSearchTextChange={setQuery}
      navigationTitle={props.title}
      searchBarPlaceholder='Search: words, "exact words", -without, title:word'
      searchBarAccessory={props.place ? undefined : <PlaceDropdown onChange={setChosen} />}
    >
      <Empty error={error} title="No Articles" />
      {data?.map((article) => (
        <ArticleItem key={article.id} article={article} reload={revalidate} />
      ))}
    </List>
  );
}

function PlaceDropdown({ onChange }: { onChange: (place: string) => void }) {
  const { data } = usePromise(async () => {
    const [sources, labels, watchers] = await Promise.all([
      readApi().sources(),
      readApi().labels(),
      readApi().watchers(),
    ]);
    const folders = [...new Set(sources.map((source) => source.folder).filter(Boolean))].sort();
    return { sources, labels, watchers, folders };
  });
  return (
    <List.Dropdown tooltip="Choose a list" onChange={onChange} defaultValue="show:unread">
      <List.Dropdown.Section title="Lists">
        {SHELVES.map(({ value, title, icon }) => (
          <List.Dropdown.Item key={value} value={`show:${value}`} title={title} icon={icon} />
        ))}
      </List.Dropdown.Section>
      <List.Dropdown.Section title="Folders">
        {data?.folders.map((name) => (
          <List.Dropdown.Item key={name} value={`folder:${name}`} title={name} icon={Icon.Folder} />
        ))}
      </List.Dropdown.Section>
      <List.Dropdown.Section title="Labels">
        {data?.labels.map(({ label }) => (
          <List.Dropdown.Item key={label} value={`label:${label}`} title={label} icon={Icon.Tag} />
        ))}
      </List.Dropdown.Section>
      <List.Dropdown.Section title="Watchers">
        {data?.watchers.map(({ id, name, words }) => (
          <List.Dropdown.Item key={id} value={`watcher:${id}`} title={name || words} icon={Icon.Binoculars} />
        ))}
      </List.Dropdown.Section>
      <List.Dropdown.Section title="Sources">
        {data?.sources.map(({ id, name }) => (
          <List.Dropdown.Item key={id} value={`source:${id}`} title={name} icon={Icon.Rss} />
        ))}
      </List.Dropdown.Section>
    </List.Dropdown>
  );
}
