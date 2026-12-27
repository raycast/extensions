import { Icon, List } from "@raycast/api";
import { OpenActions, picture, SearchList } from "./shared";
import { searchJobs } from "./zinnhub";

export default function Command() {
  return (
    <SearchList
      kind="jobs"
      search={searchJobs}
      placeholder="Search jobs by title, skill or company"
      start="Newest Jobs"
      all={(q) => (q ? `/jobs/search/?q=${q}` : "/jobs/")}
      row={(x) => (
        <List.Item
          key={x.id}
          icon={picture(x.image, Icon.Building)}
          title={x.title}
          subtitle={x.company}
          accessories={[
            ...(x.place ? [{ icon: Icon.Pin, text: x.place }] : []),
            ...(x.salary ? [{ tag: x.salary, tooltip: "Salary" }] : []),
            ...(x.published ? [{ date: x.published, tooltip: "Published" }] : []),
          ]}
          actions={<OpenActions url={x.url} copy={{ title: "Copy Title", content: x.title }} />}
        />
      )}
    />
  );
}
