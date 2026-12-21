import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createElement } from "react";
// @ts-expect-error Test renderer has no bundled declarations.
import { act, create } from "react-test-renderer";

import { resolveSearchListId, type SearchScope } from "../src/helpers/search-scope";
import { useData, type Data } from "../src/hooks/useData";
import { useDebouncedSearchText } from "../src/hooks/useDebouncedSearchText";
import useViewReminders from "../src/hooks/useViewReminders";
// @ts-expect-error Mock module.
import { clearMockCache } from "./mocks/raycast-api.mjs";
// @ts-expect-error Mock module.
import { completedReminderQueries, reminderQueries, resetMockState, setQueryHandler } from "./mocks/swift-reminders.mjs";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const lists = [{ id: "work", title: "Work", color: "blue", isDefault: true }];
function result(title: string): Data {
  return {
    lists,
    reminders: [
      {
        id: title,
        title,
        notes: "",
        dueDate: null,
        isCompleted: false,
        priority: null,
        completionDate: "",
        isRecurring: "",
        recurrenceRule: "",
        openUrl: "",
        list: lists[0],
      },
    ],
  };
}

describe("Reminder search loading", () => {
  let root: ReturnType<typeof create>;
  let state: ReturnType<typeof useData>;

  let viewState: ReturnType<typeof useViewReminders>;

  function Search({
    text,
    listId = "all",
    searchScope,
  }: {
    text: string;
    listId?: string;
    searchScope?: SearchScope;
  }) {
    const { debouncedSearchText, isSearchPending } = useDebouncedSearchText(text);
    const queryListId = resolveSearchListId(listId, debouncedSearchText, searchScope);
    state = useData(queryListId, debouncedSearchText, { execute: !isSearchPending });
    viewState = useViewReminders(listId, {
      data: state.data,
      searchText: debouncedSearchText,
      execute: !isSearchPending,
      searchScope,
    });
    return null;
  }

  beforeEach(() => {
    clearMockCache();
    resetMockState();
  });
  afterEach(async () => {
    if (root) await act(() => root.unmount());
  });

  it("clears old rows immediately, keeps the picker, and reads once after typing stops", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    setQueryHandler(async ({ searchText }: { searchText: string }) => result(searchText));
    await act(() => {
      root = create(createElement(Search, { text: "old" }));
    });
    assert.equal(state.data?.reminders[0].title, "old");

    await act(() => root.update(createElement(Search, { text: "n" })));
    assert.equal(state.data, undefined);
    assert.deepEqual(state.lists, lists);
    await act(() => {
      t.mock.timers.tick(200);
    });
    await act(() => root.update(createElement(Search, { text: "new" })));
    await act(() => {
      t.mock.timers.tick(299);
    });
    assert.equal(reminderQueries.length, 1);
    assert.equal(state.data, undefined);
    await act(() => {
      t.mock.timers.tick(1);
    });
    assert.deepEqual(
      reminderQueries.map((query: { searchText: string }) => query.searchText),
      ["old", "new"],
    );
    assert.equal(state.data?.reminders[0].title, "new");
  });

  it("does not show the previous list while a new list is loading or has failed", async (t) => {
    t.mock.method(console, "error", () => {});
    let reject: (error: Error) => void;
    setQueryHandler(({ listId }: { listId: string }) =>
      listId === "all"
        ? Promise.resolve(result("Old"))
        : new Promise<Data>((_, fail) => {
            reject = fail;
          }),
    );
    await act(() => {
      root = create(createElement(Search, { text: "" }));
    });
    await act(() => root.update(createElement(Search, { text: "", listId: "deleted" })));
    assert.equal(state.data, undefined);
    assert.deepEqual(state.lists, lists);
    await act(() => reject(new Error("The selected reminders list no longer exists.")));
    assert.equal(state.data, undefined);
    assert.match(state.error?.message ?? "", /no longer exists/);
  });

  it("ignores an old query that resolves during the debounce delay", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let resolveOld: (data: Data) => void;
    setQueryHandler(({ searchText }: { searchText: string }) =>
      searchText === "old"
        ? new Promise<Data>((resolve) => {
            resolveOld = resolve;
          })
        : Promise.resolve(result("new")),
    );
    await act(() => {
      root = create(createElement(Search, { text: "old" }));
    });
    await act(() => root.update(createElement(Search, { text: "new" })));
    await act(() => resolveOld(result("old")));
    assert.equal(state.data, undefined);
    await act(() => {
      t.mock.timers.tick(300);
    });
    assert.equal(state.data?.reminders[0].title, "new");
  });

  it("resolves search scope to current view or all reminders based on preference and query", () => {
    assert.equal(resolveSearchListId("today", "TEST"), "today");
    assert.equal(resolveSearchListId("today", "TEST", "current"), "today");
    assert.equal(resolveSearchListId("today", "", "all"), "today");
    assert.equal(resolveSearchListId("today", "   ", "all"), "today");
    assert.equal(resolveSearchListId("today", "TEST", "all"), "all");
    assert.equal(resolveSearchListId("scheduled", "TEST", "all"), "all");
    assert.equal(resolveSearchListId("overdue", "TEST", "all"), "all");
    assert.equal(resolveSearchListId("work", "TEST", "all"), "all");
  });

  it("searches all reminders regardless of selected view when searchScope is all, then restores the view when cleared", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const otherList = { id: "testlist", title: "TESTLIST", color: "green", isDefault: false };
    const undatedMatch = {
      id: "undated-test",
      title: "TEST",
      notes: "",
      dueDate: null,
      isCompleted: false,
      priority: null,
      completionDate: "",
      isRecurring: "",
      recurrenceRule: "",
      openUrl: "",
      list: otherList,
    };
    const todayItem = {
      id: "today-item",
      title: "Today task",
      notes: "",
      dueDate: new Date().toISOString().slice(0, 10),
      isCompleted: false,
      priority: null,
      completionDate: "",
      isRecurring: "",
      recurrenceRule: "",
      openUrl: "",
      list: lists[0],
    };

    setQueryHandler(async ({ listId, searchText }: { listId: string; searchText: string }) => {
      if (listId === "all" && searchText === "TEST") {
        return { lists: [lists[0], otherList], reminders: [undatedMatch] };
      }
      if (listId === "today") {
        return { lists: [lists[0], otherList], reminders: [todayItem] };
      }
      return { lists: [lists[0], otherList], reminders: [] };
    });

    await act(() => {
      root = create(createElement(Search, { text: "", listId: "today", searchScope: "all" }));
    });
    assert.equal(reminderQueries.at(-1)?.listId, "today");
    assert.deepEqual(
      viewState.sortedReminders.map((r) => r.id),
      ["today-item"],
    );

    await act(() => root.update(createElement(Search, { text: "TEST", listId: "today", searchScope: "all" })));
    await act(() => {
      t.mock.timers.tick(300);
    });
    assert.deepEqual(reminderQueries.at(-1), { listId: "all", searchText: "TEST" });
    assert.deepEqual(
      viewState.sortedReminders.map((r) => r.id),
      ["undated-test"],
    );

    await act(() => root.update(createElement(Search, { text: "", listId: "today", searchScope: "all" })));
    await act(() => {
      t.mock.timers.tick(300);
    });
    assert.deepEqual(reminderQueries.at(-1), { listId: "today", searchText: "" });
    assert.deepEqual(
      viewState.sortedReminders.map((r) => r.id),
      ["today-item"],
    );
  });

  it("searches completed reminders across all lists when searchScope is all, then restores the view when cleared", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const otherList = { id: "testlist", title: "TESTLIST", color: "green", isDefault: false };
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayCompleted = {
      id: "today-completed",
      title: "Done today",
      notes: "",
      dueDate: todayIso,
      isCompleted: true,
      priority: null,
      completionDate: "2026-01-02T10:00:00Z",
      isRecurring: "",
      recurrenceRule: "",
      openUrl: "",
      list: lists[0],
    };
    const otherCompleted = {
      id: "other-completed",
      title: "TEST completed",
      notes: "",
      dueDate: null,
      isCompleted: true,
      priority: null,
      completionDate: "2026-01-03T10:00:00Z",
      isRecurring: "",
      recurrenceRule: "",
      openUrl: "",
      list: otherList,
    };

    setQueryHandler(async ({ listId, searchText, completed }: { listId: string; searchText: string; completed: boolean }) => {
      if (completed) {
        if (listId === "all" && searchText === "TEST") {
          return [otherCompleted];
        }
        if (listId === "today") {
          return [todayCompleted];
        }
        return [];
      }
      return { lists: [lists[0], otherList], reminders: [] };
    });

    await act(() => {
      root = create(createElement(Search, { text: "", listId: "today", searchScope: "all" }));
    });
    await act(() => {
      viewState.viewProps.completed.toggle();
    });
    assert.deepEqual(completedReminderQueries.at(-1), { listId: "today", searchText: "" });
    assert.deepEqual(
      viewState.sections.find((s) => s.title === "Completed")?.reminders.map((r) => r.id),
      ["today-completed"],
    );

    await act(() => root.update(createElement(Search, { text: "TEST", listId: "today", searchScope: "all" })));
    await act(() => {
      t.mock.timers.tick(300);
    });
    assert.deepEqual(completedReminderQueries.at(-1), { listId: "all", searchText: "TEST" });
    assert.deepEqual(
      viewState.sections.find((s) => s.title === "Completed")?.reminders.map((r) => r.id),
      ["other-completed"],
    );

    await act(() => root.update(createElement(Search, { text: "", listId: "today", searchScope: "all" })));
    await act(() => {
      t.mock.timers.tick(300);
    });
    assert.deepEqual(completedReminderQueries.at(-1), { listId: "today", searchText: "" });
    assert.deepEqual(
      viewState.sections.find((s) => s.title === "Completed")?.reminders.map((r) => r.id),
      ["today-completed"],
    );
  });
});
