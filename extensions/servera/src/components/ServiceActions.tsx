import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import { base, deployService, restart } from "../lib/api";
import { dashboardUrl, siteUrl, type ServiceRow } from "../lib/model";
import { act, shortcut } from "../lib/ui";
import { ServiceDeployments } from "./ServiceDeployments";
import { ServiceLogs } from "./ServiceLogs";

const waiting = (n: number) =>
  n === 0 ? "" : n === 1 ? " The change that waits goes with it." : ` The ${n} changes that wait go with it.`;

/** Where a service leads to. These come first in a panel: ⌘↵ runs its second action, which must change nothing. */
export function ServiceLinks({ service, reload }: { service: ServiceRow; reload: () => void }) {
  const [hostname] = service.hostnames;
  return (
    <>
      <ActionPanel.Section>
        {hostname && (
          <Action.OpenInBrowser
            title="Open Website"
            icon={Icon.Globe}
            url={siteUrl(base(), hostname)}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        )}
        <Action.Push
          title="Show Deployments"
          icon={Icon.List}
          shortcut={shortcut("d")}
          target={<ServiceDeployments service={service} reloadList={reload} />}
        />
        <Action.Push
          title="Show Logs"
          icon={Icon.Text}
          shortcut={shortcut("l")}
          target={<ServiceLogs service={service} />}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {hostname && (
          <Action.CopyToClipboard
            title="Copy Address"
            icon={Icon.Clipboard}
            content={siteUrl(base(), hostname)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        )}
        <Action.CopyToClipboard
          title="Copy Dashboard Link"
          icon={Icon.Clipboard}
          content={dashboardUrl(base(), { ...service, serviceId: service.id })}
          shortcut={shortcut("u", true)}
        />
      </ActionPanel.Section>
    </>
  );
}

/** What changes a service. Each asks first. */
export function ServiceChanges({ service, reload }: { service: ServiceRow; reload: () => void }) {
  const live = service.deployments.find((d) => d.status === "active");
  const where = `${service.projectName}, ${service.environmentName}`;
  return (
    <ActionPanel.Section>
      <Action
        title="Deploy"
        icon={Icon.Rocket}
        shortcut={shortcut("d", true)}
        onAction={() =>
          act({
            question: `Deploy ${service.name}?`,
            message: `Deploys the newest version of its source in ${where}.${waiting(service.changes)}`,
            button: "Deploy",
            doing: `Deploying ${service.name}`,
            done: `${service.name} is on its way`,
            run: () => deployService(service),
            reload,
          })
        }
      />
      {live && (
        <Action
          title="Restart"
          icon={Icon.RotateClockwise}
          shortcut={shortcut("r", true)}
          onAction={() =>
            act({
              question: `Restart ${service.name}?`,
              message: `Restarts its containers in ${where}, without building.`,
              button: "Restart",
              doing: `Restarting ${service.name}`,
              done: `Restarted ${service.name}`,
              run: () => restart(live.id),
              reload,
            })
          }
        />
      )}
    </ActionPanel.Section>
  );
}
