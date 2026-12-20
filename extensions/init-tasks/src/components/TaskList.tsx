import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { containersById, loadContainers, Section } from "../data";
import AddTaskAction from "./AddTaskAction";
import TaskItem from "./TaskItem";

type Props = {
  sections: Section[] | undefined;
  isLoading: boolean;
  revalidate: () => void;
  error?: Error;
  searchBarPlaceholder: string;
  emptyTitle: string;
  emptyDescription?: string;
  showDates?: boolean;
  showProjects?: boolean;
};

/** A list of tasks in sections, the same in every command. */
export default function TaskList(props: Props) {
  const { data: containers, revalidate: revalidateContainers } = useCachedPromise(loadContainers);
  const map = containersById(containers);
  const refresh = () => {
    props.revalidate();
    revalidateContainers();
  };
  const count = (props.sections ?? []).reduce((sum, s) => sum + s.rows.length, 0);
  const [search, setSearch] = useState("");
  const filtering = search.trim().length > 0 && count > 0;

  return (
    <List
      isLoading={props.isLoading}
      searchBarPlaceholder={props.searchBarPlaceholder}
      filtering
      onSearchTextChange={setSearch}
    >
      {props.error && count === 0 ? (
        <List.EmptyView icon={Icon.Warning} title="Couldn't load your tasks" description={props.error.message} />
      ) : (
        <List.EmptyView
          icon={filtering ? Icon.MagnifyingGlass : Icon.CheckCircle}
          title={filtering ? "No matching tasks" : props.emptyTitle}
          description={filtering ? undefined : props.emptyDescription}
          actions={
            <ActionPanel>
              <AddTaskAction />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
            </ActionPanel>
          }
        />
      )}
      {(props.sections ?? []).map((section) => (
        <List.Section
          key={section.title}
          title={section.title}
          subtitle={search.trim() ? undefined : String(section.rows.length)}
        >
          {section.rows.map((row) => (
            <TaskItem
              key={row.key}
              row={row}
              containers={map}
              onChange={refresh}
              showDate={props.showDates ?? false}
              showProject={props.showProjects ?? true}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
