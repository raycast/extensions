import { beforeEach, expect, it, vi } from "vitest";

const line = { id: "one", text: "You make it easy", tone: "warm", setting: "work", custom: false };
const state = {
  all: [line],
  savedIds: new Set([line.id]),
  retired: [] as { id: string; kind: string; text: string; sourceId: string; savedAt: string }[],
  removeSaved: vi.fn(),
  setHidden: vi.fn(),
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
  Action: { Push: "push", Style: {} },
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
  state.retired = [];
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
  const row = sections[0].props.children[0][0];
  const send = row.props.actions.props.children[0].props.children;
  expect(row.props.title).toBe("Sam, you make it easy");
  expect(send.props.text).toBe(row.props.title);
});

it("only shows a hidden line in the Hidden filter", () => {
  state.hidden = [line.id];
  expect(ComplimentList({}).props.children[1]).toHaveLength(0);
  expect(ComplimentList({ initialFilter: "hidden" }).props.children[1]).toHaveLength(1);
});

it("keeps a saved line that is no longer in the library, under All and Saved only", () => {
  const old = { id: "a1", kind: "compliment", text: "Your file names help", sourceId: "gone", savedAt: "2026-12-22" };
  state.retired = [old];
  for (const initialFilter of ["all", "saved"] as const) {
    const [saved] = ComplimentList({ name: "Sam", initialFilter }).props.children[1];
    expect(saved.props.subtitle).toBe("2");
    const [row] = saved.props.children[1];
    expect(row.props.title).toBe("Sam, your file names help");
    const [send, more] = row.props.actions.props.children;
    expect(send.props.children.props.text).toBe(row.props.title);
    const remove = more.props.children[0];
    expect(remove.props.title).toBe("Remove from Saved");
    remove.props.onAction();
    expect(state.removeSaved).toHaveBeenLastCalledWith(old);
  }
  const [warm] = ComplimentList({ initialFilter: "warm" }).props.children[1];
  expect(warm.props.children[1]).toHaveLength(0);
  expect(ComplimentList({ initialFilter: "hidden" }).props.children[1]).toHaveLength(0);
});

it("keeps a retired line hidden, and can unhide it", () => {
  state.retired = [{ id: "a1", kind: "compliment", text: "Old", sourceId: "gone", savedAt: "2026-12-22" }];
  state.hidden = ["gone"];
  const [saved] = ComplimentList({ initialFilter: "saved" }).props.children[1];
  expect(saved.props.children[1]).toHaveLength(0);
  const [section] = ComplimentList({ initialFilter: "hidden" }).props.children[1];
  const unhide = section.props.children[1][0].props.actions.props.children[1].props.children[1];
  expect(unhide.props.title).toBe("Unhide Compliment");
  unhide.props.onAction();
  expect(state.setHidden).toHaveBeenCalledWith("gone", false);
});
