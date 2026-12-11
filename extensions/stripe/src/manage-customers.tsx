import { useScopedPush } from "@src/hooks/use-scoped-push";
import { Action, ActionPanel, Icon, Keyboard, List, Color } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { withProfileContext, ListContainer, ProfileSwitcherActions } from "@src/components";
import { isSameScope, useStripeDashboard, useStripeClient, useProfileContext, useStripeScope } from "@src/hooks";
import type { StripeScope } from "@src/hooks/use-stripe-scope";
import { buildCustomerSearchQuery } from "@src/lib/customers";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { SubscriptionList } from "@src/manage-subscriptions";
import { CustomerPaymentsList } from "@src/customer-payments";
import { STRIPE_PAGE_SIZE } from "@src/lib/pagination";
import { handleStripeError, parseStripeError } from "@src/utils/error-handling";
import type Stripe from "stripe";

/** A loaded customer and the scope (profile, environment, key) it was loaded from. */
type CustomerRow = { customer: Stripe.Customer; scope: StripeScope };

/**
 * Customer List View - Search and manage Stripe customers.
 *
 * Features:
 * - Search customers by email
 * - View customer subscriptions and payments
 * - Navigate to customer detail in Stripe Dashboard
 * - Copy customer email and ID
 * - Shows subscription count badge for each customer
 *
 * Uses cursor-based pagination for efficient loading.
 */
function CustomerList() {
  const { dashboardUrl } = useStripeDashboard();
  const stripe = useStripeClient();
  const { activeEnvironment } = useProfileContext();
  const scope = useStripeScope();
  const [searchText, setSearchText] = useState("");
  const { push } = useScopedPush();
  // Null for empty or too-short input: Stripe's search rejects it, so the plain list is shown instead.
  const searchFilter = buildCustomerSearchQuery(searchText);

  const { isLoading, data, error, pagination, revalidate } = useCachedPromise(
    (searchQuery: string | null, scope: StripeScope) => async (options: { page: number; cursor?: string }) => {
      if (!stripe) {
        throw new Error(`Stripe ${scope.environment} API key is not configured`);
      }

      if (searchQuery) {
        const searchParams: Stripe.CustomerSearchParams = {
          query: searchQuery,
          limit: STRIPE_PAGE_SIZE,
          expand: ["data.subscriptions"],
        };

        // Search paginates with the `next_page` token, not with an item cursor.
        if (options.cursor) {
          searchParams.page = options.cursor;
        }

        const response = await stripe.customers.search(searchParams);

        return {
          data: response.data.map((customer): CustomerRow => ({ customer, scope })),
          hasMore: response.has_more,
          cursor: response.next_page ?? undefined,
        };
      } else {
        // Use list when no query
        const params: Stripe.CustomerListParams = {
          limit: STRIPE_PAGE_SIZE,
          expand: ["data.subscriptions"],
        };

        // Add starting_after for pagination
        if (options.cursor) {
          params.starting_after = options.cursor;
        }

        const response = await stripe.customers.list(params);

        return {
          data: response.data.map((customer): CustomerRow => ({ customer, scope })),
          hasMore: response.has_more,
          cursor: response.data[response.data.length - 1]?.id,
        };
      }
    },
    [searchFilter, scope],
    {
      // Kept while typing; rows from another scope are filtered out below.
      keepPreviousData: true,
      // Without a key, ListContainer shows the missing-key state instead.
      execute: stripe !== null,
      onError: (error) => handleStripeError(error, "load customers", activeEnvironment),
    },
  );

  const rows = (data ?? []).filter((row) => isSameScope(row.scope, scope));

  return (
    <ListContainer
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder="Search by email"
      onSearchTextChange={setSearchText}
      throttle
    >
      {error && rows.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Customers"
          description={parseStripeError(error, activeEnvironment)}
          actions={
            <ActionPanel>
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          title={searchFilter ? "No Matching Customers" : "No Customers Found"}
          icon={Icon.Person}
          actions={
            <ActionPanel>
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      )}
      {rows.map(({ customer }) => {
        const subscriptionCount = customer.subscriptions?.data.length ?? 0;
        const hasSubscriptions = subscriptionCount > 0;
        const customerLabel = customer.email || customer.name || customer.id;

        return (
          <List.Item
            key={customer.id}
            title={customer.email || customer.name || "Unnamed Customer"}
            subtitle={customer.email && customer.name ? customer.name : undefined}
            keywords={[customer.id]}
            accessories={[
              ...(hasSubscriptions
                ? [
                    {
                      icon: { source: Icon.Calendar, tintColor: Color.Blue },
                      text: String(subscriptionCount),
                      tooltip: `${subscriptionCount} subscription${subscriptionCount > 1 ? "s" : ""}`,
                    },
                  ]
                : []),
              ...(customer.currency
                ? [
                    {
                      text: customer.currency.toUpperCase(),
                      tooltip: "Default Currency",
                    },
                  ]
                : []),
              { date: new Date(customer.created * 1000), tooltip: "Created" },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="View Payments"
                  icon={Icon.Coins}
                  onAction={() => push(<CustomerPaymentsList customerId={customer.id} customerLabel={customerLabel} />)}
                />
                <Action
                  title="View Subscriptions"
                  icon={Icon.Calendar}
                  onAction={() => push(<SubscriptionList customerId={customer.id} />)}
                />
                <Action.OpenInBrowser
                  title="Open in Dashboard"
                  url={`${dashboardUrl}/customers/${customer.id}`}
                  shortcut={Keyboard.Shortcut.Common.Open}
                />
                {customer.email && (
                  <Action.CopyToClipboard title="Copy Email" content={customer.email} shortcut={SHORTCUTS.COPY_EMAIL} />
                )}
                <Action.CopyToClipboard
                  title="Copy Customer ID"
                  content={customer.id}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <ProfileSwitcherActions />
              </ActionPanel>
            }
          />
        );
      })}
    </ListContainer>
  );
}

export default withProfileContext(CustomerList);
