import { Children, createElement, ReactElement, ReactNode } from "react";
import { commands } from "../package.json";
import { taskSources, taskViews, TaskView } from "../src/composables/TaskViews";
import NewTasks from "../src/newTasks";
import MyTasks from "../src/myTasks";
import PrivateTasks from "../src/privateTasks";

const mockLaunchCommand = jest.fn();
const mockFailureToast = jest.fn();
jest.mock("@raycast/utils", () => ({ showFailureToast: mockFailureToast }));
jest.mock("../src/tasks", () => ({ TaskList: "TaskList" }));
jest.mock("../src/composables/WidgetData", () => ({}));
jest.mock(
  "@raycast/api",
  () => ({
    Action: Object.assign(() => null, { OpenInBrowser: "OpenInBrowser" }),
    ActionPanel: "ActionPanel",
    Widget: { List: { Item: "ListItem" }, Stats: { Item: "StatItem" }, EmptyState: "EmptyState" },
    Color: {},
    Icon: {},
    LaunchType: { UserInitiated: "user" },
    launchCommand: mockLaunchCommand,
    getPreferenceValues: () => ({ taskView: mockView }),
  }),
  { virtual: true },
);
jest.mock("../src/composables/useWidgetData", () => ({
  useWidgetData: () => ({
    snapshot: {
      url: "https://workspace.awork.test",
      data: (mockView === "all" ? taskSources : [mockView]).map((source) => ({ source, count: 3 })),
    },
    emptyState: (title: string) => createElement("EmptyState", { title }),
    refreshAction: "Refresh",
  }),
}));

let mockView: TaskView;
function renderWidget(view: TaskView) {
  mockView = view;
  let widget!: ReactElement<{ actions: ReactElement<{ children: ReactNode }>; children: ReactNode }>;
  jest.isolateModules(() => {
    widget = jest.requireActual("../src/widgets/task-count").default();
  });
  return widget.props;
}

function actions(panel: ReactElement<{ children: ReactNode }>) {
  return Children.toArray(panel.props.children).map((child) =>
    typeof child === "string"
      ? { title: child }
      : (child as ReactElement<{ title: string; url?: string; onAction?: () => void }>).props,
  );
}

it("keeps Raycast launches on individual rows and only browser actions and Refresh on the card", () => {
  const widget = renderWidget("all");
  const items = actions(widget.actions);
  expect(items.map((item) => item.title)).toEqual([
    "Open New Tasks in awork",
    "Open My Tasks in awork",
    "Open Private Tasks in awork",
    "Refresh",
  ]);
  const [emptyState, ...rows] = Children.toArray(widget.children) as ReactElement<{ actions: typeof widget.actions }>[];
  expect(emptyState.type).toBe("EmptyState");
  taskSources.forEach((source, i) => {
    const { command, title } = taskViews[source];
    expect(commands).toContainEqual(expect.objectContaining({ name: command, title, mode: "view" }));
    expect([NewTasks, MyTasks, PrivateTasks][i]().props.initialFilter).toBe(source);
    expect(items[i].url).toBe("https://workspace.awork.test/tasks/views/" + source);
    const rowActions = actions(rows[i].props.actions);
    expect(rowActions.map((item) => item.title)).toEqual([`Open ${title} in Raycast`, items[i].title, "Refresh"]);
    expect(rowActions[1].url).toBe(items[i].url);
    mockLaunchCommand.mockClear();
    rowActions[0].onAction?.();
    expect(mockLaunchCommand).toHaveBeenCalledWith({ name: command, type: "user" });
  });
});

it.each(taskSources)("opens %s in Raycast first and the browser second for a single count", (view) => {
  const items = actions(renderWidget(view).actions);
  expect(items.map((item) => item.title)).toEqual([
    `Open ${taskViews[view].title} in Raycast`,
    `Open ${taskViews[view].title} in awork`,
    "Refresh",
  ]);
  expect(items[1].url).toBe("https://workspace.awork.test/tasks/views/" + view);
  mockLaunchCommand.mockClear();
  items[0].onAction?.();
  expect(mockLaunchCommand).toHaveBeenCalledWith({ name: taskViews[view].command, type: "user" });
});

it("reports a command that cannot be opened, such as a disabled one", async () => {
  const failure = new Error("Command is disabled");
  mockLaunchCommand.mockRejectedValueOnce(failure);
  await actions(renderWidget("new").actions)[0].onAction?.();
  expect(mockFailureToast).toHaveBeenCalledWith(failure, { title: "Couldn't open the awork command" });
});
