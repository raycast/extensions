import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyTaskFilters } from "../components/FilterBar";
import {
  getCachedCalendars,
  getCachedColors,
  getCachedDatedTasks,
  getCachedListTasks,
  getCachedTasks,
  invalidateSessionCache,
  invalidateTaskCache,
  markSessionCacheStale,
  patchTaskInCache,
  removeTaskFromCache,
  setCachedCalendars,
  setCachedColors,
  setCachedDatedTasks,
  setCachedListTasks,
  setCachedTasks,
  upsertTaskInCache,
} from "../hooks/useTaskCache";
import { fetchWidgetSnapshot } from "../hooks/useWidgetData";
import getCalendarsTool from "../tools/get-calendars";
import updateTaskTool from "../tools/update-task";
import { TaskFilterState, TweekCalendar, TweekTask } from "../types";
import {
  classifyWidgetError,
  computeActivityTrendSeries,
  computeWidgetOverviewStats,
  MAX_WIDGET_ITEMS,
  parseDailyGoal,
  resolveWidgetCalendar,
  selectSomedayWidgetTasks,
  selectTodayWidgetTasks,
  shouldHideCompletedOnLaunch,
  WidgetConfigError,
} from "../utils/widget-data";
import {
  addMonthsISO,
  formatTaskDate,
  getMonthGridISO,
  getMonthStartISO,
  getTodayISO,
  getWeekBoundsISO,
  isOverdue,
  parseQuickAddInput,
  parseVirtualTaskId,
} from "../utils/date-utils";
import {
  groupTasksByDate,
  renderDayCellSvg,
  svgToDataUri,
} from "../utils/month-calendar";
import {
  formatTaskMarkdown,
  getChecklistProgress,
  resolveTaskColor,
} from "../utils/format-task";
import {
  bulk_create_tasks,
  bulk_update_tasks,
  complete_task,
  create_task,
  delete_task,
  list_calendars,
  list_tasks,
  update_task,
} from "../utils/tweek-client";

describe("date-utils", () => {
  it("parses virtual occurrence IDs (<taskId>_yyyyMMdd)", () => {
    const virtual = parseVirtualTaskId("todo_9981_20260926");
    expect(virtual.isVirtual).toBe(true);
    expect(virtual.baseTaskId).toBe("todo_9981");
    expect(virtual.occurrenceDate).toBe("2026-09-26");

    const regular = parseVirtualTaskId("todo_9981");
    expect(regular.isVirtual).toBe(false);
    expect(regular.baseTaskId).toBe("todo_9981");
    expect(regular.occurrenceDate).toBeNull();
  });

  it("formats dates in dd/MM/yyyy and MM/dd/yyyy", () => {
    expect(formatTaskDate("2026-09-26", "dd/MM/yyyy")).toBe("26/09/2026");
    expect(formatTaskDate("2026-09-26", "MM/dd/yyyy")).toBe("09/26/2026");
    expect(formatTaskDate(null)).toBe("Someday");
  });

  it("calculates week bounds respecting Monday vs Sunday", () => {
    // 2026-09-26 is Saturday
    const refDate = new Date(2026, 8, 26, 12, 0, 0);
    const mondayBounds = getWeekBoundsISO(refDate, "Monday");
    expect(mondayBounds.startISO).toBe("2026-09-21");
    expect(mondayBounds.endISO).toBe("2026-09-27");

    const sundayBounds = getWeekBoundsISO(refDate, "Sunday");
    expect(sundayBounds.startISO).toBe("2026-09-20");
    expect(sundayBounds.endISO).toBe("2026-09-26");
  });

  it("parses inline Quick Add syntax (@tomorrow, @someday, #pink)", () => {
    const refDate = new Date(2026, 8, 26, 12, 0, 0);
    const parsed = parseQuickAddInput(
      "Ship Raycast Extension @tomorrow #pink",
      undefined,
      refDate,
    );
    expect(parsed.cleanText).toBe("Ship Raycast Extension");
    expect(parsed.date).toBe("2026-09-27");
    expect(parsed.color).toBe("pink");

    const somedayParsed = parseQuickAddInput(
      "Read design book @someday #yellowish",
      undefined,
      refDate,
    );
    expect(somedayParsed.cleanText).toBe("Read design book");
    expect(somedayParsed.date).toBeNull();
    expect(somedayParsed.color).toBe("yellowish");
  });

  it("handles defaultDate with non-date @mentions and inline overrides", () => {
    const refDate = new Date(2026, 8, 26, 12, 0, 0); // 2026-09-26
    const selectedDay = "2026-10-15";

    // Non-date @mention should not drop defaultDate
    const mentionParsed = parseQuickAddInput(
      "Email @sarah about the Q4 launch",
      undefined,
      refDate,
      selectedDay,
    );
    expect(mentionParsed.cleanText).toBe("Email @sarah about the Q4 launch");
    expect(mentionParsed.date).toBe("2026-10-15");

    // Inline @date token overrides defaultDate
    const overrideParsed = parseQuickAddInput(
      "Email @sarah @tomorrow #pink",
      undefined,
      refDate,
      selectedDay,
    );
    expect(overrideParsed.cleanText).toBe("Email @sarah");
    expect(overrideParsed.date).toBe("2026-09-27");
    expect(overrideParsed.color).toBe("pink");

    // Dedicated explicitDate argument has highest precedence (e.g. from dedicated date argument field in Quick Add)
    const explicitWon = parseQuickAddInput(
      "Buy milk @today #pink",
      "2026-10-15",
      refDate,
    );
    expect(explicitWon.cleanText).toBe("Buy milk");
    expect(explicitWon.date).toBe("2026-10-15");
    expect(explicitWon.color).toBe("pink");
  });

  it("correctly identifies overdue tasks", () => {
    const refDate = new Date(2026, 8, 26, 12, 0, 0);
    expect(isOverdue("2026-09-25", false, refDate)).toBe(true);
    expect(isOverdue("2026-09-25", true, refDate)).toBe(false);
    expect(isOverdue("2026-09-26", false, refDate)).toBe(false);
  });
});

describe("format-task", () => {
  it("resolves built-in and custom colors", () => {
    expect(resolveTaskColor("pink").hex).toBe("#CD2C54");
    expect(resolveTaskColor("yellowish").hex).toBe("#FDEF5D");
    const custom = resolveTaskColor("custom_1", [
      {
        id: "custom_1",
        color: "#FFFFFF",
        backgroundColor: "#123456",
        name: "Deep Navy",
      },
    ]);
    expect(custom.hex).toBe("#123456");
    expect(custom.label).toBe("Deep Navy");
  });

  it("computes checklist progress and formats Markdown details", () => {
    const task: TweekTask = {
      id: "t1_20260926",
      calendarId: "cal_1",
      text: "Prepare Release",
      done: false,
      date: "2026-09-26",
      color: "pink",
      freq: 2,
      virtual: true,
      note: "Check all unit tests",
      checklist: [
        { id: "s1", text: "Write tests", done: true },
        { id: "s2", text: "Run build", done: false },
      ],
    };

    const progress = getChecklistProgress(task);
    expect(progress?.label).toBe("1/2");

    const md = formatTaskMarkdown(task);
    expect(md).toContain("# Prepare Release");
    expect(md).toContain("Check all unit tests");
    expect(md).toContain("- [x] Write tests");
    expect(md).toContain("- [ ] Run build");
    expect(md).toContain("Virtual Occurrence");
  });
});

describe("FilterBar & applyTaskFilters", () => {
  const sampleTasks: TweekTask[] = [
    {
      id: "1",
      calendarId: "cal_1",
      text: "Fix production bug",
      done: false,
      date: "2026-09-25",
      color: "pink",
    },
    {
      id: "2",
      calendarId: "cal_1",
      text: "Team sync meeting",
      done: true,
      date: "2026-09-26",
      color: "yellowish",
    },
    {
      id: "3",
      calendarId: "cal_1",
      text: "Learn Rust",
      done: false,
      date: null,
      listId: "list_someday",
      color: "blank",
    },
  ];
  const refDate = new Date(2026, 8, 26, 12, 0, 0);

  it("filters by overdue, hideCompleted, color, and keyword", () => {
    const baseFilter: TaskFilterState = {
      searchText: "",
      calendarId: "cal_1",
      datePreset: "overdue",
      colorFilter: "all",
      hideCompleted: false,
      somedayListId: "all",
    };

    const overdueOnly = applyTaskFilters(
      sampleTasks,
      baseFilter,
      "Monday",
      refDate,
    );
    expect(overdueOnly).toHaveLength(1);
    expect(overdueOnly[0].id).toBe("1");

    const hideCompletedList = applyTaskFilters(
      sampleTasks,
      { ...baseFilter, datePreset: "all", hideCompleted: true },
      "Monday",
      refDate,
    );
    expect(hideCompletedList).toHaveLength(2);

    const keywordFiltered = applyTaskFilters(
      sampleTasks,
      { ...baseFilter, datePreset: "all", searchText: "rust" },
      "Monday",
      refDate,
    );
    expect(keywordFiltered).toHaveLength(1);
    expect(keywordFiltered[0].id).toBe("3");
  });
});

describe("useTaskCache", () => {
  beforeEach(() => {
    invalidateTaskCache();
  });

  it("stores and invalidates calendars and tasks", () => {
    setCachedCalendars([{ id: "cal_1", name: "Work", lists: [] }]);
    expect(getCachedCalendars()?.length).toBe(1);

    setCachedTasks(
      "cal_1",
      [
        {
          id: "t1",
          calendarId: "cal_1",
          text: "Demo",
          done: false,
          date: "2026-09-26",
        },
      ],
      "scopeA",
    );
    expect(getCachedTasks("cal_1", "scopeA")?.tasks).toHaveLength(1);

    invalidateTaskCache("cal_1");
    expect(getCachedTasks("cal_1", "scopeA")).toBeNull();
  });

  it("reuses covering dated cache ranges and patches tasks across dated and someday caches", () => {
    setCachedDatedTasks("cal_1", "2026-09-12", "2026-10-17", [
      {
        id: "t_past",
        calendarId: "cal_1",
        text: "Past",
        done: false,
        date: "2026-09-15",
      },
      {
        id: "t_today",
        calendarId: "cal_1",
        text: "Today",
        done: false,
        date: "2026-09-26",
      },
      {
        id: "t_future",
        calendarId: "cal_1",
        text: "Far Future",
        done: false,
        date: "2026-10-15",
      },
    ]);
    setCachedListTasks("cal_1", "list_read", [
      {
        id: "s_1",
        calendarId: "cal_1",
        text: "Read book",
        done: false,
        date: null,
        listId: "list_read",
      },
    ]);

    // Narrower window should be served from the covering cached range without API reads
    const covered = getCachedDatedTasks("cal_1", "2026-09-12", "2026-10-03");
    expect(covered?.isStale).toBe(false);
    expect(covered?.tasks.map((t) => t.id)).toEqual(["t_past", "t_today"]);

    // Non-covered window misses cache
    expect(getCachedDatedTasks("cal_1", "2026-08-01", "2026-10-03")).toBeNull();

    // Moving a someday task onto a dated day updates both list and dated caches in place
    patchTaskInCache(
      "s_1",
      (t) => ({ ...t, date: "2026-09-26", listId: null }),
      "cal_1",
    );
    expect(getCachedListTasks("cal_1", "list_read")?.tasks).toHaveLength(0);
    expect(
      getCachedDatedTasks("cal_1", "2026-09-12", "2026-10-17")?.tasks.some(
        (t) => t.id === "s_1",
      ),
    ).toBe(true);

    // Upsert new task and remove task in place
    upsertTaskInCache("cal_1", {
      id: "t_new",
      calendarId: "cal_1",
      text: "New Task",
      done: false,
      date: "2026-09-26",
    });
    expect(
      getCachedDatedTasks("cal_1", "2026-09-12", "2026-10-17")?.tasks.some(
        (t) => t.id === "t_new",
      ),
    ).toBe(true);

    removeTaskFromCache("t_new", "cal_1");
    expect(
      getCachedDatedTasks("cal_1", "2026-09-12", "2026-10-17")?.tasks.some(
        (t) => t.id === "t_new",
      ),
    ).toBe(false);
  });

  it("shares cached calendars, colors, dated tasks, and someday lists across widgets to minimize read calls", async () => {
    vi.restoreAllMocks();
    invalidateTaskCache();

    const calledUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        calledUrls.push(url);
        if (url.includes("/calendars")) {
          return new Response(
            JSON.stringify([
              {
                id: "cal_w",
                name: "Personal",
                isDefault: true,
                lists: [
                  { id: "list_a", name: "Reading" },
                  { id: "list_b", name: "Shopping" },
                ],
              },
            ]),
            { status: 200 },
          );
        }
        if (url.includes("/custom-colors")) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        if (url.includes("listId=list_a")) {
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: "sd_a",
                  calendarId: "cal_w",
                  text: "Book",
                  done: false,
                  date: null,
                  listId: "list_a",
                },
              ],
              nextDocId: null,
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "d_1",
                calendarId: "cal_w",
                text: "Today task",
                done: false,
                date: "2026-09-26",
              },
            ],
            nextDocId: null,
          }),
          { status: 200 },
        );
      }),
    );

    // 1. Seed calendars/dated via today-tasks widget
    setCachedCalendars([
      {
        id: "cal_w",
        name: "Personal",
        isDefault: true,
        lists: [
          { id: "list_a", name: "Reading" },
          { id: "list_b", name: "Shopping" },
        ],
      },
    ]);
    await fetchWidgetSnapshot(
      "",
      "",
      "2026-09-12",
      "2026-10-17",
      true,
      false,
      "",
      true,
    );
    expect(calledUrls.filter((u) => u.includes("/calendars"))).toHaveLength(0);
    expect(calledUrls.filter((u) => u.includes("/custom-colors"))).toHaveLength(
      1,
    );
    expect(calledUrls.filter((u) => u.includes("/tasks"))).toHaveLength(1);

    // 2. activity-trend widget needs a subset window and no colors -> 0 additional API calls
    const countBeforeActivity = calledUrls.length;
    const trendSnap = await fetchWidgetSnapshot(
      "",
      "",
      "2026-09-12",
      "2026-10-03",
      true,
      false,
      "",
      false,
    );
    expect(trendSnap.tasks.map((t) => t.id)).toEqual(["d_1"]);
    expect(calledUrls.length).toBe(countBeforeActivity);

    // 3. someday-tasks widget with explicit list filter -> skips dated fetch and fetches ONLY list_a
    const countBeforeSomeday = calledUrls.length;
    const somedaySnap = await fetchWidgetSnapshot(
      "",
      "",
      "2026-09-12",
      "2026-10-17",
      false,
      true,
      "Reading",
      true,
    );
    expect(somedaySnap.tasks.map((t) => t.id)).toEqual(["sd_a"]);
    expect(calledUrls.length - countBeforeSomeday).toBe(1);
    expect(calledUrls[calledUrls.length - 1]).toContain("listId=list_a");
  });

  it("clears session metadata cache and refreshes /calendars when a configured list or calendar is missing from cache", async () => {
    vi.restoreAllMocks();
    invalidateTaskCache();
    invalidateSessionCache();

    setCachedCalendars([
      {
        id: "cal_old",
        name: "Personal",
        isDefault: true,
        lists: [{ id: "list_old", name: "Existing" }],
      },
    ]);
    setCachedColors([
      {
        id: "c_1",
        color: "#000000",
        backgroundColor: "#FFFFFF",
        name: "Mono",
      },
    ]);

    expect(getCachedCalendars()).toHaveLength(1);
    expect(getCachedColors()).toHaveLength(1);

    // Marking only calendars stale preserves offline snapshot and keeps colors fresh
    markSessionCacheStale({ calendars: true, colors: false });
    expect(getCachedCalendars(false)).toBeNull();
    expect(getCachedCalendars(true)).toHaveLength(1);
    expect(getCachedColors(false)).toHaveLength(1);

    invalidateSessionCache();
    expect(getCachedCalendars()).toBeNull();
    expect(getCachedColors()).toBeNull();

    // Seed stale cached metadata missing the newly added Someday list and calendar
    setCachedCalendars([
      {
        id: "cal_old",
        name: "Personal",
        isDefault: true,
        lists: [{ id: "list_old", name: "Existing" }],
      },
    ]);

    const calledUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        calledUrls.push(url);
        if (url.includes("/calendars")) {
          return new Response(
            JSON.stringify([
              {
                id: "cal_old",
                name: "Personal",
                isDefault: true,
                lists: [
                  { id: "list_old", name: "Existing" },
                  { id: "list_new", name: "Books" },
                ],
              },
              {
                id: "cal_new",
                name: "Work",
                isDefault: false,
                lists: [],
              },
            ]),
            { status: 200 },
          );
        }
        if (url.includes("listId=list_new")) {
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: "book_1",
                  calendarId: "cal_old",
                  text: "Read Dune",
                  done: false,
                  date: null,
                  listId: "list_new",
                },
              ],
              nextDocId: null,
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            data: [],
            nextDocId: null,
          }),
          { status: 200 },
        );
      }),
    );

    // Existing list hit makes 0 /calendars calls
    await fetchWidgetSnapshot(
      "",
      "",
      "2026-09-12",
      "2026-10-17",
      false,
      true,
      "Existing",
      false,
    );
    expect(calledUrls.filter((u) => u.includes("/calendars"))).toHaveLength(0);

    // Missing newly added list triggers one /calendars refresh and loads its tasks
    const refreshedListSnap = await fetchWidgetSnapshot(
      "",
      "",
      "2026-09-12",
      "2026-10-17",
      false,
      true,
      "Books",
      false,
    );
    expect(calledUrls.filter((u) => u.includes("/calendars"))).toHaveLength(1);
    expect(refreshedListSnap.tasks.map((t) => t.id)).toEqual(["book_1"]);

    // Reset cache to stale again, then test missing widgetCalendarOverride recovery
    setCachedCalendars([
      {
        id: "cal_old",
        name: "Personal",
        isDefault: true,
        lists: [],
      },
    ]);
    const calCallsBefore = calledUrls.filter((u) =>
      u.includes("/calendars"),
    ).length;
    const recoveredCalSnap = await fetchWidgetSnapshot(
      "Work",
      "",
      "2026-09-12",
      "2026-10-17",
      true,
      false,
      "",
      false,
    );
    expect(
      calledUrls.filter((u) => u.includes("/calendars")).length -
        calCallsBefore,
    ).toBe(1);
    expect(recoveredCalSnap.activeCalendar.id).toBe("cal_new");
  });

  it("does not cache empty custom colors when getCalendarsTool fails to fetch colors", async () => {
    vi.restoreAllMocks();
    invalidateSessionCache();

    setCachedCalendars([
      {
        id: "cal_1",
        name: "Personal",
        isDefault: true,
        lists: [],
      },
    ]);

    let colorCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("/custom-colors")) {
          colorCalls += 1;
          if (colorCalls <= 3) {
            return new Response(JSON.stringify({ message: "Server error" }), {
              status: 500,
            });
          }
          return new Response(
            JSON.stringify([
              {
                id: "col_1",
                color: "#FFFFFF",
                backgroundColor: "#112233",
                name: "Ocean",
              },
            ]),
            { status: 200 },
          );
        }
        return new Response("[]", { status: 200 });
      }),
    );

    const failed = await getCalendarsTool();
    expect(failed.customColors).toEqual([]);
    expect(failed.customColorsError).toBeTruthy();
    expect(getCachedColors(false)).toBeNull();

    // Retry succeeds and caches colors so a third call makes no API read
    const retried = await getCalendarsTool();
    expect(retried.customColors).toHaveLength(1);
    expect(retried.customColorsError).toBeUndefined();
    expect(getCachedColors(false)).toHaveLength(1);

    const cached = await getCalendarsTool();
    expect(cached.customColors).toHaveLength(1);
    expect(colorCalls).toBe(4);
  });

  it("isolates cache entries when the active API key changes", async () => {
    vi.restoreAllMocks();
    const raycastApi = await import("@raycast/api");
    const prefsSpy = vi.spyOn(raycastApi, "getPreferenceValues");

    prefsSpy.mockReturnValue({
      apiKey: "account_A_key",
      dateFormat: "dd/MM/yyyy",
      weekStartsOn: "Monday",
      defaultTaskColor: "blank",
      hideCompleted: false,
    } as never);

    setCachedCalendars([{ id: "cal_a", name: "Account A", lists: [] }]);
    setCachedDatedTasks("cal_a", "2026-09-01", "2026-09-30", [
      {
        id: "secret_a",
        calendarId: "cal_a",
        text: "Private A task",
        done: false,
        date: "2026-09-10",
      },
    ]);
    expect(getCachedCalendars(true)?.[0].id).toBe("cal_a");
    expect(
      getCachedDatedTasks("cal_a", "2026-09-01", "2026-09-30", true)?.tasks,
    ).toHaveLength(1);

    // Switching API key to Account B must never return Account A's cached data
    prefsSpy.mockReturnValue({
      apiKey: "account_B_key",
      dateFormat: "dd/MM/yyyy",
      weekStartsOn: "Monday",
      defaultTaskColor: "blank",
      hideCompleted: false,
    } as never);

    expect(getCachedCalendars(true)).toBeNull();
    expect(
      getCachedDatedTasks("cal_a", "2026-09-01", "2026-09-30", true),
    ).toBeNull();

    prefsSpy.mockRestore();
  });

  it("prefers newer covering ranges in getCachedDatedTasks and newest snapshot in patchTaskInCache", async () => {
    vi.restoreAllMocks();
    vi.useFakeTimers();
    try {
      invalidateTaskCache();

      vi.setSystemTime(new Date("2026-09-26T10:00:00Z"));
      setCachedDatedTasks("cal_1", "2026-09-26", "2026-09-26", [
        {
          id: "t_sync",
          calendarId: "cal_1",
          text: "Old Title",
          done: false,
          date: "2026-09-26",
        },
      ]);

      // Later, dashboard refreshes a wider covering range with the renamed title
      vi.setSystemTime(new Date("2026-09-26T10:01:00Z"));
      setCachedDatedTasks("cal_1", "2026-09-12", "2026-10-17", [
        {
          id: "t_sync",
          calendarId: "cal_1",
          text: "New Title",
          done: false,
          date: "2026-09-26",
        },
      ]);

      const narrower = getCachedDatedTasks("cal_1", "2026-09-26", "2026-09-26");
      expect(narrower?.tasks[0].text).toBe("New Title");

      patchTaskInCache("t_sync", (t) => ({ ...t, done: true }), "cal_1");
      expect(
        getCachedDatedTasks("cal_1", "2026-09-26", "2026-09-26")?.tasks[0],
      ).toMatchObject({
        text: "New Title",
        done: true,
      });
      expect(
        getCachedDatedTasks("cal_1", "2026-09-12", "2026-10-17")?.tasks[0],
      ).toMatchObject({
        text: "New Title",
        done: true,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("caches and reports the downgraded color when updateTaskTool falls back on a Free account", async () => {
    vi.restoreAllMocks();
    invalidateTaskCache();

    setCachedDatedTasks("cal_1", "2026-09-26", "2026-09-26", [
      {
        id: "t_upd",
        calendarId: "cal_1",
        text: "Task",
        done: false,
        date: "2026-09-26",
        color: "pink",
      },
    ]);

    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => {
        calls += 1;
        if (calls === 1) {
          return new Response(
            JSON.stringify({
              message: "Upgrade required: paid plan color",
            }),
            { status: 400 },
          );
        }
        return new Response("{}", { status: 200 });
      }),
    );

    const res = await updateTaskTool({
      taskId: "t_upd",
      color: "cornflower",
    });

    expect(calls).toBe(2);
    expect(res.downgraded).toBe(true);
    expect(res.color).toBe("blank");
    expect(
      getCachedDatedTasks("cal_1", "2026-09-26", "2026-09-26")?.tasks[0].color,
    ).toBe("blank");
  });

  it("caps widget refresh requests with maxRetries: 0 so failures do not exceed the 30s deadline", async () => {
    vi.restoreAllMocks();
    invalidateTaskCache();
    invalidateSessionCache();

    let attempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => {
        attempts += 1;
        return new Response(JSON.stringify({ message: "Server error" }), {
          status: 500,
        });
      }),
    );

    await expect(
      fetchWidgetSnapshot(
        "",
        "",
        "2026-09-12",
        "2026-10-17",
        true,
        false,
        "",
        false,
      ),
    ).rejects.toThrow();
    expect(attempts).toBe(1);
  });
});

describe("tweek-client MCP & REST operations", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("calls list_calendars and list_tasks with expand=occurrences", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/calendars")) {
        return new Response(
          JSON.stringify([
            { id: "cal_1", name: "Personal", isDefault: true, lists: [] },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("/tasks")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "t1_20260926",
                calendarId: "cal_1",
                text: "Standup",
                done: false,
                date: "2026-09-26",
                virtual: true,
              },
            ],
            nextDocId: null,
          }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 200 });
    });

    vi.stubGlobal("fetch", fetchMock);

    const cals = await list_calendars("test_key");
    expect(cals).toHaveLength(1);
    expect(cals[0].name).toBe("Personal");

    const tasksRes = await list_tasks(
      { calendarId: "cal_1", dateFrom: "2026-09-20", dateTo: "2026-09-27" },
      {},
      "test_key",
    );
    expect(tasksRes.data).toHaveLength(1);
    expect(fetchMock.mock.calls[1][0]).toContain("expand=occurrences");
  });

  it("automatically falls back to Free plan defaults when create_task returns 400 Upgrade required", async () => {
    let callCount = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      callCount++;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            message: "Upgrade required: custom color needs a paid plan",
          }),
          { status: 400 },
        );
      }
      return new Response(JSON.stringify({ id: "created_free_1" }), {
        status: 200,
      });
    });

    vi.stubGlobal("fetch", fetchMock);

    const created = await create_task(
      {
        calendarId: "cal_1",
        text: "Test Fallback",
        date: "2026-09-26",
        color: "cornflower",
        checklist: [{ id: "s1", text: "Subtask", done: false }],
      },
      "test_key",
    );

    expect(created.id).toBe("created_free_1");
    expect(created.downgraded).toBe(true);
    expect(created.savedTask?.color).toBe("blank");
    expect(created.savedTask?.checklist).toBeUndefined();
    expect(callCount).toBe(2);
  });

  it("supports recurring updateType and cross-calendar task move", async () => {
    const urlsCalled: string[] = [];
    const methodsCalled: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        urlsCalled.push(url);
        methodsCalled.push(init?.method || "GET");
        return new Response(
          JSON.stringify({ id: "migrated_task_99", text: "Moved" }),
          {
            status: 200,
          },
        );
      }),
    );

    await complete_task("task_1_20260926", true, "this_and_future", "test_key");
    expect(urlsCalled[0]).toContain("updateType=this_and_future");

    await delete_task("task_1_20260926", "only_this", "test_key");
    expect(urlsCalled[1]).toContain("updateType=only_this");

    // Cross-calendar migration
    const moved = await update_task(
      "task_old",
      {
        originalCalendarId: "cal_1",
        calendarId: "cal_2",
        text: "Moved to Work Calendar",
      },
      undefined,
      "test_key",
    );
    expect(moved.id).toBe("migrated_task_99");
    expect(methodsCalled).toContain("POST");
    expect(methodsCalled).toContain("DELETE");
  });

  it("handles bulk_create_tasks and bulk_update_tasks", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => {
        return new Response(JSON.stringify({ id: "bulk_id" }), { status: 200 });
      }),
    );

    const createRes = await bulk_create_tasks(
      [
        { calendarId: "cal_1", text: "Task A", date: "2026-09-26" },
        { calendarId: "cal_1", text: "Task B", date: "2026-09-26" },
      ],
      "test_key",
    );
    expect(createRes.succeeded).toHaveLength(2);
    expect(createRes.failed).toHaveLength(0);

    const updateRes = await bulk_update_tasks(
      [
        { taskId: "t1", done: true },
        { taskId: "t2", color: "pink" },
      ],
      "test_key",
    );
    expect(updateRes.succeeded).toHaveLength(2);
  });

  it("handles 429 monthly quota exhaustion without retrying", async () => {
    let attempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => {
        attempts++;
        return new Response(JSON.stringify({ message: "Too many requests" }), {
          status: 429,
        });
      }),
    );

    await expect(list_calendars("test_key")).rejects.toThrow(
      /monthly read\/write quota reached/,
    );
    expect(attempts).toBe(1); // Did not retry
  });

  it("uses local getTodayISO when create_task has no date", async () => {
    let postedBody: Record<string, unknown> | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (init?.body && typeof init.body === "string") {
          postedBody = JSON.parse(init.body);
        }
        return new Response(JSON.stringify({ id: "task_today" }), {
          status: 200,
        });
      }),
    );

    await create_task(
      {
        calendarId: "cal_1",
        text: "Today task",
      },
      "test_key",
    );

    expect(postedBody).not.toBeNull();
    expect(postedBody!.date).toBe(getTodayISO());
  });
});

describe("month calendar", () => {
  it("builds full-week month grids respecting week start", () => {
    // October 2026 starts on Thursday and has 31 days
    const monday = getMonthGridISO("2026-10-15", "Monday");
    expect(monday).toHaveLength(35);
    expect(monday[0]).toBe("2026-09-28");
    expect(monday[34]).toBe("2026-11-01");

    const sunday = getMonthGridISO("2026-10-01", "Sunday");
    expect(sunday[0]).toBe("2026-09-27");
    expect(sunday.length % 7).toBe(0);

    // February 2026 starts on Sunday with 28 days -> exactly 4 weeks on Sunday start
    expect(getMonthGridISO("2026-02-01", "Sunday")).toHaveLength(28);
    // Months can need 6 weeks (August 2026: starts Saturday, 31 days)
    expect(getMonthGridISO("2026-08-01", "Monday")).toHaveLength(42);
  });

  it("keeps the grid inside Tweek's 92-day expansion limit", () => {
    const grid = getMonthGridISO("2026-08-01", "Monday");
    expect(grid.length).toBeLessThanOrEqual(42);
  });

  it("adds months with day clamping and year rollover", () => {
    expect(addMonthsISO("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsISO("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonthsISO("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonthsISO("2026-01-15", -1)).toBe("2025-12-15");
    expect(getMonthStartISO("2026-10-09")).toBe("2026-10-01");
  });

  it("groups tasks by date and skips someday tasks", () => {
    const mk = (id: string, date: string | null): TweekTask => ({
      id,
      calendarId: "cal",
      text: id,
      done: false,
      date,
    });
    const grouped = groupTasksByDate([
      mk("a", "2026-10-09"),
      mk("b", "2026-10-09"),
      mk("c", "2026-10-10"),
      mk("d", null),
    ]);
    expect(grouped.get("2026-10-09")?.map((t) => t.id)).toEqual(["a", "b"]);
    expect(grouped.get("2026-10-10")).toHaveLength(1);
    expect(grouped.size).toBe(2);
  });

  it("renders day cell SVG with task dots, overflow and today marker", () => {
    const tasks: TweekTask[] = Array.from({ length: 8 }, (_, i) => ({
      id: `t${i}`,
      calendarId: "cal",
      text: `Task ${i}`,
      done: i === 0,
      date: "2026-10-09",
      color: i % 2 === 0 ? "pink" : null,
    }));
    const svg = renderDayCellSvg({
      dayNumber: 9,
      tasks,
      customColors: [],
      inMonth: true,
      isToday: true,
      weekdayLabel: "Fri",
      theme: "light",
    });
    expect(svg.match(/<circle cx="\d+" cy="108"/g)).toHaveLength(6);
    expect(svg).toContain("+2");
    expect(svg).toContain("7 tasks");
    expect(svg).toContain("Fri");
    expect(svg).toContain("#FF6363");
    expect(svgToDataUri(svg).startsWith("data:image/svg+xml,")).toBe(true);
  });

  it("never leaks task text or unsafe colors into the SVG", () => {
    const svg = renderDayCellSvg({
      dayNumber: 1,
      tasks: [
        {
          id: "x",
          calendarId: "cal",
          text: "<script>alert(1)</script>",
          done: true,
          date: "2026-10-01",
          color: '"/><script>',
        },
      ],
      customColors: [],
      inMonth: false,
      isToday: false,
      theme: "dark",
    });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("all done");
  });
});

describe("widgets & widget-data", () => {
  // 2026-09-26 is Saturday
  const refDate = new Date(2026, 8, 26, 12, 0, 0);

  const mkTask = (
    id: string,
    overrides: Partial<TweekTask> = {},
  ): TweekTask => ({
    id,
    calendarId: "cal_1",
    text: `Task ${id}`,
    done: false,
    date: "2026-09-26",
    ...overrides,
  });

  it("selects and sorts tasks across all Today widget scopes with 12-item cap", () => {
    const tasks: TweekTask[] = [
      mkTask("overdue_blank", { date: "2026-09-24", color: "blank" }),
      mkTask("overdue_pink", { date: "2026-09-25", color: "pink" }),
      mkTask("today_pending_blank", { date: "2026-09-26", color: "blank" }),
      mkTask("today_pending_yellow", {
        date: "2026-09-26",
        color: "yellowish",
      }),
      mkTask("today_done", { date: "2026-09-26", done: true }),
      mkTask("yesterday_done", { date: "2026-09-25", done: true }),
      mkTask("sunday_in_monday_week", { date: "2026-09-27" }),
      mkTask("next_week_day", { date: "2026-09-30" }),
      mkTask("far_future", { date: "2026-10-15" }),
      mkTask("someday_task", { date: null, listId: "list_1" }),
      mkTask("deleted_task", { date: "2026-09-26", deleted: true }),
    ];

    const todayOnly = selectTodayWidgetTasks(tasks, {
      scope: "today_only",
      showCompleted: false,
      referenceDate: refDate,
    });
    expect(todayOnly.map((t) => t.id)).toEqual([
      "today_pending_yellow",
      "today_pending_blank",
    ]);

    const todayAndOverdue = selectTodayWidgetTasks(tasks, {
      scope: "today_and_overdue",
      showCompleted: false,
      referenceDate: refDate,
    });
    expect(todayAndOverdue.map((t) => t.id)).toEqual([
      "overdue_blank",
      "overdue_pink",
      "today_pending_yellow",
      "today_pending_blank",
    ]);

    const todayAndOverdueWithCompleted = selectTodayWidgetTasks(tasks, {
      scope: "today_and_overdue",
      showCompleted: true,
      referenceDate: refDate,
    });
    expect(todayAndOverdueWithCompleted.map((t) => t.id)).toEqual([
      "overdue_blank",
      "overdue_pink",
      "today_pending_yellow",
      "today_pending_blank",
      "today_done",
    ]);

    const thisWeekMonday = selectTodayWidgetTasks(tasks, {
      scope: "this_week",
      showCompleted: false,
      weekStartsOn: "Monday",
      referenceDate: refDate,
    });
    expect(thisWeekMonday.map((t) => t.id)).toEqual([
      "overdue_blank",
      "overdue_pink",
      "today_pending_yellow",
      "today_pending_blank",
      "sunday_in_monday_week",
    ]);

    const upcoming7 = selectTodayWidgetTasks(tasks, {
      scope: "upcoming_7_days",
      showCompleted: false,
      referenceDate: refDate,
    });
    expect(upcoming7.map((t) => t.id)).toEqual([
      "overdue_blank",
      "overdue_pink",
      "today_pending_yellow",
      "today_pending_blank",
      "sunday_in_monday_week",
      "next_week_day",
    ]);

    const manyTasks = Array.from({ length: 20 }, (_, idx) =>
      mkTask(`bulk_${idx}`, { date: "2026-09-26" }),
    );
    expect(
      selectTodayWidgetTasks(manyTasks, {
        scope: "today_only",
        referenceDate: refDate,
      }),
    ).toHaveLength(MAX_WIDGET_ITEMS);
  });

  it("computes overview stats and respects weekStartsOn", () => {
    const tasks: TweekTask[] = [
      mkTask("t1", { date: "2026-09-26", done: true }),
      mkTask("t2", { date: "2026-09-26", done: false }),
      mkTask("w_mon", { date: "2026-09-21", done: true }), // Mon (in Monday-start week, out of Sunday-start week if prev Sun was 20)
      mkTask("w_sun_prev", { date: "2026-09-20", done: false }), // Sun (in Sunday-start week, overdue in both)
      mkTask("overdue_1", { date: "2026-09-24", done: false }),
      mkTask("someday_1", { date: null, listId: "list_1", done: false }),
      mkTask("someday_done", { date: null, listId: "list_1", done: true }),
    ];

    const monStats = computeWidgetOverviewStats(tasks, {
      weekStartsOn: "Monday",
      referenceDate: refDate,
    });
    expect(monStats.todayCompleted).toBe(1);
    expect(monStats.todayTotal).toBe(2);
    expect(monStats.todayFraction).toBeCloseTo(0.5);
    expect(monStats.weekCompleted).toBe(2);
    expect(monStats.weekTotal).toBe(4);
    expect(monStats.overdueCount).toBe(2);
    expect(monStats.somedayPendingCount).toBe(1);

    const sunStats = computeWidgetOverviewStats(tasks, {
      weekStartsOn: "Sunday",
      referenceDate: refDate,
    });
    expect(sunStats.weekTotal).toBe(5);
    expect(sunStats.weekCompleted).toBe(2);
    expect(sunStats.weekFraction).toBeCloseTo(0.4);
  });

  it("filters Someday tasks by visible lists, query, pending status, and 12-item limit", () => {
    const calendar: TweekCalendar = {
      id: "cal_1",
      name: "Personal",
      lists: [
        { id: "list_read", name: "Reading" },
        { id: "list_buy", name: "Shopping" },
        { id: "list_hidden", name: "Hidden", hidden: true },
      ],
    };
    const tasks: TweekTask[] = [
      mkTask("s1", { date: null, listId: "list_read", done: false }),
      mkTask("s2", {
        date: null,
        listId: "list_buy",
        done: false,
        color: "pink",
      }),
      mkTask("s3", { date: null, listId: "list_hidden", done: false }),
      mkTask("s4", { date: null, listId: "list_read", done: true }),
      mkTask("s5", { date: "2026-09-26", listId: "list_read", done: false }),
    ];

    const allVisible = selectSomedayWidgetTasks(tasks, calendar);
    expect(allVisible.map((item) => item.task.id)).toEqual(["s2", "s1"]);
    expect(allVisible[0].listName).toBe("Shopping");
    expect(allVisible[1].listName).toBe("Reading");

    const byName = selectSomedayWidgetTasks(tasks, calendar, {
      somedayListQuery: "reading",
    });
    expect(byName.map((item) => item.task.id)).toEqual(["s1"]);

    const byId = selectSomedayWidgetTasks(tasks, calendar, {
      somedayListQuery: "list_buy",
    });
    expect(byId.map((item) => item.task.id)).toEqual(["s2"]);

    const missing = selectSomedayWidgetTasks(tasks, calendar, {
      somedayListQuery: "nonexistent",
    });
    expect(missing).toEqual([]);

    const manySomeday = Array.from({ length: 16 }, (_, idx) =>
      mkTask(`sd_${idx}`, { date: null, listId: "list_read", done: false }),
    );
    expect(selectSomedayWidgetTasks(manySomeday, calendar)).toHaveLength(
      MAX_WIDGET_ITEMS,
    );
  });

  it("computes 14-day completed, 7-day upcoming, and completion rate series", () => {
    expect(parseDailyGoal(undefined)).toBe(5);
    expect(parseDailyGoal("0")).toBe(0);
    expect(parseDailyGoal("8")).toBe(8);
    expect(parseDailyGoal("-3")).toBe(5);

    const tasks: TweekTask[] = [
      mkTask("c1", { date: "2026-09-13", done: true }), // 13 days ago (index 0)
      mkTask("c2", { date: "2026-09-13", done: false }),
      mkTask("c3", { date: "2026-09-26", done: true }), // today (index 13)
      mkTask("c4", { date: "2026-09-26", done: true }),
      mkTask("c5", { date: "2026-09-28", done: false }), // +2 days
    ];

    const series = computeActivityTrendSeries(tasks, {
      dailyGoal: "4",
      referenceDate: refDate,
    });
    expect(series.dailyGoal).toBe(4);
    expect(series.completed14dPoints).toHaveLength(14);
    expect(series.completed14dPoints[0]).toBe(1);
    expect(series.completed14dPoints[13]).toBe(2);
    expect(series.totalCompleted14d).toBe(3);

    expect(series.completionRate14dPoints).toHaveLength(14);
    expect(series.completionRate14dPoints[0]).toBe(50);
    expect(series.completionRate14dPoints[1]).toBeNull();
    expect(series.completionRate14dPoints[13]).toBe(100);
    expect(series.averageCompletionRate14d).toBe(75);

    expect(series.upcoming7dPoints).toHaveLength(7);
    expect(series.upcoming7dPoints[0]).toBe(2); // today
    expect(series.upcoming7dPoints[2]).toBe(1); // +2 days
    expect(series.totalUpcoming7d).toBe(3);
    expect(series.pendingUpcoming7d).toBe(1);
    expect(series.todayTotal).toBe(2);
  });

  it("rejects unmatched explicit widgetCalendar overrides instead of falling back", () => {
    const calendars: TweekCalendar[] = [
      { id: "cal_1", name: "Personal", isDefault: true, lists: [] },
      { id: "cal_2", name: "Work", lists: [] },
    ];

    expect(resolveWidgetCalendar(calendars, "work").id).toBe("cal_2");
    expect(resolveWidgetCalendar(calendars, "cal_2").id).toBe("cal_2");
    expect(resolveWidgetCalendar(calendars, "", "Work").id).toBe("cal_2");
    expect(resolveWidgetCalendar(calendars, "", "").id).toBe("cal_1");

    let caught: unknown;
    try {
      resolveWidgetCalendar(calendars, "Renamed Calendar");
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(WidgetConfigError);
    const classified = classifyWidgetError(caught);
    expect(classified?.isCalendarOverrideError).toBe(true);
    expect(classified?.isAuthError).toBe(false);
    expect(classified?.title).toBe("Calendar Not Found");

    let emptyErr: unknown;
    try {
      resolveWidgetCalendar([], "");
    } catch (err) {
      emptyErr = err;
    }
    const emptyClassified = classifyWidgetError(emptyErr);
    expect(emptyClassified?.isCalendarOverrideError).toBe(false);
    expect(emptyClassified?.title).toBe("No Tweek Calendars Found");
  });

  it("reveals completed tasks on launch when initialSelectedTaskId points to a completed task", () => {
    const tasks: TweekTask[] = [
      mkTask("done_1", { done: true }),
      mkTask("todo_1", { done: false }),
    ];

    expect(shouldHideCompletedOnLaunch(true, tasks, "done_1")).toBe(false);
    expect(shouldHideCompletedOnLaunch(true, tasks, "todo_1")).toBe(true);
    expect(shouldHideCompletedOnLaunch(true, tasks, undefined)).toBe(true);
    expect(shouldHideCompletedOnLaunch(false, tasks, "todo_1")).toBe(false);
  });

  it("validates package.json widgets manifest, placeholders, and source files", () => {
    const rootDir = path.resolve(__dirname, "../..");
    const pkg = JSON.parse(
      fs.readFileSync(path.join(rootDir, "package.json"), "utf-8"),
    ) as {
      widgets?: Array<Record<string, unknown>>;
    };

    expect(Array.isArray(pkg.widgets)).toBe(true);
    expect(pkg.widgets).toHaveLength(4);

    const forbiddenKeys = [
      "mode",
      "subtitle",
      "keywords",
      "arguments",
      "disabledByDefault",
    ];
    for (const widget of pkg.widgets || []) {
      expect(typeof widget.name).toBe("string");
      expect(typeof widget.title).toBe("string");
      expect(typeof widget.description).toBe("string");
      for (const badKey of forbiddenKeys) {
        expect(widget).not.toHaveProperty(badKey);
      }
      const prefs =
        (widget.preferences as Array<Record<string, unknown>>) || [];
      for (const pref of prefs) {
        if (pref.type === "textfield") {
          expect(typeof pref.placeholder).toBe("string");
          expect((pref.placeholder as string).trim().length).toBeGreaterThan(0);
        }
      }
      const entryPath = path.join(rootDir, "src/widgets", `${widget.name}.tsx`);
      expect(fs.existsSync(entryPath)).toBe(true);
    }
  });
});
