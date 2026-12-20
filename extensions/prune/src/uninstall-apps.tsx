import { List } from "@raycast/api";
import { FileResult, ReportList, useReport, type FileEntry } from "./report";
import { ReviewTrashAction } from "./trash-preview";

type App = FileEntry & { name: string };

export default function Command() {
  const { data, refresh, ...state } = useReport<App[]>(["uninstall", "--json"]);
  return (
    <ReportList title="Uninstall Apps" {...state} empty="No Eligible Apps Found">
      <List.Section title="Installed Third-Party Apps">
        {data?.map((app) => (
          <FileResult
            key={app.path}
            entry={app}
            name={app.name}
            subtitle={app.path}
            primaryReview
            review={<ReviewTrashAction path={app.path} app onMoved={refresh} />}
          />
        ))}
      </List.Section>
    </ReportList>
  );
}
