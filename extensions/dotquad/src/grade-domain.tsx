import { Icon, List, type LaunchProps } from "@raycast/api";
import { GradeReport } from "./components/grade-report";
import { parseQuery } from "./lib/query";

export default function Command(props: LaunchProps<{ arguments: Arguments.GradeDomain }>) {
  const text = props.arguments.domain || props.fallbackText || "";
  const query = parseQuery(text);
  if (query?.kind === "domain") return <GradeReport domain={query.value} />;
  return (
    <List>
      <List.EmptyView
        icon={Icon.Globe}
        title="That Isn't a Domain"
        description="Type a domain such as example.com."
      />
    </List>
  );
}
