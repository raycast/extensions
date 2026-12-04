import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { useState } from "react";
import { Assignment, dueDate } from "../lib/api";

export function AssignmentList({
  items,
  failures = [],
  isLoading,
  refresh,
  errorView,
  title,
}: {
  items: Assignment[];
  failures?: { course: string; message: string }[];
  isLoading: boolean;
  refresh: () => Promise<void>;
  errorView?: React.ReactNode;
  title?: string;
}) {
  const [filter, setFilter] = useState("all");
  const now = Date.now();
  const filtered = items
    .filter((item) => {
      const due = dueDate(item)?.getTime();
      return (
        filter === "all" ||
        (filter === "upcoming" && due !== undefined && due >= now) ||
        (filter === "past" && due !== undefined && due < now) ||
        (filter === "none" && due === undefined)
      );
    })
    .sort(
      (a, b) =>
        (dueDate(a)?.getTime() ?? Infinity) -
          (dueDate(b)?.getTime() ?? Infinity) || a.title.localeCompare(b.title),
    );
  return (
    <List
      navigationTitle={title}
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Search assignment titles or courses…"
      searchBarAccessory={
        <List.Dropdown tooltip="Due Date" onChange={setFilter}>
          <List.Dropdown.Item value="all" title="All Due Dates" />
          <List.Dropdown.Item value="upcoming" title="Upcoming" />
          <List.Dropdown.Item value="past" title="Past Due Date" />
          <List.Dropdown.Item value="none" title="No Due Date" />
        </List.Dropdown>
      }
    >
      {errorView ?? (
        <List.EmptyView
          title="No Assignments"
          description="No visible assignments match this filter. Check Brightspace for quizzes and individual deadline extensions."
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
                shortcut={Keyboard.Shortcut.Common.Refresh}
              />
            </ActionPanel>
          }
        />
      )}
      {failures.length > 0 && (
        <List.Section title="Some Courses Could Not Be Loaded">
          {failures.map((failure) => (
            <List.Item
              key={failure.course}
              title={failure.course}
              icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
              detail={<List.Item.Detail markdown={failure.message} />}
              actions={
                <ActionPanel>
                  <Action
                    title="Retry Loading Courses"
                    icon={Icon.ArrowClockwise}
                    onAction={refresh}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      <List.Section
        title="Assignments"
        subtitle="Course due dates · open Brightspace to check submission status"
      >
        {filtered.map((item) => {
          const due = dueDate(item);
          return (
            <List.Item
              key={`${item.courseId}-${item.id}`}
              title={item.title}
              subtitle={item.courseName}
              keywords={[item.courseName]}
              icon={Icon.Document}
              detail={
                <List.Item.Detail
                  markdown={item.description || "No description provided."}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label
                        title="Course"
                        text={item.courseName}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Course Due Date"
                        text={due?.toLocaleString() ?? "No due date"}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Your Deadline and Submission"
                        text="Check Brightspace"
                      />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  {item.courseUrl && (
                    <Action.OpenInBrowser
                      title="Open Course in Brightspace"
                      url={item.courseUrl}
                    />
                  )}
                  {item.courseUrl && (
                    <Action.CopyToClipboard
                      title="Copy Course Link"
                      content={item.courseUrl}
                    />
                  )}
                  <Action.CopyToClipboard
                    title="Copy Assignment Title"
                    content={item.title}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    onAction={refresh}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
