import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { riskColors } from "../components/risk";
import { useStoredAudit } from "../components/use-stored-audit";
import { risk, RISK_LEVELS } from "../lib/rules/evaluate";

export default function ExtensionRisk() {
  const audit = useStoredAudit();
  const levels = Object.values(audit.state?.latest ?? {})
    .flatMap((profile) => profile.extensions)
    .map((extension) => risk(extension).overall);
  return (
    <Widget.Stats
      isLoading={audit.isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Browser Extensions"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "browser-extensions", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={audit.reload} />
        </ActionPanel>
      }
    >
      {levels.length > 0 &&
        RISK_LEVELS.map((level) => {
          const count = levels.filter((value) => value === level).length;
          return (
            <Widget.Stats.Item
              key={level}
              id={level}
              title={level === "None" ? "No Findings" : `${level} Risk`}
              value={String(count)}
              fraction={count / levels.length}
              color={riskColors[level]}
              tooltip={`${count} of ${levels.length} extensions`}
            />
          );
        })}
      <Widget.EmptyState {...(audit.empty ?? { title: "No extensions found" })} />
    </Widget.Stats>
  );
}
