import type Stripe from "stripe";
import { Action, ActionPanel, Color, Detail, Icon } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { CustomerPaymentsList } from "@src/customer-payments";
import {
  isSameScope,
  useProfileContext,
  useScopedPush,
  useStripeClient,
  useScopeRef,
  useStripeDashboard,
} from "@src/hooks";
import type { StripeScope } from "@src/hooks/use-stripe-scope";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { buildNavigationTitle } from "@src/lib/account-switch";
import { isDeletedCustomer } from "@src/lib/customers";
import { formatAddress, humanize } from "@src/lib/mappers/shared";
import { formatAmount } from "@src/lib/money";
import { assertScopeUnchanged } from "@src/lib/scope-guard";
import { formatRecurringTotal, getRecurringTotal } from "@src/lib/subscriptions";
import { convertTimestampToDate } from "@src/utils";
import { parseStripeError } from "@src/utils/error-handling";

const RECENT_CHARGES = 5;
const MAX_LISTED = 10;

/** Subscriptions that are current: billing, in a trial, or retrying a failed payment. */
const CURRENT_SUBSCRIPTION_STATUSES = new Set<Stripe.Subscription.Status>(["active", "trialing", "past_due"]);

type Section<T> = { items: T[]; hasMore: boolean } | { error: string };

type CustomerOverview = {
  customer: Stripe.Customer | Stripe.DeletedCustomer;
  charges: Section<Stripe.Charge>;
  subscriptions: Section<Stripe.Subscription>;
  invoices: Section<Stripe.Invoice>;
};

export type CustomerDetailProps = {
  customerId: string;
};

const shortDate = (timestamp: number) =>
  new Date(timestamp * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

/** Markdown table cells cannot contain pipes or line breaks. */
const cell = (value: string) => value.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim() || "—";

const toSection = <T,>(
  result: PromiseSettledResult<{ data: T[]; has_more: boolean }>,
  scope: StripeScope,
): Section<T> =>
  result.status === "fulfilled"
    ? { items: result.value.data, hasMore: result.value.has_more }
    : { error: parseStripeError(result.reason, scope.environment) };

const currentSubscriptions = (section: Section<Stripe.Subscription>): Section<Stripe.Subscription> =>
  "error" in section
    ? section
    : { ...section, items: section.items.filter((item) => CURRENT_SUBSCRIPTION_STATUSES.has(item.status)) };

const sectionMarkdown = <T,>(
  title: string,
  section: Section<T>,
  empty: string,
  render: (items: T[]) => string[],
): string[] => {
  if ("error" in section) return [`## ${title}`, "", `_Could not load: ${cell(section.error)}_`, ""];
  if (section.items.length === 0) return [`## ${title}`, "", `_${empty}_`, ""];
  const more = section.hasMore ? ["", "_More in the Stripe Dashboard._"] : [];
  return [`## ${title}`, "", ...render(section.items), ...more, ""];
};

const chargeStatus = (charge: Stripe.Charge) => {
  if (charge.refunded) return "Refunded";
  if (charge.disputed) return "Disputed";
  if (charge.amount_refunded > 0) return "Partially Refunded";
  return humanize(charge.status);
};

const buildMarkdown = ({ customer, charges, subscriptions, invoices }: CustomerOverview): string => {
  if (isDeletedCustomer(customer)) return `# Deleted Customer\n\n\`${customer.id}\` was deleted.`;
  const lines = [`# ${cell(customer.name || customer.email || customer.id)}`, ""];
  if (customer.email && customer.name) lines.push(customer.email, "");

  lines.push(
    ...sectionMarkdown("Recent Payments", charges, "No payments yet.", (items) => [
      "| Date | Amount | Status | Description |",
      "| --- | --- | --- | --- |",
      ...items.map(
        (charge) =>
          `| ${shortDate(charge.created)} | ${formatAmount(charge.amount, charge.currency)} | ${chargeStatus(
            charge,
          )} | ${cell(charge.description ?? "")} |`,
      ),
    ]),
    ...sectionMarkdown("Subscriptions", subscriptions, "No active, trialing or past due subscriptions.", (items) =>
      items.map((subscription) => {
        const total = getRecurringTotal(subscription);
        const price = total ? formatRecurringTotal(total) : "Custom pricing";
        const trialEnd =
          subscription.status === "trialing" && subscription.trial_end
            ? ` until ${shortDate(subscription.trial_end)}`
            : "";
        const status = `${humanize(subscription.status)}${trialEnd}`;
        const ending = subscription.cancel_at_period_end ? " · cancels at period end" : "";
        return `- **${price}** · ${status}${ending} · \`${subscription.id}\``;
      }),
    ),
    ...sectionMarkdown("Open Invoices", invoices, "No open invoices.", (items) => [
      "| Number | Amount Due | Due |",
      "| --- | --- | --- |",
      ...items.map(
        (invoice) =>
          `| ${cell(invoice.number ?? invoice.id ?? "")} | ${formatAmount(invoice.amount_due, invoice.currency)} | ${
            invoice.due_date ? shortDate(invoice.due_date) : "—"
          } |`,
      ),
    ]),
  );
  return lines.join("\n");
};

/**
 * Read-only overview of one customer: contact details and balance, the last payments, current (active, trialing or
 * past due) subscriptions and open invoices. Pushed with `useScopedPush`, so it stays on the account and environment it was opened from.
 * Each list loads independently, so a restricted key without access to one of them still shows the others.
 */
export function CustomerDetail({ customerId }: CustomerDetailProps) {
  const stripe = useStripeClient();
  const { scope, scopeRef } = useScopeRef();
  const { dashboardUrl } = useStripeDashboard();
  const { push } = useScopedPush();
  const { activeProfile, activeEnvironment } = useProfileContext();

  const { data, isLoading, error } = useCachedPromise(
    async (id: string, requested: StripeScope): Promise<CustomerOverview | undefined> => {
      if (!stripe) return undefined;
      const check = () => assertScopeUnchanged(requested, scopeRef.current, isSameScope);
      check();
      const [customer, charges, subscriptions, invoices] = await Promise.all([
        stripe.customers.retrieve(id),
        Promise.allSettled([stripe.charges.list({ customer: id, limit: RECENT_CHARGES })]),
        // Without a status, Stripe lists every subscription that is not canceled; keep the current ones.
        Promise.allSettled([stripe.subscriptions.list({ customer: id, limit: MAX_LISTED })]),
        Promise.allSettled([stripe.invoices.list({ customer: id, status: "open", limit: MAX_LISTED })]),
      ]);
      check();
      return {
        customer,
        charges: toSection(charges[0], requested),
        subscriptions: currentSubscriptions(toSection(subscriptions[0], requested)),
        invoices: toSection(invoices[0], requested),
      };
    },
    [customerId, scope],
    {
      keepPreviousData: false,
      execute: stripe !== null,
      onError: (error) => {
        void showFailureToast(new Error(parseStripeError(error, scope.environment)), {
          title: "Failed to Load Customer",
        });
      },
    },
  );

  const customer = data?.customer;
  const active = customer && !isDeletedCustomer(customer) ? customer : undefined;
  const label = active?.name || active?.email || customerId;
  const markdown = data
    ? buildMarkdown(data)
    : error
      ? `# Could Not Load Customer\n\n${parseStripeError(error, scope.environment)}`
      : "";

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={buildNavigationTitle(label, activeProfile?.name, activeEnvironment)}
      markdown={markdown}
      metadata={
        active ? (
          <Detail.Metadata>
            {active.name && <Detail.Metadata.Label title="Name" text={active.name} />}
            {active.email && <Detail.Metadata.Label title="Email" text={active.email} />}
            {active.phone && <Detail.Metadata.Label title="Phone" text={active.phone} />}
            <Detail.Metadata.Label title="Created" text={convertTimestampToDate(active.created)} />
            <Detail.Metadata.Label
              title="Balance"
              text={
                active.balance === 0 || !active.currency
                  ? "None"
                  : `${formatAmount(Math.abs(active.balance), active.currency)} ${active.balance < 0 ? "credit" : "owed"}`
              }
            />
            <Detail.Metadata.Label title="Default Currency" text={active.currency?.toUpperCase() ?? "Not set"} />
            {active.address && <Detail.Metadata.Label title="Address" text={formatAddress(active.address)} />}
            {active.delinquent && (
              <Detail.Metadata.TagList title="Delinquent">
                <Detail.Metadata.TagList.Item text="Unpaid invoice" color={Color.Red} />
              </Detail.Metadata.TagList>
            )}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Customer ID" text={active.id} />
            <Detail.Metadata.Label title="Mode" text={active.livemode ? "Live" : "Test"} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open in Stripe Dashboard"
            url={`${dashboardUrl}/customers/${customerId}`}
            icon={Icon.Globe}
          />
          <Action
            title="View All Payments"
            icon={Icon.CreditCard}
            onAction={() => push(<CustomerPaymentsList customerId={customerId} customerLabel={label} />)}
          />
          <Action.CopyToClipboard title="Copy Customer ID" content={customerId} shortcut={SHORTCUTS.COPY_PRIMARY} />
          {active?.email && (
            <Action.CopyToClipboard title="Copy Email" content={active.email} shortcut={SHORTCUTS.COPY_EMAIL} />
          )}
        </ActionPanel>
      }
    />
  );
}
