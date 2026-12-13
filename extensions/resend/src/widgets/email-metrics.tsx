import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import type { EmailMetric, EmailMetricsTotals } from "resend";
import { getWidgetResend, signInToResend } from "../lib/oauth";
import { formatCount, metricRangeDates, rateStat, type MetricRange } from "../lib/widgets";

const METRICS: EmailMetric[] = ["sent", "delivery_rate", "open_rate", "click_rate", "bounce_rate", "complaint_rate"];

const RATES: { title: string; metric: EmailMetric; color: Color }[] = [
  { title: "Delivered", metric: "delivery_rate", color: Color.Green },
  { title: "Opened", metric: "open_rate", color: Color.Blue },
  { title: "Clicked", metric: "click_rate", color: Color.Purple },
  { title: "Bounced", metric: "bounce_rate", color: Color.Orange },
  { title: "Complained", metric: "complaint_rate", color: Color.Red },
];

async function loadMetrics(range: MetricRange): Promise<EmailMetricsTotals | null> {
  const resend = await getWidgetResend();
  if (!resend) return null;
  const response = await resend.emails.metrics({ ...metricRangeDates(range), metrics: METRICS });
  if (response.error) throw new Error(response.error.message);
  return response.data.totals;
}

export default function EmailMetrics() {
  const { range = "7d" } = getPreferenceValues<Preferences.Widgets.EmailMetrics>();
  const {
    data: totals,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(loadMetrics, [range as MetricRange], {
    onError: () => {},
  });

  const reload = <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />;

  if (error) {
    return (
      <Widget.Stats isLoading={isLoading} actions={<ActionPanel>{reload}</ActionPanel>}>
        <Widget.EmptyState title="Could Not Load Metrics" subtitle={error.message} />
      </Widget.Stats>
    );
  }

  if (totals === null) {
    return (
      <Widget.Stats
        isLoading={isLoading}
        actions={
          <ActionPanel>
            <Action
              title="Sign In to Resend"
              icon={Icon.Person}
              onAction={async () => {
                await signInToResend();
                revalidate();
              }}
            />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Sign In to Resend" subtitle="Connect your account to see email metrics." />
      </Widget.Stats>
    );
  }

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Metrics in Resend" url="https://resend.com/metrics" />
          {reload}
        </ActionPanel>
      }
    >
      {totals && (
        <Widget.Stats.Item
          title="Sent"
          value={formatCount(totals.sent)}
          tooltip={totals.sent === undefined ? undefined : `${totals.sent.toLocaleString()} emails sent`}
        />
      )}
      {totals &&
        RATES.map(({ title, metric, color }) => (
          <Widget.Stats.Item key={metric} title={title} color={color} {...rateStat(totals, metric)} />
        ))}
      <Widget.EmptyState title="No Metrics Yet" subtitle="Send email to see delivery and engagement." />
    </Widget.Stats>
  );
}
