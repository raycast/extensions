import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Image,
  Keyboard,
  LaunchProps,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { useState } from "react";
import {
  API_BASE,
  API_KEYS_URL,
  Job,
  JobDetail,
  SearchResponse,
  WorklittleError,
  authHeaders,
  jobLocation,
  label,
  parseResponse,
} from "./api";

const PAGE_SIZE = 20;

type Workplace = "any" | "remote" | "hybrid" | "on_site";

export default function SearchJobs(props: LaunchProps<{ arguments: Arguments.SearchJobs }>) {
  const location = props.arguments.location?.trim() ?? "";
  const [query, setQuery] = useState("");
  const [workplace, setWorkplace] = useState<Workplace>("any");

  const { isLoading, data, error, pagination } = useFetch(
    (options) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (query.trim()) params.set("q", query.trim());
      if (location) params.set("location", location);
      if (workplace !== "any") params.set("workplace_type", workplace);
      if (options.cursor) params.set("cursor", options.cursor);
      return `${API_BASE}/jobs?${params.toString()}`;
    },
    {
      headers: authHeaders(),
      parseResponse: (response) => parseResponse<SearchResponse>(response),
      mapResult(result: SearchResponse) {
        return {
          data: result.data ?? [],
          hasMore: Boolean(result.meta?.next_cursor),
          cursor: result.meta?.next_cursor ?? undefined,
        };
      },
      keepPreviousData: true,
      initialData: [] as Job[],
      failureToastOptions: { title: "Could not search jobs" },
    },
  );

  const unauthorized = error instanceof WorklittleError && error.status === 401;

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      throttle
      pagination={pagination}
      searchBarPlaceholder={location ? `Search jobs in ${location}` : "Search jobs by title or company"}
      searchBarAccessory={
        <List.Dropdown tooltip="Workplace" storeValue onChange={(value) => setWorkplace(value as Workplace)}>
          <List.Dropdown.Item title="Any Workplace" value="any" />
          <List.Dropdown.Item title="Remote" value="remote" />
          <List.Dropdown.Item title="Hybrid" value="hybrid" />
          <List.Dropdown.Item title="On-site" value="on_site" />
        </List.Dropdown>
      }
    >
      {unauthorized ? (
        <List.EmptyView
          icon={Icon.Key}
          title="Add your Worklittle API key"
          description="Create a key in Worklittle, then paste it in the extension preferences."
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action.OpenInBrowser title="Create API Key" url={API_KEYS_URL} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={error ? "Search failed" : "No jobs found"}
          description={error ? error.message : "Try a different title, company or location."}
        />
      )}
      {(data ?? []).map((job) => (
        <JobItem key={job.id} job={job} />
      ))}
    </List>
  );
}

function JobItem({ job }: { job: Job }) {
  const accessories: List.Item.Accessory[] = [];
  const where = jobLocation(job);
  if (job.salary?.display) accessories.push({ text: job.salary.display, tooltip: "Listed pay" });
  if (where) accessories.push({ text: where, icon: Icon.Pin, tooltip: job.locations?.join("\n") || where });
  const posted = new Date(job.posted_at);
  if (!Number.isNaN(posted.getTime())) accessories.push({ date: posted, tooltip: `Posted ${posted.toLocaleString()}` });

  return (
    <List.Item
      title={job.title}
      subtitle={job.company?.name}
      icon={job.company?.logo_url ? { source: job.company.logo_url, mask: Image.Mask.RoundedRectangle } : Icon.Building}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Job Posting" url={job.apply_url} />
          <Action.Push title="Show Details" icon={Icon.Sidebar} target={<JobDetailView job={job} />} />
          <Action.CopyToClipboard title="Copy Link" content={job.apply_url} shortcut={Keyboard.Shortcut.Common.Copy} />
          <Action.CopyToClipboard
            title="Copy Job ID"
            content={job.id}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "i" },
              Windows: { modifiers: ["ctrl", "shift"], key: "i" },
            }}
          />
        </ActionPanel>
      }
    />
  );
}

function JobDetailView({ job }: { job: Job }) {
  const { isLoading, data } = useFetch<JobDetail>(`${API_BASE}/jobs/${encodeURIComponent(job.id)}`, {
    headers: authHeaders(),
    parseResponse: (response) => parseResponse<JobDetail>(response),
    failureToastOptions: { title: "Could not load job details" },
  });
  const full = data ?? job;
  const detail = data as JobDetail | undefined;
  const body = detail?.description_text?.trim() || detail?.job_summary?.trim() || "";
  const markdown = `# ${full.title}\n\n**${full.company?.name ?? ""}**\n\n${body || (isLoading ? "" : "No description available.")}`;

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={full.company?.name ?? "Job"}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          {full.company?.name ? <Detail.Metadata.Label title="Company" text={full.company.name} /> : null}
          {full.locations?.length ? (
            <Detail.Metadata.TagList title="Locations">
              {full.locations.slice(0, 8).map((loc) => (
                <Detail.Metadata.TagList.Item key={loc} text={loc} />
              ))}
            </Detail.Metadata.TagList>
          ) : null}
          {full.salary?.display ? <Detail.Metadata.Label title="Pay" text={full.salary.display} /> : null}
          {label(full.workplace_type) ? (
            <Detail.Metadata.Label title="Workplace" text={label(full.workplace_type)} />
          ) : null}
          {label(full.employment_type) ? (
            <Detail.Metadata.Label title="Type" text={label(full.employment_type)} />
          ) : null}
          {label(full.seniority_level) ? (
            <Detail.Metadata.Label title="Level" text={label(full.seniority_level)} />
          ) : null}
          {detail?.experience_years_min != null ? (
            <Detail.Metadata.Label title="Experience" text={`${detail.experience_years_min}+ years`} />
          ) : null}
          <Detail.Metadata.Label title="Posted" text={new Date(full.posted_at).toLocaleDateString()} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="Posting" target={full.apply_url} text="Open on employer site" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Job Posting" url={full.apply_url} />
          <Action.CopyToClipboard title="Copy Link" content={full.apply_url} shortcut={Keyboard.Shortcut.Common.Copy} />
        </ActionPanel>
      }
    />
  );
}
