import { useFetch } from "@raycast/utils";
import { API_HEADERS, API_URL, OpenInDeluxHost, PAGE_LIMIT, parseDeluxHostResponse } from "./deluxhost";
import { ActionPanel, Icon, List } from "@raycast/api";
import { Invoice } from "./types";

export default function SearchTickets() {
  const {isLoading, data: invoices, pagination} = useFetch((options)=>API_URL + `invoices?limit=${PAGE_LIMIT}` + (options.cursor ? `&before=${options.cursor}` : ""), {
    headers: API_HEADERS,
    parseResponse: parseDeluxHostResponse<{items: Invoice[], nextCursor: string|null}>,
    mapResult(result) {
      return {
        data: result.items,
        hasMore: !!result.nextCursor,
        cursor: result.nextCursor
      }
    },
    initialData: []
  })

  return <List isLoading={isLoading} pagination={pagination}>
    {!isLoading && !invoices.length ? <List.EmptyView title="No invoices yet" /> : invoices.map(invoice => <List.Item key={invoice.id} icon={Icon.Receipt} title={invoice.number} accessories={[{tag: invoice.status}]} actions={<ActionPanel>
      <OpenInDeluxHost route={`invoices/${invoice.number}`} />
    </ActionPanel>} />)}
  </List>
}
