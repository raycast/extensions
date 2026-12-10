import { useCachedPromise } from "@raycast/utils";
import { deluxhost, OpenInDeluxHost, PAGE_LIMIT } from "./deluxhost";
import { ActionPanel, Icon, List } from "@raycast/api";

export default function SearchTickets() {
  const {
    isLoading,
    data: tickets,
    pagination,
  } = useCachedPromise(
    () => async (options) => {
      const res = await deluxhost.tickets.list(options.page);
      return {
        data: res.items,
        hasMore: (options.page + 1) * PAGE_LIMIT < res.total,
      };
    },
    [],
    {
      initialData: [],
    },
  );

  return (
    <List isLoading={isLoading} pagination={pagination} searchBarPlaceholder="Search Tickets">
      {!isLoading && !tickets.length ? (
        <List.EmptyView title="No tickets yet" />
      ) : (
        tickets.map((ticket) => (
          <List.Item
            key={ticket.id}
            icon={Icon.Message}
            title={ticket.subject}
            subtitle={`#${ticket.number}`}
            accessories={[{ tag: ticket.department }, { date: new Date(ticket.lastActivityAt) }]}
            actions={
              <ActionPanel>
                <OpenInDeluxHost route={`tickets/${ticket.id}`} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
