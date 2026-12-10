import { useMemo } from "react";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useStripeDashboard, useProfileContext } from "@src/hooks";
import { useStripeList } from "@src/hooks/use-stripe-api";
import { convertTimestampToDate } from "@src/utils";
import { STRIPE_ENDPOINTS } from "@src/enums";
import {
  groupAccounts,
  toAccountViewModel,
  type AccountStatus,
  type AccountViewModel,
} from "@src/lib/mappers/connected-accounts";
import { ListContainer, withProfileContext, ProfileSwitcherActions } from "@src/components";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";

/** Green check = fully enabled, yellow = charges only, orange = limited. */
const STATUS_ICONS: Record<AccountStatus, { source: Icon; tintColor: Color }> = {
  enabled: { source: Icon.CheckCircle, tintColor: Color.Green },
  charges_only: { source: Icon.Circle, tintColor: Color.Yellow },
  limited: { source: Icon.Circle, tintColor: Color.Orange },
};

/**
 * Action panel for connected account items.
 * Provides navigation to Stripe Dashboard and copy actions for account ID and email.
 */
const AccountActions = ({ account, dashboardUrl }: { account: AccountViewModel; dashboardUrl: string }) => (
  <ActionPanel>
    <Action.OpenInBrowser
      title="View in Stripe Dashboard"
      url={`${dashboardUrl}/connect/accounts/${account.id}`}
      icon={Icon.Globe}
    />
    <Action.CopyToClipboard title="Copy Account ID" content={account.id} shortcut={SHORTCUTS.COPY_PRIMARY} />
    {account.email && (
      <Action.CopyToClipboard title="Copy Email" content={account.email} shortcut={SHORTCUTS.COPY_SECONDARY} />
    )}
    <ProfileSwitcherActions />
  </ActionPanel>
);

/**
 * Detailed view of a connected account.
 * Shows status, capabilities, individual/company details, and account settings.
 */
const AccountDetail = ({ account }: { account: AccountViewModel }) => (
  <List.Item.Detail
    metadata={
      <List.Item.Detail.Metadata>
        <List.Item.Detail.Metadata.Label
          title="Status"
          text={account.statusLabel}
          icon={STATUS_ICONS[account.status]}
        />
        <List.Item.Detail.Metadata.Label title="Type" text={account.typeLabel} />

        <List.Item.Detail.Metadata.Separator />

        <List.Item.Detail.Metadata.Label title="Capabilities" />
        <List.Item.Detail.Metadata.Label title="Charges" text={account.chargesLabel} />
        <List.Item.Detail.Metadata.Label title="Payouts" text={account.payoutsLabel} />
        {account.capabilities && <List.Item.Detail.Metadata.Label title="Available" text={account.capabilities} />}

        {account.ownerTitle && (
          <>
            <List.Item.Detail.Metadata.Separator />
            <List.Item.Detail.Metadata.Label title={account.ownerTitle} />
            {account.personName && <List.Item.Detail.Metadata.Label title="Name" text={account.personName} />}
            {account.companyName && <List.Item.Detail.Metadata.Label title="Company Name" text={account.companyName} />}
            {account.email && <List.Item.Detail.Metadata.Label title="Email" text={account.email} />}
            {account.dateOfBirth && (
              <List.Item.Detail.Metadata.Label title="Date of Birth" text={account.dateOfBirth} />
            )}
            {account.address && <List.Item.Detail.Metadata.Label title="Address" text={account.address} />}
          </>
        )}

        <List.Item.Detail.Metadata.Separator />

        <List.Item.Detail.Metadata.Label title="Account Details" />
        {account.defaultCurrency && (
          <List.Item.Detail.Metadata.Label title="Default Currency" text={account.defaultCurrency} />
        )}
        {account.country && <List.Item.Detail.Metadata.Label title="Country" text={account.country} />}
        {account.created && (
          <List.Item.Detail.Metadata.Label title="Created" text={convertTimestampToDate(account.created)} />
        )}

        <List.Item.Detail.Metadata.Separator />

        <List.Item.Detail.Metadata.Label title="Identifiers" />
        <List.Item.Detail.Metadata.Label title="Account ID" text={account.id} />
      </List.Item.Detail.Metadata>
    }
  />
);

/**
 * Connected Accounts View - Displays Stripe Connect accounts, loaded page by page.
 *
 * Organizes accounts into sections:
 * - Fully Enabled: Accounts with both charges and payouts enabled
 * - Limited Access: Accounts with restricted capabilities
 *
 * Shows account details, status, capabilities, individual/company info, and settings.
 * Useful for managing Stripe Connect platform accounts and monitoring onboarding status.
 */
const ConnectedAccounts = () => {
  const { isLoading, data, error, pagination, revalidate } = useStripeList(
    STRIPE_ENDPOINTS.CONNECTED_ACCOUNTS,
    "Connected Accounts",
    (stripe, params) => stripe.accounts.list(params),
  );
  const { dashboardUrl } = useStripeDashboard();
  const { activeProfile, activeEnvironment } = useProfileContext();
  const sections = useMemo(() => groupAccounts(data.map(toAccountViewModel)), [data]);

  const profileLabel = activeProfile?.name ? ` - ${activeProfile.name}` : "";
  const envLabel = activeEnvironment === "test" ? " (Test)" : " (Live)";

  return (
    <ListContainer
      isLoading={isLoading}
      isShowingDetail={sections.length > 0}
      pagination={pagination}
      navigationTitle={`Connected Accounts${profileLabel}${envLabel}`}
      searchBarPlaceholder="Search accounts..."
    >
      {!isLoading && sections.length === 0 && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Building}
          title={error ? "Could Not Load Connected Accounts" : "No Connected Accounts"}
          description={
            error
              ? "Check your connection and API key, then try again."
              : "This account has no Stripe Connect accounts."
          }
          actions={
            <ActionPanel>
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      )}
      {sections.map((section) => (
        <List.Section key={section.key} title={section.title}>
          {section.accounts.map((account) => (
            <List.Item
              key={account.id}
              title={account.name}
              subtitle={account.subtitle}
              icon={STATUS_ICONS[account.status]}
              actions={<AccountActions account={account} dashboardUrl={dashboardUrl} />}
              detail={<AccountDetail account={account} />}
            />
          ))}
        </List.Section>
      ))}
    </ListContainer>
  );
};

export default withProfileContext(ConnectedAccounts);
