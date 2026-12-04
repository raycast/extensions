import { List } from "@raycast/api";
import { useMemo, useState } from "react";
import { CommonActions, GroveEmptyView, ItemRow, ProblemsSection } from "./ui/components";
import { useGrove } from "./ui/useGrove";

export default function SearchCommand() {
  const grove = useGrove();
  const [query, setQuery] = useState("");
  const results = useMemo(() => grove.index.search(query, grove.history), [grove.index, grove.history, query]);
  const rules = grove.config?.openWith ?? [];
  const common = <CommonActions onRescan={grove.rescan} />;

  return (
    <List
      filtering={false}
      onSearchTextChange={setQuery}
      isLoading={grove.isLoading}
      searchBarPlaceholder="Search files, repos, worktrees and branches"
    >
      {query === "" && <ProblemsSection problems={grove.problems} common={common} />}
      {results.map((view) => (
        <ItemRow key={view.item.path} view={view} rules={rules} environment={grove.environment} common={common} />
      ))}
      <GroveEmptyView grove={grove} noMatches={`No matches for “${query}”`} common={common} />
    </List>
  );
}
