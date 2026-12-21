import { Action, ActionPanel, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { listStatusPages } from "./api/client";

export default function ShowPages() {
  const { isLoading, data } = useCachedPromise(listStatusPages, [], {
    keepPreviousData: true,
    initialData: [],
  });

  return (
    <List isLoading={isLoading}>
      {data.map((page) => {
        const domain = page.customDomain || `${page.slug}.openstatus.dev`;
        return (
          <List.Item
            key={page.id}
            title={page.title}
            subtitle={domain}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="View Page" url={`https://${domain}`} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
