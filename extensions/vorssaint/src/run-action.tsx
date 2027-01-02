import {
  Action,
  ActionPanel,
  closeMainWindow,
  Color,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import {
  ActionPlan,
  ACTIONS,
  planAction,
  VorssaintAction,
} from "./lib/actions";
import { rowUrl } from "./lib/deeplinks";
import { loadEnvironment } from "./lib/environment";
import { ErrorView } from "./lib/error-view";
import { showFailure } from "./lib/feedback";
import { featureTitle } from "./lib/features";
import { checkPlan, runPlan } from "./lib/run";
import { openVorssaint } from "./lib/setup";
import { formatShortcut } from "./lib/shortcuts";

interface PlannedAction {
  action: VorssaintAction;
  plan: ActionPlan;
}

const REASON_LABELS = {
  "feature-off": "Feature Not Installed",
  "shortcut-off": "Shortcut Off",
  "shortcut-cleared": "No Shortcut",
  "needs-links": "Needs Newer Vorssaint",
  "command-bar-off": "Command Bar Not Installed",
} as const;

async function run({ action, plan }: PlannedAction) {
  try {
    // Closing first hands the focus back to the app the tool acts on, so
    // whatever can be checked beforehand is checked while the toast still shows.
    await checkPlan(plan);
    await closeMainWindow();
    await runPlan(plan);
  } catch (error) {
    await showFailure(`Could Not Run ${action.title}`, error);
  }
}

async function openApp() {
  try {
    await openVorssaint();
  } catch (error) {
    await showFailure("Could Not Open Vorssaint", error);
  }
}

function accessories({ plan }: PlannedAction): List.Item.Accessory[] {
  switch (plan.channel) {
    case "link":
      return [{ icon: Icon.Link, tooltip: "Runs through a vorssaint:// link" }];
    case "shortcut":
      return [
        {
          tag: formatShortcut(plan.shortcut),
          tooltip: "Runs by pressing the shortcut set in Vorssaint",
        },
      ];
    case "unavailable":
      return [
        {
          tag: {
            value: REASON_LABELS[plan.reason],
            color: Color.SecondaryText,
          },
          tooltip: plan.hint,
        },
      ];
  }
}

function ActionItem({
  item,
  deepLinks,
  onRefresh,
}: {
  item: PlannedAction;
  deepLinks: boolean;
  onRefresh: () => void;
}) {
  const { action, plan } = item;
  const ready = plan.channel !== "unavailable";
  return (
    <List.Item
      title={action.title}
      subtitle={featureTitle(action.feature)}
      icon={
        ready
          ? { source: Icon.Play, tintColor: Color.Green }
          : { source: Icon.MinusCircle, tintColor: Color.SecondaryText }
      }
      accessories={accessories(item)}
      actions={
        <ActionPanel>
          {ready ? (
            <Action
              title="Run Action"
              icon={Icon.Play}
              onAction={() => run(item)}
            />
          ) : (
            <Action
              title="Show How to Enable"
              icon={Icon.QuestionMarkCircle}
              onAction={() =>
                showToast({
                  style: Toast.Style.Failure,
                  title: `${action.title} Is Not Available`,
                  message: plan.hint,
                })
              }
            />
          )}
          <Action
            title="Open Vorssaint"
            icon={Icon.AppWindow}
            onAction={openApp}
          />
          {deepLinks && action.rowId && (
            <Action.CopyToClipboard
              title="Copy Deep Link"
              icon={Icon.Clipboard}
              content={rowUrl(action.rowId)}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          )}
          <Action
            title="Reload Actions"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
        </ActionPanel>
      }
    />
  );
}

export default function RunAction() {
  const { data, error, isLoading, revalidate } = usePromise(loadEnvironment);

  const planned: PlannedAction[] = data
    ? ACTIONS.map((action) => ({ action, plan: planAction(action, data) }))
    : [];
  const ready = planned.filter(({ plan }) => plan.channel !== "unavailable");
  const unavailable = planned.filter(
    ({ plan }) => plan.channel === "unavailable",
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Vorssaint actions">
      {error ? (
        <ErrorView error={error} onRetry={revalidate} />
      ) : (
        !isLoading && (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="No Matching Actions"
            description="Try a different search."
          />
        )
      )}
      <List.Section title="Ready">
        {ready.map((item) => (
          <ActionItem
            key={item.action.id}
            item={item}
            deepLinks={data?.deepLinks ?? false}
            onRefresh={revalidate}
          />
        ))}
      </List.Section>
      <List.Section title="Not Available">
        {unavailable.map((item) => (
          <ActionItem
            key={item.action.id}
            item={item}
            deepLinks={data?.deepLinks ?? false}
            onRefresh={revalidate}
          />
        ))}
      </List.Section>
    </List>
  );
}
