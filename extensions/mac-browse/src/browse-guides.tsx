import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { AppList } from "./app-list";
import { ErrorView } from "./error-view";
import { GuideLink, GuidesResponse, HEADERS, SITE, absolute } from "./api";

export default function BrowseGuides() {
  const { data, isLoading, error, revalidate } = useFetch<GuidesResponse>(`${SITE}/api/guides`, { headers: HEADERS });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="What do you want to do? Clean up, record, back up…">
      {error ? <ErrorView error={error} onRetry={revalidate} /> : <List.EmptyView title="No guides found" />}
      <List.Section title="Best Lists">
        {data?.best.map((link) => (
          <GuideItem key={link.slug} link={link} icon={Icon.Trophy} url={`${SITE}/api/guides?best=${link.slug}`} />
        ))}
      </List.Section>
      {data?.groups.map(({ group, problems }) => (
        <List.Section key={group} title={group}>
          {problems.map((link) => (
            <GuideItem
              key={link.slug}
              link={link}
              icon={Icon.QuestionMarkCircle}
              url={`${SITE}/api/guides?problem=${link.slug}`}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

function GuideItem({ link, icon, url }: { link: GuideLink; icon: Icon; url: string }) {
  return (
    <List.Item
      title={link.label}
      icon={icon}
      accessories={[{ text: `${link.count} apps` }]}
      actions={
        <ActionPanel>
          <Action.Push title="Show Apps" icon={Icon.List} target={<AppList url={url} title={link.label} />} />
          <Action.OpenInBrowser title="Open on Mac Browse" url={absolute(link.href)} />
        </ActionPanel>
      }
    />
  );
}
