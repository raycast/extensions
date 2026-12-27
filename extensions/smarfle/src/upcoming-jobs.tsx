import { Icon, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import {
  API,
  Account,
  Job,
  ListResponse,
  authHeaders,
  businessDay,
  formatDay,
  listUrl,
  mapList,
  parseResponse,
  useCustomerNames,
} from "./lib/smarfle";
import { ErrorView, JobItem } from "./lib/views";

export default function Command() {
  const account = useFetch<Account>(`${API}/me`, { headers: authHeaders(), parseResponse });
  const tz = account.data?.business.timezone;
  const from = businessDay(tz, 0);
  const to = businessDay(tz, 14);
  const jobs = useFetch(listUrl("/jobs", { scheduled_from: from, scheduled_to: to }), {
    headers: authHeaders(),
    parseResponse,
    mapResult: (r: ListResponse<Job>) => mapList(r),
    keepPreviousData: true,
    initialData: [] as Job[],
    execute: !account.isLoading,
  });
  const live = jobs.data.filter((j) => j.status !== "canceled");
  const names = useCustomerNames(live.map((j) => j.customer_id));

  const error = account.error ?? jobs.error;
  const isLoading = account.isLoading || jobs.isLoading;
  const retry = () => {
    account.revalidate();
    jobs.revalidate();
  };

  const byDay = new Map<string, Job[]>();
  for (const job of [...live].sort((a, b) =>
    `${a.scheduled_date ?? ""} ${a.scheduled_time ?? "99"}`.localeCompare(
      `${b.scheduled_date ?? ""} ${b.scheduled_time ?? "99"}`,
    ),
  )) {
    const day = job.scheduled_date ?? "";
    byDay.set(day, [...(byDay.get(day) ?? []), job]);
  }

  return (
    <List
      isLoading={isLoading}
      pagination={error ? undefined : jobs.pagination}
      searchBarPlaceholder="Filter jobs by title, customer or address"
    >
      {error ? (
        <ErrorView error={error} onRetry={retry} />
      ) : (
        !isLoading && <List.EmptyView icon={Icon.Calendar} title="No jobs in the next 14 days" />
      )}
      {(error ? [] : [...byDay.entries()]).map(([day, list]) => (
        <List.Section
          key={day}
          title={day === from ? `Today, ${formatDay(day)}` : formatDay(day)}
          subtitle={`${list.length} ${list.length === 1 ? "job" : "jobs"}`}
        >
          {list.map((job) => (
            <JobItem key={job.id} job={job} customer={job.customer_id ? names.data?.[job.customer_id] : undefined} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
