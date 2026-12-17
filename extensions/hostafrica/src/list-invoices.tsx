import { BillingApi } from "@hostafrica/ha-sdk-typescript";
import { useCachedPromise } from "@raycast/utils";
import { CONFIG, OpenInHostAfrica } from "./hostafrica";
import { ActionPanel, Color, Icon, List } from "@raycast/api";

export default function ListInvoices() {
    const {isLoading, data: invoices}   = useCachedPromise(async() => {
        const api = new BillingApi(CONFIG);
        const res = await api.listInvoices();
        return res.data.invoices;
    })

    return <List isLoading={isLoading}>
        {!isLoading && !invoices?.length ? <List.EmptyView icon={Icon.CreditCard} title="You don't have any invoices yet" description="Invoices will appear here once an order is placed or a renewal invoice is issued." /> : invoices?.map(invoice => <List.Item key={invoice.invoiceId} title={`#${invoice.invoiceId}`} accessories={[{tag: {value: invoice.status, color: invoice.status==="Paid" ? Color.Green : undefined}}]} subtitle={`$${invoice.grandTotal}`} actions={<ActionPanel>
            <OpenInHostAfrica route={`billing/invoice/${invoice.invoiceId}}`} />
        </ActionPanel>} />) }
    </List>
}