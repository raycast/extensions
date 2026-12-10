import { Action, ActionPanel, Icon, Keyboard, List, Color, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { withProfileContext, ListContainer } from "@src/components";
import { useStripeDashboard, useStripeClient, useProfileContext } from "@src/hooks";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { SubscriptionList } from "@src/manage-subscriptions";
import { CustomerPaymentsList } from "@src/customer-payments";
import { handleStripeError } from "@src/utils/error-handling";
import type Stripe from "stripe";

/** Cache key part: cached data is keyed by profile and environment so accounts never mix. */
type CacheScope = { profileId?: string; environment: string };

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
  const { activeProfile, activeEnvironment } = useProfileContext();
  const [searchQuery, setSearchQuery] = useState("");
  const { push } = useNavigation();

  const { isLoading, data, pagination } = useCachedPromise(
    (query: string, scope: CacheScope) => async (options: { page: number; cursor?: string }) => {
      if (!stripe) {
        throw new Error(`Stripe ${scope.environment} API key is not configured`);
      }

      // Use search if query is provided
      if (query && query.trim()) {
        // Remove mailto: prefix if present
        const cleanQuery = query.replace(/^mailto:/i, "").trim();

        // Without a field (e.g. `name:"Jane"`), search by email. Quotes are escaped for Stripe's query language.
        const searchQuery = cleanQuery.includes(":") ? cleanQuery : `email~"${cleanQuery.replace(/["\\]/g, "\\$&")}"`;

        const searchParams: Stripe.CustomerSearchParams = {
          query: searchQuery,
          limit: 25,
          expand: ["data.subscriptions"],
        };

        // Search paginates with the `next_page` token, not with an item cursor.
        if (options.cursor) {
          searchParams.page = options.cursor;
        }

        const response = await stripe.customers.search(searchParams);

        return {
          data: response.data,
          hasMore: response.has_more,
          cursor: response.next_page ?? undefined,
        };
      } else {
        // Use list when no query
        const params: Stripe.CustomerListParams = {
          limit: 25,
          expand: ["data.subscriptions"],
        };

        // Add starting_after for pagination
        if (options.cursor) {
          params.starting_after = options.cursor;
        }

        const response = await stripe.customers.list(params);

        return {
          data: response.data,
          hasMore: response.has_more,
          cursor: response.data[response.data.length - 1]?.id,
        };
      }
    },
    [searchQuery, { profileId: activeProfile?.id, environment: activeEnvironment }],
    {
      keepPreviousData: true,
      onError: (error) => handleStripeError(error, "load customers", activeEnvironment),
    },
  );

  return (
    <ListContainer
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder="Search by customer email..."
      onSearchTextChange={setSearchQuery}
      throttle
    >
      <List.EmptyView title={searchQuery ? "No Matching Customers" : "No Customers Found"} icon={Icon.Person} />
      {data?.map((customer: Stripe.Customer) => {
        const subscriptionCount = customer.subscriptions?.data.length ?? 0;
        const hasSubscriptions = subscriptionCount > 0;
        const customerLabel = customer.email || customer.name || customer.id;

        return (
          <List.Item
            key={customer.id}
            title={customer.email || customer.name || "Unnamed Customer"}
            subtitle={customer.id}
            accessories={[
              {
                date: new Date(customer.created * 1000),
                tooltip: "Created",
              },
              ...(hasSubscriptions
                ? [
                    {
                      tag: {
                        value: `${subscriptionCount} subscription${subscriptionCount > 1 ? "s" : ""}`,
                        color: Color.Blue,
                      },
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
                  title="View in Stripe Dashboard"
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
              </ActionPanel>
            }
          />
        );
      })}
    </ListContainer>
  );
}

export default withProfileContext(CustomerList);
