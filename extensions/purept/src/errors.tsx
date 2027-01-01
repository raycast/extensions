import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  getPreferenceValues,
  open,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  RedactedErrorDiagnosisReport,
  buildDiagnosisMarkdown,
  runPurePTCLI,
} from "./purept-cli.js";
import { buildErrorsURL, buildOpenURL } from "./purept-url.js";
import { redactSensitiveText } from "./redactor.js";

export default function ErrorsCommand() {
  const prefs = getPreferenceValues<Preferences>();
  const {
    data: report,
    error,
    isLoading,
    revalidate,
  } = usePromise(
    async (cliPath?: string, server?: string) =>
      runPurePTCLI<RedactedErrorDiagnosisReport>("errors", [], {
        cliPath,
        server,
      }),
    [prefs.cliPath, prefs.defaultServer],
  );

  async function openPurePT(url: string) {
    try {
      await open(url);
    } catch (err) {
      await showFailureToast(
        new Error(
          redactSensitiveText(err instanceof Error ? err.message : String(err)),
        ),
        { title: "Could not open PurePT" },
      );
    }
  }

  const errorMessage = error
    ? redactSensitiveText(
        error instanceof Error ? error.message : String(error),
      )
    : null;
  const hasDiagnoses = Boolean(report && report.diagnoses.length > 0);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={hasDiagnoses}
      searchBarPlaceholder="Filter errored torrents..."
    >
      {errorMessage ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Could Not Load Errors"
          description={errorMessage}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => void revalidate()}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
              <Action
                title="Open PurePT"
                icon={Icon.AppWindow}
                onAction={() => openPurePT(buildOpenURL())}
              />
            </ActionPanel>
          }
        />
      ) : report && report.diagnoses.length === 0 ? (
        <List.EmptyView
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          title="No Errored Torrents"
          description={`All torrents on ${report.serverName} are healthy.`}
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={() => void revalidate()}
              />
              <Action
                title="Open PurePT"
                icon={Icon.AppWindow}
                onAction={() => openPurePT(buildOpenURL())}
              />
            </ActionPanel>
          }
        />
      ) : (
        report?.diagnoses.map((item) => (
          <List.Item
            key={item.torrentID}
            icon={{ source: Icon.Warning, tintColor: Color.Red }}
            title={item.torrentName}
            subtitle={item.title ?? item.redactedErrorMessage}
            detail={
              <List.Item.Detail
                markdown={buildDiagnosisMarkdown(item)}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title="Server"
                      text={report.serverName}
                    />
                    {item.category ? (
                      <List.Item.Detail.Metadata.Label
                        title="Category"
                        text={item.category}
                      />
                    ) : null}
                    {item.trackerHosts.length > 0 ? (
                      <List.Item.Detail.Metadata.Label
                        title="Trackers"
                        text={item.trackerHosts.join(", ")}
                      />
                    ) : null}
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action
                  title="Open Errors in PurePT"
                  icon={Icon.ExclamationMark}
                  onAction={() => openPurePT(buildErrorsURL())}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  onAction={() => void revalidate()}
                />
                <Action.CopyToClipboard
                  title="Copy Redacted Error"
                  content={item.redactedErrorMessage}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
