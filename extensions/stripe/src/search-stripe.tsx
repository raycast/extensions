import { useMemo, useRef, useState } from "react";
import type Stripe from "stripe";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ListContainer, ProfileSwitcherActions, useAccountSwitch, withProfileContext } from "@src/components";
import { CustomerDetail } from "@src/components/customer-detail";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import {
  isSameScope,
  useProfileContext,
  useScopedPush,
  useStripeClient,
  useStripeDashboard,
  useStripeScope,
} from "@src/hooks";
import type { StripeScope } from "@src/hooks/use-stripe-scope";
import { environmentsWithKeys } from "@src/lib/account-switch";
import { humanize } from "@src/lib/mappers/shared";
import { parseSearchInput, type StripeObjectInfo, type StripeObjectType } from "@src/lib/object-ids";
import { STRIPE_PAGE_SIZE } from "@src/lib/pagination";
import { redactSecrets } from "@src/lib/redact-secrets";
import { assertScopeUnchanged } from "@src/lib/scope-guard";
import { customerEmailQuery, customerTextQuery, MIN_SUBSTRING_LENGTH, summarizeObject } from "@src/lib/search";
import type { Environment, StripeProfile } from "@src/types";
import { convertTimestampToDate } from "@src/utils";
import { getEnvironmentLabel } from "@src/utils/environment-helpers";
import { parseStripeError } from "@src/utils/error-handling";

/** What the search bar asks for: one object by id, or a customer search. */
type Lookup = { kind: "retrieve"; id: string; object: StripeObjectInfo } | { kind: "customers"; query: string };

type LookupResult =
  | { kind: "object"; object: unknown }
  | { kind: "customers"; customers: Stripe.Customer[]; hasMore: boolean }
  | { kind: "not_found" }
  | { kind: "error"; message: string };

const TYPE_ICONS: Partial<Record<StripeObjectType, Icon>> = {
  charge: Icon.CreditCard,
  payment_intent: Icon.Coins,
  customer: Icon.Person,
  invoice: Icon.Document,
  subscription: Icon.Repeat,
  subscription_item: Icon.Repeat,
  event: Icon.Bell,
  payout: Icon.BankNote,
  refund: Icon.ArrowCounterClockwise,
  dispute: Icon.ExclamationMark,
  account: Icon.Building,
  price: Icon.Tag,
  product: Icon.Box,
  payment_method: Icon.CreditCard,
  checkout_session: Icon.Cart,
  payment_link: Icon.Link,
  balance_transaction: Icon.List,
};

const GOOD = new Set(["succeeded", "paid", "active", "available", "won", "complete", "trialing"]);
const BAD = new Set(["failed", "canceled", "uncollectible", "lost", "deleted", "expired", "void", "unpaid"]);

const statusColor = (status: string): Color => {
  if (GOOD.has(status)) return Color.Green;
  if (BAD.has(status)) return Color.Red;
  if (status.startsWith("requires_") || ["past_due", "open", "pending", "needs_response"].includes(status)) {
    return Color.Orange;
  }
  return Color.SecondaryText;
};

const isResourceMissing = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  ((error as { code?: string }).code === "resource_missing" || (error as { statusCode?: number }).statusCode === 404);

/** Read-only: retrieves one object with the SDK resource named in `StripeObjectInfo.resource`. */
const retrieveObject = (stripe: Stripe, object: StripeObjectInfo, id: string): Promise<unknown> => {
  if (object.resource === "checkout.sessions") return stripe.checkout.sessions.retrieve(id);
  const resource = (stripe as unknown as Record<string, { retrieve: (id: string) => Promise<unknown> }>)[
    object.resource
  ];
  return resource.retrieve(id);
};

const EnvironmentSwitchAction = ({ environment }: { environment: Environment }) => {
  const { setActiveEnvironment } = useProfileContext();
  return (
    <Action
      title={`Switch to ${getEnvironmentLabel(environment)} Mode`}
      icon={Icon.Switch}
      shortcut={SHORTCUTS.SWITCH_ENVIRONMENT}
      onAction={() => setActiveEnvironment(environment)}
    />
  );
};

/** Switches to the profile a Dashboard link belongs to, in the link's environment when that profile has a key for it. */
const ProfileSwitchAction = ({ profile, environment }: { profile: StripeProfile; environment?: Environment }) => {
  const switchTo = useAccountSwitch();
  const target = environment && environmentsWithKeys(profile).includes(environment) ? environment : undefined;
  return (
    <Action title={`Switch to ${profile.name}`} icon={Icon.Person} onAction={() => switchTo(profile.id, target)} />
  );
};

/** Result row for an object found by id: key facts and read-only actions. */
const ObjectItem = ({ id, info, object }: { id: string; info: StripeObjectInfo; object: unknown }) => {
  const { dashboardUrl } = useStripeDashboard();
  const { push } = useScopedPush();
  const summary = summarizeObject(info, object);
  const accessories: List.Item.Accessory[] = [];
  if (summary.amount) accessories.push({ text: summary.amount });
  if (summary.status) {
    accessories.push({ tag: { value: humanize(summary.status), color: statusColor(summary.status) } });
  }
  if (summary.customerId && info.type !== "customer") {
    accessories.push({ icon: Icon.Person, tooltip: `Customer ${summary.customerId}` });
  }
  if (summary.created) {
    accessories.push({ date: new Date(summary.created * 1000), tooltip: convertTimestampToDate(summary.created) });
  }
  const customerId = summary.status === "deleted" ? undefined : summary.customerId;

  return (
    <List.Item
      icon={TYPE_ICONS[info.type] ?? Icon.Circle}
      title={summary.title}
      subtitle={id}
      accessories={accessories}
      actions={
        <ActionPanel>
          {info.type === "customer" && customerId && (
            <Action
              title="View Customer"
              icon={Icon.Person}
              onAction={() => push(<CustomerDetail customerId={customerId} />)}
            />
          )}
          {summary.dashboardPath && (
            <Action.OpenInBrowser
              title="Open in Stripe Dashboard"
              url={`${dashboardUrl}/${summary.dashboardPath}`}
              icon={Icon.Globe}
            />
          )}
          {info.type !== "customer" && customerId && (
            <Action
              title="View Customer"
              icon={Icon.Person}
              onAction={() => push(<CustomerDetail customerId={customerId} />)}
            />
          )}
          <Action.CopyToClipboard title="Copy ID" content={id} shortcut={SHORTCUTS.COPY_PRIMARY} />
          {summary.email && (
            <Action.CopyToClipboard title="Copy Email" content={summary.email} shortcut={SHORTCUTS.COPY_EMAIL} />
          )}
          {customerId && info.type !== "customer" && (
            <Action.CopyToClipboard
              title="Copy Customer ID"
              content={customerId}
              shortcut={SHORTCUTS.COPY_CUSTOMER_ID}
            />
          )}
          <ProfileSwitcherActions />
        </ActionPanel>
      }
    />
  );
};

const CustomerItem = ({ customer }: { customer: Stripe.Customer }) => {
  const { dashboardUrl } = useStripeDashboard();
  const { push } = useScopedPush();
  return (
    <List.Item
      icon={Icon.Person}
      title={customer.name || customer.email || customer.id}
      subtitle={customer.name ? (customer.email ?? undefined) : undefined}
      accessories={[
        { text: customer.id },
        { date: new Date(customer.created * 1000), tooltip: `Created ${convertTimestampToDate(customer.created)}` },
      ]}
      actions={
        <ActionPanel>
          <Action
            title="View Customer"
            icon={Icon.Person}
            onAction={() => push(<CustomerDetail customerId={customer.id} />)}
          />
          <Action.OpenInBrowser
            title="Open in Stripe Dashboard"
            url={`${dashboardUrl}/customers/${customer.id}`}
            icon={Icon.Globe}
          />
          <Action.CopyToClipboard title="Copy ID" content={customer.id} shortcut={SHORTCUTS.COPY_PRIMARY} />
          {customer.email && (
            <Action.CopyToClipboard title="Copy Email" content={customer.email} shortcut={SHORTCUTS.COPY_EMAIL} />
          )}
          <ProfileSwitcherActions />
        </ActionPanel>
      }
    />
  );
};

/**
 * Search Stripe - paste an id ("pi_..."), a Dashboard URL, an email or a name. Ids are retrieved directly
 * (any object type the extension knows), emails and names search customers. Read-only: no action here changes
 * anything in Stripe. A Dashboard URL for the other mode offers to switch environment.
 */
const SearchStripe = () => {
  const [searchText, setSearchText] = useState("");
  const parsed = useMemo(() => parseSearchInput(searchText), [searchText]);
  const { activeProfile, activeEnvironment, profiles } = useProfileContext();
  const stripe = useStripeClient();
  const scope = useStripeScope();
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  const lookup = useMemo((): Lookup | null => {
    if (parsed.kind === "id") return { kind: "retrieve", id: parsed.id, object: parsed.object };
    if (parsed.kind === "email") return { kind: "customers", query: customerEmailQuery(parsed.email) };
    if (parsed.kind === "text") {
      const query = customerTextQuery(parsed.text);
      return query ? { kind: "customers", query } : null;
    }
    return null;
  }, [parsed]);

  const { data, isLoading } = useCachedPromise(
    async (request: Lookup | null, requested: StripeScope): Promise<LookupResult | undefined> => {
      if (!stripe || !request) return undefined;
      const check = () => assertScopeUnchanged(requested, scopeRef.current, isSameScope);
      check();
      try {
        if (request.kind === "retrieve") {
          const object = await retrieveObject(stripe, request.object, request.id);
          check();
          return { kind: "object", object };
        }
        const result = await stripe.customers.search({ query: request.query, limit: STRIPE_PAGE_SIZE });
        check();
        return { kind: "customers", customers: result.data, hasMore: result.has_more };
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw error;
        if (isResourceMissing(error)) return { kind: "not_found" };
        return { kind: "error", message: redactSecrets(parseStripeError(error, requested.environment)) };
      }
    },
    [lookup, scope],
    { keepPreviousData: false, execute: stripe !== null && lookup !== null },
  );

  const where = `${activeProfile?.name ?? "this account"} · ${getEnvironmentLabel(activeEnvironment)}`;
  const otherEnvironment: Environment = activeEnvironment === "test" ? "live" : "test";
  const keyedEnvironments = environmentsWithKeys(activeProfile);
  const canSwitchTo = (environment: Environment) =>
    environment !== activeEnvironment && keyedEnvironments.includes(environment);
  const result = lookup && !isLoading ? data : undefined;
  // Ids are unique across modes, so an object found here settles it: only explain the mode when it is not found.
  const mismatch =
    parsed.kind === "id" && parsed.environment && parsed.environment !== activeEnvironment && result?.kind !== "object";
  // A Dashboard link names its account ("/acct_.../"): point out a link for another account, and the profile for it.
  const linkAccountId = parsed.kind === "id" ? parsed.accountId : undefined;
  const linkProfile = linkAccountId ? profiles.find((profile) => profile.accountId === linkAccountId) : undefined;
  const otherAccount =
    linkAccountId !== undefined &&
    linkAccountId !== activeProfile?.accountId &&
    (activeProfile?.accountId !== undefined || (linkProfile !== undefined && linkProfile.id !== activeProfile?.id)) &&
    result?.kind !== "object";
  const switchActions = (
    <ActionPanel>
      {canSwitchTo(otherEnvironment) && <EnvironmentSwitchAction environment={otherEnvironment} />}
      <ProfileSwitcherActions />
    </ActionPanel>
  );

  const emptyView = (() => {
    if (isLoading && lookup) return <List.EmptyView icon={Icon.MagnifyingGlass} title="Searching…" />;
    switch (parsed.kind) {
      case "empty":
        return (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="Search Stripe"
            description={`Paste an ID (pi_, ch_, cus_, in_, sub_, evt_, …) or a Dashboard link, or type a customer's email or name.\n\nSearching ${where}.`}
            actions={
              <ActionPanel>
                <ProfileSwitcherActions />
              </ActionPanel>
            }
          />
        );
      case "secret": {
        const { baseId } = parsed;
        return (
          <List.EmptyView
            icon={{ source: Icon.Lock, tintColor: Color.Red }}
            title={parsed.secret === "client_secret" ? "That Looks Like a Client Secret" : "That Looks Like an API Key"}
            description={
              baseId
                ? `It was not sent anywhere. To look up the intent it belongs to, search for its ID (${baseId}) instead.`
                : "It was not sent anywhere. Search by object ID, email or name instead."
            }
            actions={
              <ActionPanel>
                {baseId && (
                  <Action
                    title="Search for the Intent ID"
                    icon={Icon.MagnifyingGlass}
                    onAction={() => setSearchText(baseId)}
                  />
                )}
                <ProfileSwitcherActions />
              </ActionPanel>
            }
          />
        );
      }
      case "text":
        if (!lookup) {
          return (
            <List.EmptyView
              icon={Icon.MagnifyingGlass}
              title="Keep Typing"
              description={`Names and emails need at least ${MIN_SUBSTRING_LENGTH} characters.`}
            />
          );
        }
    }
    if (result?.kind === "not_found") {
      return (
        <List.EmptyView
          icon={Icon.QuestionMarkCircle}
          title={`Not Found in ${where}`}
          description={
            canSwitchTo(otherEnvironment)
              ? `Check the ID, or try ${getEnvironmentLabel(otherEnvironment)} mode or another account.`
              : "Check the ID, or try another account."
          }
          actions={switchActions}
        />
      );
    }
    if (result?.kind === "error") {
      return (
        <List.EmptyView
          icon={Icon.Warning}
          title="Search Failed"
          description={result.message}
          actions={switchActions}
        />
      );
    }
    if (result?.kind === "customers" && result.customers.length === 0) {
      return (
        <List.EmptyView
          icon={Icon.Person}
          title={`No Customers Found in ${where}`}
          description="Search matches customer names and emails. New customers can take up to a minute to appear."
          actions={switchActions}
        />
      );
    }
    return null;
  })();

  return (
    <ListContainer
      isLoading={isLoading && lookup !== null}
      navigationTitle="Search Stripe"
      searchBarPlaceholder="Paste an ID or Dashboard link, or type an email or name"
      searchText={searchText}
      onSearchTextChange={setSearchText}
      throttle
    >
      {otherAccount && linkAccountId && (
        <List.Section title="Account">
          <List.Item
            icon={{ source: Icon.Building, tintColor: Color.Orange }}
            title="This Link Is for Another Stripe Account"
            subtitle={
              linkProfile && linkProfile.id !== activeProfile?.id
                ? `${linkAccountId} is "${linkProfile.name}"`
                : `${linkAccountId} is not one of your accounts here`
            }
            accessories={[{ text: `Searching ${where}` }]}
            actions={
              <ActionPanel>
                {linkProfile && linkProfile.id !== activeProfile?.id && (
                  <ProfileSwitchAction
                    profile={linkProfile}
                    environment={parsed.kind === "id" ? parsed.environment : undefined}
                  />
                )}
                <Action.CopyToClipboard title="Copy Account ID" content={linkAccountId} />
                <ProfileSwitcherActions />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {mismatch && parsed.kind === "id" && parsed.environment && (
        <List.Section title="Environment">
          <List.Item
            icon={{ source: Icon.Switch, tintColor: Color.Orange }}
            title={`This Link Is for ${getEnvironmentLabel(parsed.environment)} Mode`}
            subtitle={
              canSwitchTo(parsed.environment)
                ? `You are searching ${where}`
                : `"${activeProfile?.name ?? "This account"}" has no ${getEnvironmentLabel(parsed.environment)} key`
            }
            actions={
              <ActionPanel>
                {canSwitchTo(parsed.environment) && <EnvironmentSwitchAction environment={parsed.environment} />}
                <ProfileSwitcherActions />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {result?.kind === "object" && lookup?.kind === "retrieve" && (
        <List.Section title={lookup.object.label}>
          <ObjectItem id={lookup.id} info={lookup.object} object={result.object} />
        </List.Section>
      )}
      {result?.kind === "customers" && result.customers.length > 0 && (
        <List.Section
          title={result.hasMore ? `Customers (first ${result.customers.length}, refine to narrow down)` : "Customers"}
        >
          {result.customers.map((customer) => (
            <CustomerItem key={customer.id} customer={customer} />
          ))}
        </List.Section>
      )}
      {!mismatch && emptyView}
      {mismatch && result?.kind === "not_found" && (
        <List.Section title="Result">
          <List.Item icon={Icon.QuestionMarkCircle} title={`Not Found in ${where}`} actions={switchActions} />
        </List.Section>
      )}
      {mismatch && result?.kind === "error" && (
        <List.Section title="Result">
          <List.Item
            icon={{ source: Icon.Warning, tintColor: Color.Red }}
            title="Search Failed"
            subtitle={result.message}
            accessories={[{ text: where }]}
            actions={switchActions}
          />
        </List.Section>
      )}
    </ListContainer>
  );
};

export default withProfileContext(SearchStripe);
