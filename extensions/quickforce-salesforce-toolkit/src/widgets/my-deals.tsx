import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Image,
  showToast,
  Toast,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  classifyDeal,
  Deal,
  DealTiming,
  dealTooltip,
  formatCloseDate,
  formatShortAmount,
  getMyDeals,
  MY_OPPORTUNITIES_PATH,
  OPPORTUNITY_LIST_PATH,
  opportunityUrl,
  pushedCloseDate,
  updateCloseDate,
} from "../lib/my-deals";
import { openOrgToPage, openRecordInOrg } from "../lib/sfdx";
import { describeWidgetError, openManageOrgs, resolveWidgetOrg, runWidgetAction } from "../lib/widget-org";

// Rows come in columns of three, up to three columns on a full-width card, so nine fill it.
const MAX_ITEMS = 9;
const TITLE_MAX = 40;

async function loadMyDeals(preferredOrg?: string) {
  const { org, target, label } = await resolveWidgetOrg(preferredOrg);
  const deals = await getMyDeals(target, org.username, MAX_ITEMS);
  return { target, label, instanceUrl: org.instanceUrl, ...deals };
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Coins: red past due, blue closing within a week, grey later this month. */
export function dealIcon(timing: DealTiming): Image.ImageLike {
  switch (timing) {
    case "past-due":
      return { source: Icon.Coins, tintColor: Color.Red };
    case "soon":
      return { source: Icon.Coins, tintColor: Color.Blue };
    default:
      return { source: Icon.Coins, tintColor: Color.SecondaryText };
  }
}

function pushCloseDate(deal: Deal, target: string, revalidate: () => void) {
  return () =>
    runWidgetAction("Couldn't move the close date", async () => {
      const newDate = pushedCloseDate(deal.closeDate);
      const confirmed = await confirmAlert({
        title: `Move ${truncate(deal.name, TITLE_MAX)} to ${formatCloseDate(newDate)}?`,
        message: `This changes the close date in Salesforce to ${newDate}.`,
        icon: { source: Icon.Calendar, tintColor: Color.Blue },
        primaryAction: { title: "Move Close Date", style: Alert.ActionStyle.Default },
      });
      if (!confirmed) return;
      await updateCloseDate(target, deal.id, newDate);
      await showToast({ style: Toast.Style.Success, title: "Close date moved", message: deal.name });
      revalidate();
    });
}

function DealItem({
  deal,
  target,
  instanceUrl,
  now,
  revalidate,
}: {
  deal: Deal;
  target: string;
  instanceUrl: string;
  now: Date;
  revalidate: () => void;
}) {
  const tooltip = dealTooltip(deal, now);
  const openDeal = () =>
    runWidgetAction("Couldn't open the opportunity", () => openRecordInOrg(target, "Opportunity", deal.id));

  return (
    <Widget.List.Item
      id={`deal-${deal.id}`}
      title={truncate(deal.name, TITLE_MAX)}
      icon={{ value: dealIcon(classifyDeal(deal, now)), tooltip }}
      accessories={[{ text: formatShortAmount(deal.amount, deal.currency), tooltip }]}
      actions={
        <ActionPanel>
          <Action title="Open Opportunity" icon={Icon.Globe} onAction={openDeal} />
          <Action.CopyToClipboard title="Copy Name" content={deal.name} />
          <Action.CopyToClipboard title="Copy Link" content={opportunityUrl(instanceUrl, deal.id)} />
          {/* Changes go last, so the secondary action only reads. */}
          <ActionPanel.Section>
            <Action
              title="Push Close Date 1 Week…"
              icon={Icon.Calendar}
              onAction={pushCloseDate(deal, target, revalidate)}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export default function MyDealsWidget() {
  const { org: preferredOrg } = getPreferenceValues<Preferences.Widgets.MyDeals>();
  const { data, error, isLoading, revalidate } = useCachedPromise(loadMyDeals, [preferredOrg], {
    // Widgets render failures as an EmptyState, not a toast.
    onError: () => undefined,
  });

  if (error && !isLoading) {
    const { title, subtitle } = describeWidgetError(error, preferredOrg);
    return (
      <Widget.List
        layout="rows"
        isLoading={false}
        actions={
          <ActionPanel>
            <Action title="Manage Salesforce Orgs" icon={Icon.Cloud} onAction={openManageOrgs} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title={title} subtitle={subtitle} />
      </Widget.List>
    );
  }

  if (!data) {
    return (
      <Widget.List isLoading={isLoading} layout="rows">
        <Widget.EmptyState title="My Deals" subtitle="Loading…" />
      </Widget.List>
    );
  }

  const { target, label, instanceUrl, total, hasMore } = data;
  // Nine rows fill a full card, so the "more" row takes the ninth place.
  const deals = hasMore ? data.deals.slice(0, MAX_ITEMS - 1) : data.deals;
  const now = new Date();
  const openPage = (path: string) => () =>
    runWidgetAction("Couldn't open Salesforce", () => openOrgToPage(target, "custom", path));
  const openMine = openPage(MY_OPPORTUNITIES_PATH);
  const moreTitle = total !== undefined ? `${total - deals.length} more` : "More";

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Open My Opportunities" icon={Icon.List} onAction={openMine} />
          {deals.length > 0 ? (
            // Right-clicking a card that shows several rows opens this menu, not a row's, so each row
            // action is also offered here, one entry per deal.
            <>
              <ActionPanel.Submenu title="Open Opportunity" icon={Icon.Globe}>
                {deals.map((deal) => (
                  <Action
                    key={deal.id}
                    title={truncate(deal.name, TITLE_MAX)}
                    onAction={() =>
                      runWidgetAction("Couldn't open the opportunity", () =>
                        openRecordInOrg(target, "Opportunity", deal.id),
                      )
                    }
                  />
                ))}
              </ActionPanel.Submenu>
              <ActionPanel.Submenu title="Push Close Date 1 Week" icon={Icon.Calendar}>
                {deals.map((deal) => (
                  <Action
                    key={deal.id}
                    title={truncate(deal.name, TITLE_MAX)}
                    onAction={pushCloseDate(deal, target, revalidate)}
                  />
                ))}
              </ActionPanel.Submenu>
            </>
          ) : null}
        </ActionPanel>
      }
    >
      {deals.length === 0 ? (
        <Widget.List.Item
          id="no-deals"
          title="Nothing closing this month"
          icon={{ value: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: `Nothing open in ${label}` }}
          actions={
            <ActionPanel>
              <Action title="Open Opportunities" icon={Icon.List} onAction={openPage(OPPORTUNITY_LIST_PATH)} />
            </ActionPanel>
          }
        />
      ) : (
        deals.map((deal) => (
          <DealItem
            key={deal.id}
            deal={deal}
            target={target}
            instanceUrl={instanceUrl}
            now={now}
            revalidate={revalidate}
          />
        ))
      )}
      {hasMore && deals.length > 0 ? (
        <Widget.List.Item
          id="more-deals"
          title={moreTitle}
          icon={{ source: Icon.Ellipsis, tintColor: Color.SecondaryText }}
          actions={
            <ActionPanel>
              <Action title="Open My Opportunities" icon={Icon.List} onAction={openMine} />
            </ActionPanel>
          }
        />
      ) : null}
      <Widget.EmptyState title="No deals closing this month" subtitle={label} />
    </Widget.List>
  );
}
