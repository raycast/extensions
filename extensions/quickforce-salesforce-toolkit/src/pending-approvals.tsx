import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  LaunchProps,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import {
  ApprovalAction,
  approvalRequestPath,
  canDecide,
  confirmAndDecide,
  getPendingApprovals,
  objectLabel,
  PendingApproval,
  PendingApprovalsLaunchContext,
} from "./lib/approvals";
import { openOrgToPage, openRecordInOrg } from "./lib/sfdx";
import { cmdShortcut, formatDate, formatRelativeTime } from "./lib/utils";
import { getCurrentUserId, openManageOrgs } from "./lib/widget-org";
import { OrgListDropdown, useDefaultOrgSelection } from "./org-dropdown";

const MAX_ITEMS = 200;

function isApprovalAction(value: unknown): value is ApprovalAction {
  return value === "Approve" || value === "Reject";
}

async function runAction(failureTitle: string, action: () => Promise<unknown>) {
  try {
    await action();
  } catch (error) {
    await showFailureToast(error, { title: failureTitle });
  }
}

function CommentForm({
  target,
  item,
  initialAction,
  onDecided,
}: {
  target: string;
  item: PendingApproval;
  initialAction: ApprovalAction;
  onDecided: () => void;
}) {
  const { pop } = useNavigation();
  const [action, setAction] = useState<ApprovalAction>(initialAction);
  const [comment, setComment] = useState("");
  const [commentError, setCommentError] = useState<string | undefined>();

  async function handleSubmit() {
    // A rejection should tell the submitter why; approving with an empty comment is fine.
    if (action === "Reject" && !comment.trim()) {
      setCommentError("Add a reason for rejecting");
      return;
    }
    if (await confirmAndDecide(target, item, action, comment)) {
      onDecided();
      pop();
    }
  }

  return (
    <Form
      navigationTitle={`${action} ${item.recordName}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={action === "Approve" ? "Approve" : "Reject"}
            icon={action === "Approve" ? Icon.CheckCircle : Icon.XMarkCircle}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title={objectLabel(item.objectType)}
        text={[item.recordName, item.recordNumber, item.submitterName && `submitted by ${item.submitterName}`]
          .filter(Boolean)
          .join(" · ")}
      />
      <Form.Dropdown
        id="action"
        title="Decision"
        value={action}
        onChange={(value) => {
          if (!isApprovalAction(value)) return;
          setAction(value);
          // Approving needs no comment, so an error left from a rejection attempt must not block it.
          if (value === "Approve") setCommentError(undefined);
        }}
      >
        <Form.Dropdown.Item value="Approve" title="Approve" icon={Icon.CheckCircle} />
        <Form.Dropdown.Item value="Reject" title="Reject" icon={Icon.XMarkCircle} />
      </Form.Dropdown>
      <Form.TextArea
        id="comment"
        title="Comment"
        placeholder={action === "Reject" ? "Why is this being rejected?" : "Optional note for the submitter"}
        value={comment}
        error={commentError}
        onChange={(value) => {
          setComment(value);
          if (commentError && value.trim()) setCommentError(undefined);
        }}
      />
    </Form>
  );
}

function ApprovalItem({
  item,
  target,
  onDecided,
  onRefresh,
}: {
  item: PendingApproval;
  target: string;
  onDecided: () => void;
  onRefresh: () => void;
}) {
  const decidable = canDecide(item);
  const { recordId, objectType } = item;
  const requestPath = approvalRequestPath(item);

  const decide = (action: ApprovalAction) => () =>
    runAction(action === "Approve" ? "Couldn't approve" : "Couldn't reject", async () => {
      if (await confirmAndDecide(target, item, action)) onDecided();
    });

  const accessories: List.Item.Accessory[] = [];
  if (item.source === "flow") accessories.push({ tag: { value: "Flow", color: Color.Purple } });
  if (item.viaQueue) accessories.push({ tag: { value: "Queue", color: Color.Blue } });
  if (item.submitterName) accessories.push({ text: item.submitterName, icon: Icon.Person });
  accessories.push({
    text: formatRelativeTime(item.createdDate),
    tooltip: `Waiting since ${formatDate(item.createdDate)}`,
  });

  const openRecord =
    recordId && objectType ? (
      <Action
        title="Open Record"
        icon={Icon.Globe}
        shortcut={decidable ? cmdShortcut("o") : undefined}
        onAction={() => runAction("Couldn't open record", () => openRecordInOrg(target, objectType, recordId))}
      />
    ) : null;
  const openRequest = requestPath ? (
    <Action
      title="Open Approval Request"
      icon={Icon.List}
      shortcut={cmdShortcut("o", ["shift"])}
      onAction={() => runAction("Couldn't open approval request", () => openOrgToPage(target, "custom", requestPath))}
    />
  ) : null;
  const common = (
    <ActionPanel.Section>
      <Action.CopyToClipboard
        title="Copy Record Name"
        content={item.recordName}
        shortcut={cmdShortcut("c", ["shift"])}
      />
      <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={cmdShortcut("r")} onAction={onRefresh} />
    </ActionPanel.Section>
  );

  return (
    <List.Item
      icon={{ source: item.source === "flow" ? Icon.Switch : Icon.CheckList, tintColor: Color.Orange }}
      title={item.recordName}
      subtitle={[objectLabel(item.objectType), item.recordNumber].filter(Boolean).join(" ")}
      accessories={accessories}
      actions={
        decidable ? (
          <ActionPanel>
            <ActionPanel.Section>
              <Action title="Approve" icon={Icon.CheckCircle} onAction={decide("Approve")} />
              <Action.Push
                title="Approve with Comment…"
                icon={Icon.Bubble}
                shortcut={cmdShortcut("enter", ["shift"])}
                target={<CommentForm target={target} item={item} initialAction="Approve" onDecided={onDecided} />}
              />
              {/* Reject comes after a non-destructive action, so ⌘↵ never rejects. */}
              <Action
                title="Reject"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={cmdShortcut("backspace")}
                onAction={decide("Reject")}
              />
              <Action.Push
                title="Reject with Comment…"
                icon={Icon.Bubble}
                shortcut={cmdShortcut("backspace", ["shift"])}
                target={<CommentForm target={target} item={item} initialAction="Reject" onDecided={onDecided} />}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              {openRecord}
              {openRequest}
            </ActionPanel.Section>
            {common}
          </ActionPanel>
        ) : (
          <ActionPanel>
            <ActionPanel.Section>
              {openRequest}
              {openRecord}
            </ActionPanel.Section>
            {common}
          </ActionPanel>
        )
      }
    />
  );
}

export default function Command(props: LaunchProps<{ launchContext?: PendingApprovalsLaunchContext }>) {
  const launchContext = props.launchContext;
  const { push } = useNavigation();
  const {
    selectedOrg,
    setSelectedOrg,
    orgs,
    isLoading: orgsLoading,
  } = useDefaultOrgSelection(launchContext?.org ?? "");
  const org = orgs?.find((o) => (o.alias || o.username) === selectedOrg);
  const [fetchedThisRun, setFetchedThisRun] = useState(false);

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (target: string, username: string) => {
      const userId = await getCurrentUserId(target, username);
      return getPendingApprovals(target, userId, { limit: MAX_ITEMS });
    },
    [selectedOrg, org?.username ?? ""],
    {
      execute: Boolean(selectedOrg && org),
      keepPreviousData: false,
      // The cached list from an earlier run can be stale (missing an item just submitted), so the launch
      // below waits for a fetch made during this run.
      onData: () => setFetchedThisRun(true),
    },
  );

  // Opened from the widget's "… with Comment" action: go straight to the form for that item, once.
  const handledLaunch = useRef(false);
  useEffect(() => {
    const workitemId = launchContext?.workitemId;
    if (handledLaunch.current || !workitemId || isLoading || !data || !fetchedThisRun) return;
    if (launchContext?.org && launchContext.org !== selectedOrg) return;
    handledLaunch.current = true;

    const item = data.items.find((i) => i.id === workitemId);
    if (!item || !canDecide(item)) {
      showToast({
        style: Toast.Style.Failure,
        title: "Approval no longer waiting",
        message: "It may already have been approved, rejected or recalled",
      });
      return;
    }
    const action = isApprovalAction(launchContext?.action) ? launchContext.action : "Approve";
    push(<CommentForm target={selectedOrg} item={item} initialAction={action} onDecided={revalidate} />);
  }, [data, isLoading, fetchedThisRun, launchContext, selectedOrg]);

  const items = data?.items ?? [];
  const missingOrg = !orgsLoading && orgs !== undefined && selectedOrg !== "" && !org;

  return (
    <List
      isLoading={orgsLoading || isLoading}
      searchBarPlaceholder="Filter approvals…"
      searchBarAccessory={<OrgListDropdown value={selectedOrg} onChange={setSelectedOrg} />}
    >
      {missingOrg ? (
        <List.EmptyView
          icon={Icon.Cloud}
          title={`Org "${selectedOrg}" not found`}
          description="Pick another org from the dropdown"
          actions={
            <ActionPanel>
              <Action title="Manage Salesforce Orgs" icon={Icon.Cloud} onAction={openManageOrgs} />
            </ActionPanel>
          }
        />
      ) : !selectedOrg ? (
        <List.EmptyView icon={Icon.Cloud} title="Select an org" description="Choose an org from the dropdown" />
      ) : error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Couldn't load approvals"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Manage Salesforce Orgs" icon={Icon.Cloud} onAction={openManageOrgs} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          title="No approvals waiting"
          description="Nothing is waiting on you or your queues"
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {!error && selectedOrg && !missingOrg ? (
        <List.Section title="Waiting on You" subtitle={data ? `${items.length}${data.hasMore ? "+" : ""}` : undefined}>
          {items.map((item) => (
            <ApprovalItem
              key={`${item.source}-${item.id}`}
              item={item}
              target={selectedOrg}
              onDecided={revalidate}
              onRefresh={revalidate}
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}
