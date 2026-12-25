import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { base, cancelDeployment, redeploy } from "../lib/api";
import { dashboardUrl, deploymentWord, isInProgress, type DeploymentRow, type ServiceRow } from "../lib/model";
import { act, ReloadAction, shortcut, toneColor } from "../lib/ui";
import { ServiceChanges, ServiceLinks } from "./ServiceActions";

/** One deployment. In a list of many services it is named after its service. */
export function DeploymentItem({
  service,
  deployment,
  named,
  reload,
}: {
  service: ServiceRow;
  deployment: DeploymentRow;
  named?: boolean;
  reload: () => void;
}) {
  const word = deploymentWord(deployment.status);
  const inProgress = isInProgress(deployment.status);
  const accessories: List.Item.Accessory[] = [
    ...(deployment.branch ? [{ icon: Icon.Tree, text: deployment.branch }] : []),
    ...(named ? [{ text: `${service.projectName} · ${service.environmentName}` }] : []),
    { tag: { value: word.label, color: toneColor[word.tone] }, tooltip: deployment.detail || undefined },
    { date: new Date(deployment.createdAt), tooltip: new Date(deployment.createdAt).toLocaleString() },
  ];
  return (
    <List.Item
      id={deployment.id}
      icon={{ source: inProgress ? Icon.CircleProgress50 : Icon.CircleFilled, tintColor: toneColor[word.tone] }}
      title={named ? service.name : deployment.title}
      subtitle={named ? deployment.title : deployment.commit}
      keywords={[service.projectName, service.environmentName, word.label, deployment.branch, deployment.commit].filter(
        Boolean,
      )}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open in Servera"
            icon={Icon.Globe}
            url={dashboardUrl(base(), { ...service, serviceId: service.id, deployment: deployment.id })}
          />
          <ServiceLinks service={service} reload={reload} />
          <ActionPanel.Section>
            {inProgress ? (
              <Action
                title="Cancel Deployment"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() =>
                  act({
                    question: `Cancel this deployment of ${service.name}?`,
                    message: "What runs now keeps running.",
                    button: "Cancel Deployment",
                    destructive: true,
                    doing: "Canceling",
                    done: "Canceled",
                    run: () => cancelDeployment(deployment.id, isInProgress),
                    reload,
                  })
                }
              />
            ) : (
              <Action
                title="Redeploy"
                icon={Icon.Repeat}
                shortcut={shortcut("e", true)}
                onAction={() =>
                  act({
                    question: `Redeploy ${service.name}?`,
                    message: `Deploys "${deployment.title}" again in ${service.projectName}, ${service.environmentName}.`,
                    button: "Redeploy",
                    doing: `Redeploying ${service.name}`,
                    done: `${service.name} is on its way`,
                    run: () => redeploy(deployment.id),
                    reload,
                  })
                }
              />
            )}
          </ActionPanel.Section>
          <ServiceChanges service={service} reload={reload} />
          <ReloadAction reload={reload} />
        </ActionPanel>
      }
    />
  );
}
