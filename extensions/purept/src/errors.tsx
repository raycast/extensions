import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  getPreferenceValues,
  open,
} from "@raycast/api";
import { useEffect, useState } from "react";
import {
  PurePTPreferences,
  RedactedErrorDiagnosisReport,
  buildDiagnosisMarkdown,
  runPurePTCLI,
} from "./purept-cli.js";
import { buildErrorsURL, buildOpenURL } from "./purept-url.js";
import { redactSensitiveText } from "./redactor.js";

export default function ErrorsCommand() {
  const prefs = getPreferenceValues<PurePTPreferences>();
  const [report, setReport] = useState<RedactedErrorDiagnosisReport | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  async function refresh() {
    setIsLoading(true);
    setError(null);
    try {
      const data = await runPurePTCLI<RedactedErrorDiagnosisReport>(
        "errors",
        [],
        {
          cliPath: prefs.cliPath,
          server: prefs.defaultServer,
        },
      );
      setReport(data);
    } catch (err) {
      setError(
        redactSensitiveText(err instanceof Error ? err.message : String(err)),
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const hasDiagnoses = Boolean(report && report.diagnoses.length > 0);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={hasDiagnoses}
      navigationTitle="PurePT Tracker Errors"
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Could Not Load Errors"
          description={error}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => void refresh()}
              />
              <Action
                title="Open PurePT"
                onAction={() => void open(buildOpenURL())}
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
                onAction={() => void refresh()}
              />
              <Action
                title="Open PurePT"
                onAction={() => void open(buildOpenURL())}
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
                  onAction={() => void open(buildErrorsURL())}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  onAction={() => void refresh()}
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
