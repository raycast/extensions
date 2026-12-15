import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  openCommandPreferences,
  LaunchType,
  Widget,
} from '@raycast/api';
import { DeploymentResult, loadRecentDeployments } from '../recent-deployments';
import type Service from '../service';
import type { DeploymentStatus } from '../service';
import {
  getDeploymentStatusIcon,
  getDeploymentUrl,
  getWorkerUrl,
} from '../utils';
import {
  formatRelativeTime,
  useCloudflareWidgetData,
  widgetEmptyState,
} from '../widget-utils';

const STATUS_COLORS: Record<DeploymentStatus, Color> = {
  active: Color.Blue,
  success: Color.Green,
  failure: Color.Red,
  unknown: Color.SecondaryText,
};

function deploymentItem(result: DeploymentResult) {
  if (result.product === 'pages') {
    const { accountId, projectName, deployment } = result;
    return {
      id: `pages-${accountId}-${deployment.id}`,
      title: projectName,
      subtitle: deployment.trigger.branch ?? deployment.environment,
      detail: deployment.commit.message,
      icon: {
        source: getDeploymentStatusIcon(deployment.status),
        tintColor: STATUS_COLORS[deployment.status],
      },
      tooltip: `Pages deployment: ${deployment.status}`,
      url: getDeploymentUrl(accountId, projectName, deployment.id),
      liveUrl: deployment.url,
    };
  }
  const { accountId, workerName, deployment } = result;
  return {
    id: `workers-${accountId}-${deployment.id}`,
    title: workerName,
    subtitle: 'Worker',
    detail: deployment.message,
    icon: { source: Icon.Code, tintColor: Color.Orange },
    tooltip: 'Worker deployment',
    url: getWorkerUrl(accountId, workerName),
    liveUrl: undefined,
  };
}

type Products = Preferences.Widgets.RecentDeployments['products'];

async function loadDeployments(
  service: Service,
  products: Products,
): Promise<DeploymentResult[]> {
  // The newest deployment of each project, so one busy project doesn't fill
  // the card.
  const projects = new Set<string>();
  return (await loadRecentDeployments(service))
    .filter((result) => products === 'all' || result.product === products)
    .filter((result) => {
      const project = `${result.product}-${result.accountId}-${
        result.product === 'pages' ? result.projectName : result.workerName
      }`;
      if (projects.has(project)) return false;
      projects.add(project);
      return true;
    })
    .slice(0, 12);
}

const EMPTY_SUBTITLES: Record<Products, string> = {
  all: 'Pages and Workers deployments appear here',
  pages: 'Pages deployments appear here',
  workers: 'Workers deployments appear here',
};

export default function RecentDeployments() {
  const { products = 'all' } =
    getPreferenceValues<Preferences.Widgets.RecentDeployments>();
  const state = useCloudflareWidgetData(loadDeployments, [products]);
  const configure = (
    <Action
      title="Choose Products"
      icon={Icon.Gear}
      onAction={openCommandPreferences}
    />
  );
  const viewDeployments = (
    <Action
      title="View Deployments"
      icon={Icon.Upload}
      onAction={() =>
        launchCommand({
          name: 'view-deployments',
          type: LaunchType.UserInitiated,
        })
      }
    />
  );

  return (
    <Widget.List
      isLoading={state.isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {state.isSignedOut && state.signInAction}
          {viewDeployments}
          {configure}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        {...widgetEmptyState(state, {
          title: 'No deployments yet',
          subtitle: EMPTY_SUBTITLES[products],
        })}
      />
      {(state.value ?? []).map((result) => {
        const item = deploymentItem(result);
        const createdOn = new Date(result.deployment.createdOn);
        return (
          <Widget.List.Item
            key={item.id}
            id={item.id}
            icon={{ value: item.icon, tooltip: item.tooltip }}
            title={item.title}
            subtitle={item.subtitle}
            accessories={[
              {
                text: formatRelativeTime(createdOn),
                tooltip: [item.detail, createdOn.toLocaleString()]
                  .filter(Boolean)
                  .join(' · '),
              },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open on Cloudflare"
                  url={item.url}
                />
                {item.liveUrl && (
                  <Action.OpenInBrowser
                    title="Open Deployment"
                    url={item.liveUrl}
                  />
                )}
                {viewDeployments}
                {configure}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
