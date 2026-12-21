import { Action, ActionPanel, Color, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import {
  APP,
  Customer,
  Invoice,
  Job,
  ListResponse,
  authHeaders,
  customerName,
  formatAddress,
  formatDay,
  formatTime,
  listUrl,
  mapList,
  money,
  parseResponse,
  statusLabel,
} from "./smarfle";

export const JOB_COLORS: Record<string, Color> = {
  requested: Color.Purple,
  scheduled: Color.Blue,
  in_progress: Color.Orange,
  completed: Color.Green,
  invoiced: Color.Green,
  canceled: Color.SecondaryText,
};

export const INVOICE_COLORS: Record<string, Color> = {
  draft: Color.SecondaryText,
  sent: Color.Blue,
  overdue: Color.Red,
  paid: Color.Green,
};

/** Cmd on macOS, Ctrl on Windows. */
export function shortcut(key: Keyboard.KeyEquivalent, shift = false): Keyboard.Shortcut {
  return {
    macOS: { modifiers: shift ? ["cmd", "shift"] : ["cmd"], key },
    Windows: { modifiers: shift ? ["ctrl", "shift"] : ["ctrl"], key },
  };
}

/** Shown in place of a list when Smarfle can't be reached, so a failure never looks like an empty result. */
export function ErrorView({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={{ source: Icon.Warning, tintColor: Color.Red }}
      title="Could not load from Smarfle"
      description={error.message}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

export function CustomerActions({ customer }: { customer: Customer }) {
  const address = formatAddress(customer.address);
  return (
    <>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Open in Smarfle" url={`${APP}/clients/${customer.id}`} />
        <Action.Push
          title="Show Jobs"
          icon={Icon.Hammer}
          shortcut={shortcut("j")}
          target={<CustomerJobs customer={customer} />}
        />
        <Action.Push
          title="Show Invoices"
          icon={Icon.Receipt}
          shortcut={shortcut("i")}
          target={<CustomerInvoices customer={customer} />}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {customer.phone && <Action.OpenInBrowser title="Call" icon={Icon.Phone} url={`tel:${customer.phone}`} />}
        {customer.email && (
          <Action.OpenInBrowser title="Send Email" icon={Icon.Envelope} url={`mailto:${customer.email}`} />
        )}
        {customer.phone && (
          <Action.CopyToClipboard title="Copy Phone" content={customer.phone} shortcut={shortcut("p", true)} />
        )}
        {customer.email && (
          <Action.CopyToClipboard title="Copy Email" content={customer.email} shortcut={shortcut("e", true)} />
        )}
        {address && <Action.CopyToClipboard title="Copy Address" content={address} shortcut={shortcut("a", true)} />}
        {address && (
          <Action.OpenInBrowser
            title="Open Address in Maps"
            icon={Icon.Map}
            url={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
          />
        )}
      </ActionPanel.Section>
    </>
  );
}

export function JobItem({ job, customer, showDate }: { job: Job; customer?: Customer; showDate?: boolean }) {
  const time = formatTime(job.scheduled_time);
  const address = formatAddress(job.address);
  return (
    <List.Item
      title={job.title || "Job"}
      subtitle={customer ? customerName(customer) : undefined}
      icon={{ source: Icon.Hammer, tintColor: JOB_COLORS[job.status] ?? Color.SecondaryText }}
      accessories={[
        ...(job.agreed_price ? [{ text: money(job.agreed_price) }] : []),
        ...(showDate && job.scheduled_date ? [{ text: formatDay(job.scheduled_date), icon: Icon.Calendar }] : []),
        ...(time ? [{ text: time, icon: Icon.Clock }] : []),
        { tag: { value: statusLabel(job.status), color: JOB_COLORS[job.status] ?? Color.SecondaryText } },
      ]}
      keywords={[address, customer ? customerName(customer) : ""].filter(Boolean)}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Smarfle" url={`${APP}/jobs/${job.id}`} />
          {address && (
            <Action.OpenInBrowser
              title="Open Address in Maps"
              icon={Icon.Map}
              url={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
            />
          )}
          {address && <Action.CopyToClipboard title="Copy Address" content={address} />}
          {customer?.phone && (
            <Action.OpenInBrowser title="Call Customer" icon={Icon.Phone} url={`tel:${customer.phone}`} />
          )}
          {customer && (
            <Action.OpenInBrowser
              title="Open Customer in Smarfle"
              icon={Icon.Person}
              url={`${APP}/clients/${customer.id}`}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

export function InvoiceItem({ invoice, customer }: { invoice: Invoice; customer?: Customer }) {
  const overdue = invoice.status === "overdue";
  return (
    <List.Item
      title={invoice.number ? `Invoice ${invoice.number}` : "Invoice"}
      subtitle={customer ? customerName(customer) : undefined}
      icon={{ source: Icon.Receipt, tintColor: INVOICE_COLORS[invoice.status] ?? Color.SecondaryText }}
      accessories={[
        { text: money(invoice.total, invoice.currency) },
        ...(invoice.due_date
          ? [
              {
                text: `Due ${formatDay(invoice.due_date)}`,
                icon: overdue ? { source: Icon.Warning, tintColor: Color.Red } : Icon.Calendar,
              },
            ]
          : []),
        { tag: { value: statusLabel(invoice.status), color: INVOICE_COLORS[invoice.status] ?? Color.SecondaryText } },
      ]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Smarfle" url={`${APP}/invoices/${invoice.id}`} />
          {customer?.email && (
            <Action.OpenInBrowser title="Email Customer" icon={Icon.Envelope} url={`mailto:${customer.email}`} />
          )}
          {customer?.phone && (
            <Action.OpenInBrowser title="Call Customer" icon={Icon.Phone} url={`tel:${customer.phone}`} />
          )}
          {invoice.number && <Action.CopyToClipboard title="Copy Invoice Number" content={invoice.number} />}
        </ActionPanel>
      }
    />
  );
}

function CustomerJobs({ customer }: { customer: Customer }) {
  const { isLoading, data, pagination, error, revalidate } = useFetch(listUrl("/jobs", { customer_id: customer.id }), {
    headers: authHeaders(),
    parseResponse,
    mapResult: (r: ListResponse<Job>) => mapList(r),
    keepPreviousData: true,
    initialData: [] as Job[],
  });
  return (
    <List isLoading={isLoading} pagination={pagination} navigationTitle={`Jobs for ${customerName(customer)}`}>
      {error ? (
        <ErrorView error={error} onRetry={revalidate} />
      ) : (
        !isLoading && <List.EmptyView icon={Icon.Hammer} title="No jobs yet" />
      )}
      {!error && data.map((job) => <JobItem key={job.id} job={job} customer={customer} showDate />)}
    </List>
  );
}

function CustomerInvoices({ customer }: { customer: Customer }) {
  const { isLoading, data, pagination, error, revalidate } = useFetch(
    listUrl("/invoices", { customer_id: customer.id }),
    {
      headers: authHeaders(),
      parseResponse,
      mapResult: (r: ListResponse<Invoice>) => mapList(r),
      keepPreviousData: true,
      initialData: [] as Invoice[],
    },
  );
  return (
    <List isLoading={isLoading} pagination={pagination} navigationTitle={`Invoices for ${customerName(customer)}`}>
      {error ? (
        <ErrorView error={error} onRetry={revalidate} />
      ) : (
        !isLoading && <List.EmptyView icon={Icon.Receipt} title="No invoices yet" />
      )}
      {!error && data.map((invoice) => <InvoiceItem key={invoice.id} invoice={invoice} customer={customer} />)}
    </List>
  );
}
