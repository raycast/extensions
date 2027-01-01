import { useFetch } from "@raycast/utils";
import { API_HEADERS, API_URL, OpenInDeluxHost, PAGE_LIMIT, parseDeluxHostResponse } from "./deluxhost";
import { Action, ActionPanel, Color, Icon, List, showInFinder, showToast, Toast } from "@raycast/api";
import { ErrorResult, Invoice } from "./types";
import { writeFile } from "fs/promises";
import { homedir } from "os";

export default function SearchTickets() {
  const {
    isLoading,
    data: invoices,
    pagination,
  } = useFetch(
    (options) => API_URL + `invoices?limit=${PAGE_LIMIT}` + (options.cursor ? `&before=${options.cursor}` : ""),
    {
      headers: API_HEADERS,
      parseResponse: parseDeluxHostResponse<{ items: Invoice[]; nextCursor: string | null }>,
      mapResult(result) {
        return {
          data: result.items,
          hasMore: !!result.nextCursor,
          cursor: result.nextCursor,
        };
      },
      initialData: [],
    },
  );

  async function downloadInvoice(invoice: Invoice) {
    const toast = await showToast(Toast.Style.Animated, "Downloading", invoice.number);
    try {
      const response = await fetch(API_URL + `invoices/${invoice.id}/pdf`, {
        headers: API_HEADERS,
      });
      if (!response.ok) {
        const result = await response.json();
        const error = result as ErrorResult;
        throw new Error(error.message || error.code);
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      const fileName = `${invoice.number}-${Date.now()}.pdf`;
      const file = `${homedir()}/Downloads/${fileName}`;
      await writeFile(file, bytes);
      toast.style = Toast.Style.Success;
      toast.title = "Downloaded";
      toast.message = file;
      toast.primaryAction = {
        title: "Show in Finder",
        onAction() {
          showInFinder(file);
        },
      };
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed";
      toast.message = `${error}`;
    }
  }

  return (
    <List isLoading={isLoading} pagination={pagination} searchBarPlaceholder="Search Invoices">
      {!isLoading && !invoices.length ? (
        <List.EmptyView title="No invoices yet" />
      ) : (
        invoices.map((invoice) => (
          <List.Item
            key={invoice.id}
            icon={Icon.Receipt}
            title={invoice.number}
            accessories={[
              { tag: { value: invoice.status, color: invoice.status === "paid" ? Color.Green : undefined } },
            ]}
            actions={
              <ActionPanel>
                <Action icon={Icon.Download} title="Download" onAction={() => downloadInvoice(invoice)} />
                <OpenInDeluxHost route={`invoices/${invoice.number}`} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
