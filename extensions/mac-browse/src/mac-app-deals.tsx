import { Action, Color, Icon, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { AppItem } from "./app-item";
import { ErrorView } from "./error-view";
import { DealsResponse, HEADERS, SITE, absolute } from "./api";

export default function MacAppDeals() {
  const { data, isLoading, error, revalidate } = useFetch<DealsResponse>(`${SITE}/api/deals`, { headers: HEADERS });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter deals…">
      {error ? (
        <ErrorView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView title="No deals running right now" description="Makers add new deals often. Check back soon." />
      )}
      {data?.items.map((app) => (
        <AppItem
          key={app.id}
          // The deal shows on its own below, with its end date.
          app={{ ...app, deal: null }}
          extra={[
            { tag: { value: app.deal.title, color: Color.Green }, icon: Icon.Tag },
            { text: app.deal.ends, tooltip: `Ends ${new Date(app.deal.endsAt).toLocaleDateString()}` },
          ]}
          pageUrl={absolute("/deals")}
          actions={
            app.deal.code ? (
              <Action.CopyToClipboard
                title={`Copy Code ${app.deal.code}`}
                content={app.deal.code}
                icon={Icon.Ticket}
                shortcut={{ modifiers: ["cmd"], key: "d" }}
              />
            ) : null
          }
        />
      ))}
    </List>
  );
}
