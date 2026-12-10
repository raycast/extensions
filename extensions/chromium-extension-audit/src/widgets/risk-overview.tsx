import { Action, ActionPanel, showToast, Toast, Widget } from "@raycast/api";
import { useFetch } from "@raycast/utils";

type Overview = { highRiskPercent: number; scannedProfiles: number; history: (number | undefined)[] };

export default function RiskOverview() {
  const { data, isLoading } = useFetch<Overview>("https://example.com/api/risk-overview", {
    onError: (error) => {
      showToast({ style: Toast.Style.Failure, title: "Risk overview failed", message: error.message });
    },
  });

  return (
    <Widget.Gauges isLoading={false}>
      <Widget.Gauges.Item
        title="High Risk"
        fraction={data?.highRiskPercent}
        actions={
          <ActionPanel>
            <Action.SubmitForm title="Rescan" onSubmit={() => {}} />
          </ActionPanel>
        }
      />
      <Widget.Gauges.Item title="Profiles" value={String(data?.scannedProfiles ?? 0)} fraction={isLoading ? NaN : 1} />
    </Widget.Gauges>
  );
}
