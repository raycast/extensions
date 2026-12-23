import { beforeEach, expect, it, vi } from "vitest";

const line = { id: "one", text: "You make it easy", tone: "warm", setting: "work", custom: false };
const state = {
  all: [line],
  savedIds: new Set([line.id]),
  hidden: [] as string[],
  isLoading: false,
  error: undefined as Error | undefined,
  reload: vi.fn(),
};

vi.mock("../src/lib/useCompliments", () => ({ useCompliments: () => state }));
vi.mock("../src/lib/actions", () => ({ SendActions: "send" }));
vi.mock("../src/components/ComplimentForm", () => ({ ComplimentForm: "form" }));
vi.mock("../src/lib/storage", () => ({ markRecent: vi.fn() }));
vi.mock("react", () => ({
  useMemo: (fn: () => unknown) => fn(),
  useState: (value: unknown) => [value, vi.fn()],
}));
vi.mock("@raycast/api", () => ({
  Action: { Push: "push" },
  ActionPanel: { Section: "actions" },
  Color: {},
  Icon: {},
  Keyboard: { Shortcut: { Common: {} } },
  List: { EmptyView: "empty", Item: "item", Section: "section", Dropdown: { Item: "filter", Section: "filters" } },
}));

const { ComplimentList } = await import("../src/components/ComplimentList");

beforeEach(() => {
  state.isLoading = false;
  state.error = undefined;
  state.hidden = [];
});

it("offers no compliment or send action before Hidden has loaded", () => {
  state.isLoading = true;
  const list = ComplimentList({});
  expect(list.props.isLoading).toBe(true);
  expect(list.props.children).toBeUndefined();
});

it("offers only a retry on a failed read", () => {
  state.error = new Error("Unavailable");
  const empty = ComplimentList({}).props.children;
  expect(empty.props.description).toBe("Unavailable");
  const retry = empty.props.actions.props.children;
  expect(retry.props.title).toBe("Try Again");
  retry.props.onAction();
  expect(state.reload).toHaveBeenCalledOnce();
});

it("uses the addressed text for both the row and Send, and distinguishes a search miss from no saves", () => {
  const [empty, sections] = ComplimentList({ name: "Sam", initialFilter: "saved" }).props.children;
  expect(empty.props.title).toBe("Nothing matches");
  const row = sections[0].props.children[0];
  const send = row.props.actions.props.children[0].props.children;
  expect(row.props.title).toBe("Sam, you make it easy");
  expect(send.props.text).toBe(row.props.title);
});

it("only shows a hidden line in the Hidden filter", () => {
  state.hidden = [line.id];
  expect(ComplimentList({}).props.children[1]).toHaveLength(0);
  expect(ComplimentList({ initialFilter: "hidden" }).props.children[1]).toHaveLength(1);
});
