import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Image,
  launchCommand,
  LaunchType,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  ApprovalAction,
  approvalRequestPath,
  canDecide,
  confirmAndDecide,
  getPendingApprovals,
  objectLabel,
  PendingApproval,
  PendingApprovalsLaunchContext,
} from "../lib/approvals";
import { openOrgToPage, openRecordInOrg } from "../lib/sfdx";
import { formatDate, formatRelativeTime, withTimeout } from "../lib/utils";

// The whole refresh, so a slow org still leaves time for the error card inside Raycast's 30 seconds.
const LOAD_TIMEOUT_MS = 25_000;
import {
  describeWidgetError,
  getCurrentUserId,
  openManageOrgs,
  resolveWidgetOrg,
  runWidgetAction,
} from "../lib/widget-org";

// Rows come in columns of three, up to three columns on a full-width card, so nine fill it.
const MAX_ITEMS = 9;
const TITLE_MAX = 40;

/**
 * Icon for a row: always a checklist, so the card reads as Approvals next to My Cases (speech bubbles)
 * and My Deals (coins). The colour says what kind of record is waiting.
 */
export function approvalIcon(item: PendingApproval): Image.ImageLike {
  return { source: Icon.CheckList, tintColor: approvalColor(item) };
}

function approvalColor(item: PendingApproval): Color {
  if (item.source === "flow") return Color.Blue;
  switch (item.objectType) {
    case "Opportunity":
    case "Quote":
    case "SBQQ__Quote__c":
      return Color.Orange;
    case "Contract":
    case "Order":
      return Color.Yellow;
    case "Case":
      return Color.Purple;
    case "Account":
      return Color.Blue;
    case "Lead":
    case "Contact":
    case "User":
      return Color.Green;
    default:
      return Color.SecondaryText;
  }
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function openPendingApprovals(context: PendingApprovalsLaunchContext) {
  return runWidgetAction("Couldn't open Pending Approvals", () =>
    launchCommand({ name: "pending-approvals", type: LaunchType.UserInitiated, context }),
  );
}

function decideAction(item: PendingApproval, target: string, action: ApprovalAction, onDecided: () => void) {
  return () =>
    runWidgetAction(action === "Approve" ? "Couldn't approve" : "Couldn't reject", async () => {
      if (await confirmAndDecide(target, item, action)) onDecided();
    });
}

function commentAction(item: PendingApproval, target: string, action: ApprovalAction) {
  return () => openPendingApprovals({ org: target, workitemId: item.id, action });
}

function ApprovalTile({ item, target, onDecided }: { item: PendingApproval; target: string; onDecided: () => void }) {
  const decide = (action: ApprovalAction) => decideAction(item, target, action, onDecided);
  const withComment = (action: ApprovalAction) => commentAction(item, target, action);

  const { recordId, objectType } = item;
  const requestPath = approvalRequestPath(item);
  const openRecord =
    recordId && objectType ? (
      <Action
        title="Open Record"
        icon={Icon.Globe}
        onAction={() => runWidgetAction("Couldn't open record", () => openRecordInOrg(target, objectType, recordId))}
      />
    ) : null;
  const openRequest = requestPath ? (
    <Action
      title="Open Approval Request"
      icon={Icon.List}
      onAction={() =>
        runWidgetAction("Couldn't open approval request", () => openOrgToPage(target, "custom", requestPath))
      }
    />
  ) : null;

  const tooltip = [
    [objectLabel(item.objectType), item.recordNumber].filter(Boolean).join(" "),
    item.submitterName && `from ${item.submitterName}`,
    item.viaQueue && "via a queue",
    `waiting since ${formatDate(item.createdDate)}`,
    item.source === "flow" && "Flow approval: open it in Salesforce to decide",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Widget.List.Item
      id={`${item.source}-${item.id}`}
      icon={{ value: approvalIcon(item), tooltip }}
      title={truncate(item.recordName, TITLE_MAX)}
      accessories={[{ text: formatRelativeTime(item.createdDate, Date.now(), "") || "", tooltip }]}
      actions={
        canDecide(item) ? (
          <ActionPanel>
            <Action title="Approve" icon={Icon.CheckCircle} onAction={decide("Approve")} />
            <Action
              title="Reject"
              icon={Icon.XMarkCircle}
              style={Action.Style.Destructive}
              onAction={decide("Reject")}
            />
            <Action title="Approve with Comment…" icon={Icon.Bubble} onAction={withComment("Approve")} />
            <Action title="Reject with Comment…" icon={Icon.Bubble} onAction={withComment("Reject")} />
            {openRecord}
            {openRequest}
            <Action.CopyToClipboard title="Copy Record Name" content={item.recordName} />
          </ActionPanel>
        ) : (
          <ActionPanel>
            {openRequest}
            {openRecord}
            <Action.CopyToClipboard title="Copy Record Name" content={item.recordName} />
          </ActionPanel>
        )
      }
    />
  );
}

export default function ApprovalsWidget() {
  const { org: preferredOrg } = getPreferenceValues<Preferences.Widgets.Approvals>();

  const { data, error, isLoading, revalidate } = useCachedPromise(
    (pref?: string) =>
      withTimeout(
        (async () => {
          const { org, target, label } = await resolveWidgetOrg(pref);
          const userId = await getCurrentUserId(target, org.username);
          const approvals = await getPendingApprovals(target, userId, { limit: MAX_ITEMS });
          return { target, label, ...approvals };
        })(),
        LOAD_TIMEOUT_MS,
        "Loading approvals",
      ),
    [preferredOrg],
    { onError: () => undefined },
  );

  if (error && !isLoading) {
    const { title, subtitle } = describeWidgetError(error, preferredOrg);
    return (
      <Widget.List
        isLoading={false}
        layout="rows"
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
        <Widget.EmptyState title="Approvals" subtitle="Loading…" />
      </Widget.List>
    );
  }

  const { target, label, items, hasMore } = data;
  const openCommand = () => openPendingApprovals({ org: target });
  const decidable = items.filter(canDecide);

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <Action title="Open Pending Approvals" icon={Icon.CheckList} onAction={openCommand} />
          {decidable.length > 0 ? (
            // Right-clicking a card that shows several rows opens this menu, not a row's, so each decision
            // is also offered here, one entry per approval.
            <>
              <ActionPanel.Submenu title="Approve" icon={Icon.CheckCircle}>
                {decidable.map((item) => (
                  <Action
                    key={item.id}
                    title={truncate(item.recordName, TITLE_MAX)}
                    onAction={decideAction(item, target, "Approve", revalidate)}
                  />
                ))}
              </ActionPanel.Submenu>
              <ActionPanel.Submenu title="Reject" icon={Icon.XMarkCircle}>
                {decidable.map((item) => (
                  <Action
                    key={item.id}
                    title={truncate(item.recordName, TITLE_MAX)}
                    style={Action.Style.Destructive}
                    onAction={decideAction(item, target, "Reject", revalidate)}
                  />
                ))}
              </ActionPanel.Submenu>
              <ActionPanel.Submenu title="Approve with Comment" icon={Icon.Bubble}>
                {decidable.map((item) => (
                  <Action
                    key={item.id}
                    title={truncate(item.recordName, TITLE_MAX)}
                    onAction={commentAction(item, target, "Approve")}
                  />
                ))}
              </ActionPanel.Submenu>
              <ActionPanel.Submenu title="Reject with Comment" icon={Icon.Bubble}>
                {decidable.map((item) => (
                  <Action
                    key={item.id}
                    title={truncate(item.recordName, TITLE_MAX)}
                    onAction={commentAction(item, target, "Reject")}
                  />
                ))}
              </ActionPanel.Submenu>
            </>
          ) : null}
        </ActionPanel>
      }
    >
      {items.map((item) => (
        <ApprovalTile key={`${item.source}-${item.id}`} item={item} target={target} onDecided={revalidate} />
      ))}
      {hasMore ? (
        <Widget.List.Item
          id="more-approvals"
          icon={{ source: Icon.Ellipsis, tintColor: Color.SecondaryText }}
          title={`More than ${items.length} waiting`}
          actions={
            <ActionPanel>
              <Action title="Open Pending Approvals" icon={Icon.CheckList} onAction={openCommand} />
            </ActionPanel>
          }
        />
      ) : null}
      {items.length === 0 ? (
        <Widget.List.Item
          id="no-approvals"
          icon={{ value: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: `Nothing waiting in ${label}` }}
          title="No approvals waiting"
          actions={
            <ActionPanel>
              <Action title="Open Pending Approvals" icon={Icon.CheckList} onAction={openCommand} />
            </ActionPanel>
          }
        />
      ) : null}
      <Widget.EmptyState title="No approvals waiting" subtitle={label} />
    </Widget.List>
  );
}
