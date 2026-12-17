import { Action, ActionPanel, Color, Icon, type Image, Keyboard, List } from "@raycast/api";
import { REX_ICON } from "./lib/icons";
import { usePromise } from "@raycast/utils";
import {
  type CheckFix,
  type CheckSection,
  type CheckStatus,
  type DoctorCheck,
  type DoctorReport,
  formatReport,
  runDoctor,
} from "./lib/doctor";
import {
  DownloadRexAction,
  REX_APP_STORE_URL,
  REX_BREW_INSTALL_COMMAND,
  REX_INSTALL_DOCS_URL,
  SetCliPathAction,
} from "./lib/setup";

const STATUS_ICONS: Record<CheckStatus, Image.ImageLike> = {
  pass: { source: Icon.CheckCircle, tintColor: Color.Green },
  warn: { source: Icon.Warning, tintColor: Color.Orange },
  fail: { source: Icon.XMarkCircle, tintColor: Color.Red },
  skip: { source: Icon.Circle, tintColor: Color.SecondaryText },
};

const SECTIONS: CheckSection[] = ["Install", "Connection", "Remote Hosts"];

function accessories(check: DoctorCheck): List.Item.Accessory[] {
  if (check.status === "pass") {
    return [
      ...(check.source ? [{ text: check.source }] : []),
      ...(check.version ? [{ tag: check.version, tooltip: check.versionDetail }] : []),
    ];
  }

  // The hint takes the subtitle, so the short result moves to the right.
  return check.hint ? [{ text: check.result }] : [];
}

export default function Doctor() {
  const { data, isLoading, revalidate } = usePromise(runDoctor);

  const fixActions = (fix: CheckFix, report: DoctorReport) => {
    switch (fix) {
      case "install":
        return (
          <>
            <DownloadRexAction />
            <Action.CopyToClipboard title="Copy Brew Install Command" content={REX_BREW_INSTALL_COMMAND} />
            <Action.OpenInBrowser title="Open in App Store" icon={Icon.AppWindowGrid3x3} url={REX_APP_STORE_URL} />
          </>
        );
      case "open-rex":
        return report.appPath ? <Action.Open title="Open Rex" icon={REX_ICON} target={report.appPath} /> : null;
      case "preferences":
        return <SetCliPathAction />;
    }
  };

  const rowActions = (check: DoctorCheck, report: DoctorReport) => (
    <ActionPanel>
      {check.fix && check.status !== "pass" && fixActions(check.fix, report)}
      {check.path && (
        <>
          <Action.ShowInFinder path={check.path} />
          <Action.CopyToClipboard title="Copy Path" content={check.path} />
        </>
      )}
      <ActionPanel.Section>
        <Action
          title="Run Checks Again"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
        <Action.CopyToClipboard
          title="Copy Report"
          content={formatReport(report)}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {check.fix !== "preferences" && <SetCliPathAction />}
        <Action.OpenInBrowser title="Open Installation Docs" icon={Icon.Book} url={REX_INSTALL_DOCS_URL} />
      </ActionPanel.Section>
    </ActionPanel>
  );

  return (
    <List isLoading={isLoading} navigationTitle="Rex Doctor" searchBarPlaceholder="Search checks...">
      {data &&
        SECTIONS.map((section) => (
          <List.Section key={section} title={section}>
            {data.checks
              .filter((check) => check.section === section)
              .map((check) => (
                <List.Item
                  key={`${check.section}:${check.title}`}
                  icon={STATUS_ICONS[check.status]}
                  title={check.title}
                  subtitle={check.status === "pass" ? (check.path ?? check.result) : (check.hint ?? check.result)}
                  accessories={accessories(check)}
                  actions={rowActions(check, data)}
                />
              ))}
          </List.Section>
        ))}
    </List>
  );
}
