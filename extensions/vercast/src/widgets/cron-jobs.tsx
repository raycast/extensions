import { Color, Icon, Widget } from "@raycast/api";
import { loadCronJobs, relativeRun } from "../cron/api";
import { useProjectWidget, WidgetActions } from "../project-insights/widget";
export default function CronJobsWidget() {
  const { result, selection, message, isLoading, revalidate } = useProjectWidget("cron-jobs", loadCronJobs);
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={<WidgetActions feature="cron-jobs" selection={selection} refresh={revalidate} />}
    >
      <Widget.EmptyState
        title={message ? "Cron Jobs unavailable" : selection ? "No Cron Jobs configured" : "Choose a Cron Project"}
        subtitle={message ?? "Open the command to select a project and inspect planned schedules"}
      />
      {result?.jobs.slice(0, 12).map((job) => (
        <Widget.List.Item
          key={job.id}
          id={job.id}
          title={job.path}
          subtitle={`${selection?.projectName} · ${job.schedule}`}
          icon={{
            source: job.error ? Icon.ExclamationMark : Icon.Clock,
            tintColor: job.error ? Color.Orange : result.disabled ? Color.SecondaryText : Color.Blue,
          }}
          accessories={[
            {
              text: job.error ? "Invalid" : result.disabled ? "Disabled" : job.next ? relativeRun(job.next) : "—",
              tooltip:
                job.error ??
                (job.next
                  ? `Next scheduled (not actual execution): ${new Date(job.next).toLocaleString()}. Hobby timing may vary by up to 59 minutes.`
                  : "Cron Jobs are disabled"),
            },
          ]}
        />
      ))}
    </Widget.List>
  );
}
