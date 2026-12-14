import {
  Action,
  ActionPanel,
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
  classifyCase,
  closeCase,
  formatTimeLeft,
  getMyCases,
  isHighPriority,
  milestoneTimeLeft,
  MyCase,
} from "../lib/my-cases";
import { openOrgToPage, openRecordInOrg } from "../lib/sfdx";
import { formatRelativeTime } from "../lib/utils";
import { describeWidgetError, openManageOrgs, resolveWidgetOrg, runWidgetAction } from "../lib/widget-org";

// Rows come in columns of three, up to three columns on a full-width card, so nine fill it.
const MAX_ITEMS = 9;
const TITLE_MAX = 40;
const MY_CASES_PATH = "/lightning/o/Case/list?filterName=MyCases";

async function loadMyCases(preferredOrg?: string) {
  const { org, target, label } = await resolveWidgetOrg(preferredOrg);
  const result = await getMyCases(target, org.username);
  return { target, label, instanceUrl: org.instanceUrl, ...result };
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** "14:30" today, else "Dec 14, 14:30". */
function formatDue(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
  if (date.toDateString() === now.toDateString()) return time;
  return `${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${time}`;
}

/** Icon, accessory text and colour for a row. */
export function caseLook(item: MyCase, now = Date.now()): { icon: Image.ImageLike; text: string; color?: Color } {
  const age = formatRelativeTime(item.createdDate, now, "") || "";
  const left = milestoneTimeLeft(item, now);
  switch (classifyCase(item, now)) {
    case "breached":
      return { icon: { source: Icon.SpeechBubbleImportant, tintColor: Color.Red }, text: "late", color: Color.Red };
    case "escalated":
      return {
        icon: { source: Icon.SpeechBubbleImportant, tintColor: Color.Orange },
        text: left !== undefined ? formatTimeLeft(left) : age,
        color: left !== undefined ? Color.Orange : undefined,
      };
    case "due-soon":
      return {
        icon: { source: Icon.SpeechBubble, tintColor: Color.Orange },
        text: formatTimeLeft(left ?? 0),
        color: Color.Orange,
      };
    default:
      return { icon: { source: Icon.SpeechBubble, tintColor: Color.SecondaryText }, text: age };
  }
}

export function caseTooltip(item: MyCase, now = Date.now()): string {
  const left = milestoneTimeLeft(item, now);
  const milestone =
    item.milestone &&
    (item.milestone.isViolated || (left !== undefined && left <= 0)
      ? `milestone missed (due ${formatDue(item.milestone.targetDate)})`
      : `milestone due ${formatDue(item.milestone.targetDate)}`);
  return [
    item.caseNumber && `Case ${item.caseNumber}`,
    item.isEscalated && "Escalated",
    item.priority && (isHighPriority(item) ? "High priority" : `${item.priority} priority`),
    item.status && `Status ${item.status}`,
    milestone,
  ]
    .filter(Boolean)
    .join(" · ");
}

interface ItemContext {
  target: string;
  instanceUrl: string;
  revalidate: () => void;
}

function confirmClose(item: MyCase, { target, revalidate }: ItemContext) {
  return () =>
    runWidgetAction("Couldn't close the case", async () => {
      const confirmed = await confirmAlert({
        title: `Close "${truncate(item.subject, TITLE_MAX)}"?`,
        message: `This sets Case ${item.caseNumber} to the org's closed status in Salesforce.`,
        icon: { source: Icon.CheckCircle, tintColor: Color.Green },
        primaryAction: { title: "Close Case" },
      });
      if (!confirmed) return;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Closing case…", message: item.caseNumber });
      await closeCase(target, item.id);
      toast.style = Toast.Style.Success;
      toast.title = "Case closed";
      revalidate();
    });
}

function CaseItem({ item, context }: { item: MyCase; context: ItemContext }) {
  const { target, instanceUrl } = context;
  const look = caseLook(item);
  const tooltip = caseTooltip(item);
  return (
    <Widget.List.Item
      id={`case-${item.id}`}
      icon={{ value: look.icon, tooltip }}
      title={truncate(item.subject, TITLE_MAX)}
      accessories={[{ text: look.color ? { value: look.text, color: look.color } : look.text, tooltip }]}
      actions={
        <ActionPanel>
          <Action
            title="Open Case"
            icon={Icon.Globe}
            onAction={() => runWidgetAction("Couldn't open case", () => openRecordInOrg(target, "Case", item.id))}
          />
          {item.caseNumber ? <Action.CopyToClipboard title="Copy Case Number" content={item.caseNumber} /> : null}
          {instanceUrl ? (
            <Action.CopyToClipboard title="Copy Link" content={`${instanceUrl}/lightning/r/Case/${item.id}/view`} />
          ) : null}
          {/* Changes go last, so the secondary action only reads. */}
          <ActionPanel.Section>
            <Action title="Close Case…" icon={Icon.CheckCircle} onAction={confirmClose(item, context)} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export default function MyCasesWidget() {
  const { org: preferredOrg } = getPreferenceValues<Preferences.Widgets.MyCases>();

  const { data, error, isLoading, revalidate } = useCachedPromise(loadMyCases, [preferredOrg], {
    onError: () => undefined,
  });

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
        <Widget.EmptyState title="My Cases" subtitle="Loading…" />
      </Widget.List>
    );
  }

  const { target, label, instanceUrl, cases, truncated } = data;
  const context: ItemContext = { target, instanceUrl, revalidate };
  // Nine rows fill a full card, so a "more" row takes the ninth place.
  const shown = cases.length > MAX_ITEMS ? cases.slice(0, MAX_ITEMS - 1) : cases;
  const moreCount = cases.length - shown.length;
  const openMyCases = () =>
    runWidgetAction("Couldn't open cases", () => openOrgToPage(target, "custom", MY_CASES_PATH));

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <Action title="Open My Cases" icon={Icon.List} onAction={openMyCases} />
          {shown.length > 0 ? (
            // Right-clicking a card that shows several rows opens this menu, not a row's, so each row
            // action is also offered here, one entry per case.
            <>
              <ActionPanel.Submenu title="Open Case" icon={Icon.Globe}>
                {shown.map((item) => (
                  <Action
                    key={item.id}
                    title={truncate(item.subject, TITLE_MAX)}
                    onAction={() =>
                      runWidgetAction("Couldn't open case", () => openRecordInOrg(target, "Case", item.id))
                    }
                  />
                ))}
              </ActionPanel.Submenu>
              <ActionPanel.Submenu title="Close Case" icon={Icon.CheckCircle}>
                {shown.map((item) => (
                  <Action
                    key={item.id}
                    title={truncate(item.subject, TITLE_MAX)}
                    onAction={confirmClose(item, context)}
                  />
                ))}
              </ActionPanel.Submenu>
            </>
          ) : null}
        </ActionPanel>
      }
    >
      {shown.map((item) => (
        <CaseItem key={item.id} item={item} context={context} />
      ))}
      {moreCount > 0 ? (
        <Widget.List.Item
          id="more-cases"
          icon={{ source: Icon.Ellipsis, tintColor: Color.SecondaryText }}
          title={`${moreCount}${truncated ? "+" : ""} more`}
          actions={
            <ActionPanel>
              <Action title="Open My Cases" icon={Icon.List} onAction={openMyCases} />
            </ActionPanel>
          }
        />
      ) : null}
      {cases.length === 0 ? (
        <Widget.List.Item
          id="no-cases"
          icon={{ value: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: `Nothing open in ${label}` }}
          title="No open cases"
          actions={
            <ActionPanel>
              <Action title="Open My Cases" icon={Icon.List} onAction={openMyCases} />
            </ActionPanel>
          }
        />
      ) : null}
      <Widget.EmptyState title="No open cases" subtitle={label} />
    </Widget.List>
  );
}
