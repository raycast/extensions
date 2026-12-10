/**
 * Harness self-test, not part of the extension: renders the widget template named by the `template` preference
 * (charts, gauges, dial, tiles, rows, status, timer, empty) with static data, to check the card renderer.
 * `npm run preview -- widget:preview/examples/templates.tsx --pref template=charts`
 */
import { Color, Icon, Widget, getPreferenceValues } from "@raycast/api";

const days = [1200, 1850, 900, 2400, 3100, 2800, 3600, null, 2900, 4100, 3900, 4400];

export default function Templates() {
  const { template = "charts" } = getPreferenceValues<{ template?: string }>();
  switch (template) {
    case "gauges":
    case "dial":
      return (
        <Widget.Gauges isLoading={false} variant={template === "dial" ? "dial" : "ring"}>
          <Widget.Gauges.Item
            title="Disputes answered"
            value="3 / 4"
            fraction={0.75}
            color={Color.Green}
            icon={Icon.CheckCircle}
          />
          <Widget.Gauges.Item title="Payout progress" subtitle="arrives tomorrow" fraction={0.4} color={Color.Blue} />
          <Widget.Gauges.Item
            title="Failed rate"
            value="4%"
            fraction={0.04}
            color={Color.Red}
            isStale
            tooltip="2h old"
          />
        </Widget.Gauges>
      );
    case "tiles":
    case "rows":
      return (
        <Widget.List isLoading={false} layout={template}>
          <Widget.List.Item
            id="dp1"
            title="$899.00 · Fraudulent"
            subtitle={{ value: "Due in 4d", color: Color.Orange }}
            icon={Icon.ExclamationMark}
            accessories={[{ text: "Acme Corp" }]}
          />
          <Widget.List.Item
            id="dp2"
            title="CHF 1,250.00 · Not received"
            subtitle={{ value: "Due in 1d", color: Color.Red }}
            icon={Icon.ExclamationMark}
          />
          <Widget.List.Item
            id="po1"
            title="€3,200.00 payout failed"
            subtitle="account_closed"
            icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
          />
        </Widget.List>
      );
    case "status":
      return (
        <Widget.Status
          isLoading={false}
          title="All payouts on schedule"
          subtitle="Checked 2 min ago · Acme GmbH (Live)"
        />
      );
    case "timer":
      return (
        <Widget.Timer
          isLoading={false}
          title="Dispute evidence due"
          subtitle="dp_RkChfProduct02"
          endsAt={Date.now() + 5400_000}
          duration={86400_000}
          color={Color.Orange}
        />
      );
    case "empty":
      return (
        <Widget.Charts isLoading={false}>
          <Widget.EmptyState title="No Live key for Side Project" subtitle="Add one in Manage Stripe Accounts" />
        </Widget.Charts>
      );
    default:
      return (
        <Widget.Charts isLoading={false}>
          <Widget.Charts.Item
            id="usd"
            title="Gross volume (USD)"
            points={days}
            color={Color.Green}
            accessories={[{ text: "$44.0k" }, { text: { value: "+12%", color: Color.Green } }]}
            referenceLine={2500}
          />
          <Widget.Charts.Item
            id="chf"
            title="Gross volume (CHF)"
            points={days.map((d) => (d === null ? null : d * 0.4))}
            color={Color.Blue}
            accessories={[{ text: "CHF 17.6k" }]}
          />
          <Widget.Charts.Item
            id="eur"
            title="Refunds (EUR)"
            points={[3, 1, 0, 2, 5, 1]}
            accessories={[{ text: "12" }]}
          />
        </Widget.Charts>
      );
  }
}
