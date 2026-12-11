import { Action, ActionPanel, Icon, launchCommand, LaunchType } from "@raycast/api";
import { OpenLancettaAction } from "./actions";
import { QuotaEmpty } from "./gauges";
import { TROUBLESHOOTING_URL } from "./lancetta";
import { DOWNLOAD_URL } from "./snapshot";

/** Open Lancetta first; on a failed read, what fixes it first: getting the app, or Troubleshooting. */
export function QuotaActions(props: { fix: QuotaEmpty["fix"] }) {
  const troubleshooting = (
    <Action.OpenInBrowser title="Open Troubleshooting" icon={Icon.QuestionMarkCircle} url={TROUBLESHOOTING_URL} />
  );
  const showQuota = (
    <Action
      title="Show Quota"
      icon={Icon.Gauge}
      onAction={() => launchCommand({ name: "show-quota", type: LaunchType.UserInitiated })}
    />
  );
  if (props.fix === "download") {
    return (
      <ActionPanel>
        <Action.OpenInBrowser title="Download Lancetta" icon={Icon.Download} url={DOWNLOAD_URL} />
        {troubleshooting}
      </ActionPanel>
    );
  }
  if (props.fix === "troubleshoot") {
    return (
      <ActionPanel>
        {troubleshooting}
        <OpenLancettaAction />
        {showQuota}
      </ActionPanel>
    );
  }
  return (
    <ActionPanel>
      <OpenLancettaAction />
      {showQuota}
      {troubleshooting}
    </ActionPanel>
  );
}
