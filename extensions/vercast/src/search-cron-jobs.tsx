import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useEffect } from "react";
import { usePromise } from "@raycast/utils";
import { loadCronJobs, relativeRun } from "./cron/api";
import { FeatureActions, FeatureViewProps, ProjectFeatureCommand } from "./project-insights/command";
export default function CronJobsCommand() {
  return <ProjectFeatureCommand feature="cron-jobs">{(props) => <CronJobsView {...props} />}</ProjectFeatureCommand>;
}
function CronJobsView(props: FeatureViewProps) {
  const { selection } = props;
  const { data, isLoading, error, revalidate, mutate } = usePromise(loadCronJobs, [selection], {
    onError: () => {
      /* Display the API error below. */
    },
  });
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  const common = (
    <FeatureActions
      feature="cron-jobs"
      {...props}
      refresh={async () => {
        await mutate(loadCronJobs(selection, true));
      }}
    />
  );
  return (
    <List
      searchBarPlaceholder="Search Cron Jobs…"
      navigationTitle={`${selection.projectName} · Cron Jobs`}
      isLoading={isLoading}
      isShowingDetail
      actions={<ActionPanel>{common}</ActionPanel>}
    >
      <List.EmptyView
        title={error ? "Cron Jobs unavailable" : "No Cron Jobs configured"}
        description={error?.message ?? "Deploy cron definitions in vercel.json to list their planned execution times"}
      />
      {!error &&
        data?.jobs.map((job) => (
          <List.Item
            key={job.id}
            title={job.path}
            subtitle={job.schedule}
            icon={{
              source: job.error ? Icon.ExclamationMark : Icon.Clock,
              tintColor: job.error ? Color.Orange : data.disabled ? Color.SecondaryText : Color.Blue,
            }}
            accessories={[
              {
                text: job.error
                  ? "Invalid schedule"
                  : data.disabled
                    ? "Disabled"
                    : job.next
                      ? relativeRun(job.next)
                      : "—",
              },
            ]}
            detail={
              <List.Item.Detail
                markdown={`## ${job.path}\n\n${job.description}\n\n${job.error ?? (data.disabled ? "Cron Jobs are disabled for this project." : "Times are scheduled estimates, not execution records. Hobby jobs can run during the following hour.")}`}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Project" text={selection.projectName} />
                    <List.Item.Detail.Metadata.Label title="Host" text={job.host} />
                    <List.Item.Detail.Metadata.Label title="Schedule (UTC)" text={job.schedule} />
                    {job.next && (
                      <List.Item.Detail.Metadata.Label
                        title="Next Scheduled (Local)"
                        text={new Date(job.next).toLocaleString()}
                      />
                    )}
                    {job.next && (
                      <List.Item.Detail.Metadata.Label
                        title="Next Scheduled (UTC)"
                        text={new Date(job.next).toISOString()}
                      />
                    )}
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                {common}
                <Action.CopyToClipboard title="Copy Cron Expression" content={job.schedule} />
                <Action.CopyToClipboard title="Copy Path" content={job.path} />
                {job.next && (
                  <Action.CopyToClipboard title="Copy Next Scheduled Time" content={new Date(job.next).toISOString()} />
                )}
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}
