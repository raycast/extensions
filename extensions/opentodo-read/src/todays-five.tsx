import { Action, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ArticleItem } from "./components/article";
import { Empty, run } from "./components/common";
import { readApi } from "./connections";

export default function TodaysFive() {
  const { data, isLoading, error, revalidate } = usePromise(() => readApi().today());
  const again = (
    <Action
      title="Choose the Five Again"
      icon={Icon.Shuffle}
      onAction={async () => {
        if ((await run("Choosing again", () => readApi().chooseAgain(), "Chosen again")).ok) revalidate();
      }}
    />
  );
  const left = data?.picks.filter((article) => !article.read).length ?? 0;
  const sections = [
    { title: "Today's Five", subtitle: `${left} left`, items: data?.picks },
    { title: "To Read", items: data?.waiting },
    { title: "Next Best", items: data?.upcoming },
  ];
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter today's articles">
      <Empty
        error={error}
        title="Nothing for Today"
        description="New articles appear here when your sources have some."
      />
      {sections.map(({ title, subtitle, items }) => (
        <List.Section key={title} title={title} subtitle={subtitle}>
          {items?.map((article) => (
            <ArticleItem key={article.id} article={article} reload={revalidate} extra={again} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
