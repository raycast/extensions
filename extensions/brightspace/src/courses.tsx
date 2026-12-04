import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { useState } from "react";
import { AssignmentList } from "./components/assignment-list";
import { ErrorState } from "./components/error-state";
import { Course } from "./lib/api";
import { accessToken } from "./lib/auth";
import { api } from "./lib/config";
import { useLoad } from "./lib/use-load";

function CourseWork({ course }: { course: Course }) {
  const { data, error, isLoading, refresh } = useLoad(
    async () => api(await accessToken()).coursework(course),
    course.id,
  );
  return (
    <AssignmentList
      title={course.name}
      items={data ?? []}
      isLoading={isLoading}
      refresh={refresh}
      errorView={
        error ? <ErrorState message={error} refresh={refresh} /> : undefined
      }
    />
  );
}

export default function Courses() {
  const [state, setState] = useState("active");
  const { data, error, isLoading, refresh } = useLoad(
    async () => api(await accessToken()).courses(state === "active"),
    state,
  );
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search your courses…"
      searchBarAccessory={
        <List.Dropdown tooltip="Course State" onChange={setState}>
          <List.Dropdown.Item title="Active" value="active" />
          <List.Dropdown.Item title="Inactive" value="inactive" />
        </List.Dropdown>
      }
    >
      {error ? (
        <ErrorState message={error} refresh={refresh} />
      ) : (
        <List.EmptyView
          title="No Courses"
          description="Your account has no accessible courses in this state."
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
      {(data ?? []).map((course) => (
        <List.Item
          key={course.id}
          title={course.name}
          subtitle={course.code}
          icon={Icon.Book}
          accessories={
            course.pinned
              ? [{ icon: Icon.Pin, tooltip: "Pinned in Brightspace" }]
              : []
          }
          actions={
            <ActionPanel>
              <Action.Push
                title="Browse Assignments"
                icon={Icon.Document}
                target={<CourseWork course={course} />}
              />
              {course.url && (
                <Action.OpenInBrowser
                  title="Open Course in Brightspace"
                  url={course.url}
                />
              )}
              {course.url && (
                <Action.CopyToClipboard
                  title="Copy Course Link"
                  content={course.url}
                />
              )}
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
                shortcut={Keyboard.Shortcut.Common.Refresh}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
