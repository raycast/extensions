import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { AssignmentList } from "./components/assignment-list";
import { ErrorState } from "./components/error-state";
import { Course } from "./lib/api";
import { accessToken } from "./lib/auth";
import { api } from "./lib/config";

function CourseWork({ course }: { course: Course }) {
  const { data, error, isLoading, revalidate } = usePromise(
    async (selectedCourse: Course) => api(await accessToken()).coursework(selectedCourse),
    [course],
    { onError: () => undefined },
  );
  return (
    <AssignmentList
      title={course.name}
      items={error ? [] : (data ?? [])}
      isLoading={isLoading}
      refresh={revalidate}
      errorView={!isLoading && error ? <ErrorState message={error.message} refresh={revalidate} /> : undefined}
    />
  );
}

export default function Courses() {
  const [state, setState] = useState("active");
  const { data, error, isLoading, revalidate } = usePromise(
    async (courseState: string) => ({
      courseState,
      courses: await api(await accessToken()).courses(courseState === "active"),
    }),
    [state],
    { onError: () => undefined },
  );
  const courses = !error && data?.courseState === state ? data.courses : [];
  return (
    <List
      isLoading={isLoading || (data !== undefined && data.courseState !== state)}
      searchBarPlaceholder="Search your courses…"
      searchBarAccessory={
        <List.Dropdown tooltip="Course State" onChange={setState}>
          <List.Dropdown.Item title="Active" value="active" />
          <List.Dropdown.Item title="Inactive" value="inactive" />
        </List.Dropdown>
      }
    >
      {!isLoading && error ? (
        <ErrorState message={error.message} refresh={revalidate} />
      ) : (
        <List.EmptyView
          title="No Courses"
          description="Your account has no accessible courses in this state."
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
                shortcut={Keyboard.Shortcut.Common.Refresh}
              />
            </ActionPanel>
          }
        />
      )}
      {courses.map((course) => (
        <List.Item
          key={course.id}
          title={course.name}
          subtitle={course.code}
          icon={Icon.Book}
          accessories={course.pinned ? [{ icon: Icon.Pin, tooltip: "Pinned in Brightspace" }] : []}
          actions={
            <ActionPanel>
              <Action.Push
                title="Browse Assignments"
                icon={Icon.Document}
                target={<CourseWork key={course.id} course={course} />}
              />
              {course.url && <Action.OpenInBrowser title="Open Course in Brightspace" url={course.url} />}
              {course.url && <Action.CopyToClipboard title="Copy Course Link" content={course.url} />}
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
                shortcut={Keyboard.Shortcut.Common.Refresh}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
