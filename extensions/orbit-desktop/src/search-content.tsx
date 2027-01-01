import { useMemo, useState } from "react";
import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useWorkspace } from "./hooks/use-orbit.ts";
import { projectDeepLink } from "./lib/orbit.ts";
import { projectContent } from "./lib/projects.ts";
import { ConnectionActions } from "./components/common.tsx";

export default function SearchContent() {
  const { projects, loading, error, refresh } = useWorkspace();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const items = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return projectContent(projects).filter(
      (item) =>
        (kind === "all" || item.kind === kind) &&
        [
          item.title,
          item.body,
          item.project.name,
          item.column ?? "",
          ...item.tags,
        ].some((value) => value.toLocaleLowerCase().includes(query)),
    );
  }, [projects, search, kind]);
  const failed = projects.filter((project) => project.detailError);

  return (
    <List
      isLoading={loading}
      isShowingDetail
      filtering={false}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search titles, content, tags, or project names"
      searchBarAccessory={
        <List.Dropdown tooltip="Content type" value={kind} onChange={setKind}>
          <List.Dropdown.Item title="Tasks & Documents" value="all" />
          <List.Dropdown.Item title="Tasks" value="task" />
          <List.Dropdown.Item title="Documents" value="document" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title={
          error
            ? "Could Not Load Content"
            : loading
              ? "Loading Content"
              : "No Results"
        }
        description={error}
        actions={
          <ActionPanel>
            <ConnectionActions refresh={refresh} />
          </ActionPanel>
        }
      />
      {items.map((item) => (
        <List.Item
          key={`${item.kind}:${item.id}`}
          title={item.title}
          subtitle={item.project.name}
          icon={item.kind === "task" ? Icon.CheckList : Icon.Document}
          detail={
            <List.Item.Detail
              markdown={item.body}
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label
                    title="Project"
                    text={item.project.name}
                  />
                  {item.column && (
                    <List.Item.Detail.Metadata.Label
                      title="Column"
                      text={item.column}
                    />
                  )}
                  {!!item.tags.length && (
                    <List.Item.Detail.Metadata.TagList title="Tags">
                      {item.tags.map((tag) => (
                        <List.Item.Detail.Metadata.TagList.Item
                          key={tag}
                          text={tag}
                        />
                      ))}
                    </List.Item.Detail.Metadata.TagList>
                  )}
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <Action.Open
                title="Open in Orbit"
                target={projectDeepLink(item.project.id, {
                  kind: item.kind,
                  id: item.id,
                })}
              />
              <Action.CopyToClipboard
                title="Copy Content"
                content={item.body}
              />
              <Action.CopyToClipboard
                title="Copy Link"
                content={projectDeepLink(item.project.id, {
                  kind: item.kind,
                  id: item.id,
                })}
              />
              <ConnectionActions refresh={refresh} />
            </ActionPanel>
          }
        />
      ))}
      {!!failed.length && (
        <List.Section title="Could Not Load">
          {failed.map((project) => (
            <List.Item
              key={`failed:${project.id}`}
              title={project.name}
              icon={Icon.ExclamationMark}
              detail={<List.Item.Detail markdown={project.detailError} />}
              actions={
                <ActionPanel>
                  <ConnectionActions refresh={refresh} />
                  <Action.Open
                    title="Open Project in Orbit"
                    target={projectDeepLink(project.id)}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
