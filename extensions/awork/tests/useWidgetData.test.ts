import { saveAccount } from "../src/composables/WidgetCache";
import { client } from "../src/composables/WebClient";
import { useWidgetData } from "../src/composables/useWidgetData";
import { lookupWidgetAccount, WidgetError, widgetSession } from "../src/composables/WidgetData";

// State lives in `mockState`. `refresh()` renders with the effect, `read()` renders without it.
const mockState: unknown[] = [];
let mockCell = 0;
let mockEffects = false;
jest.mock("react", () => ({
  ...jest.requireActual("react"),
  useState: (initial: unknown) => {
    const cell = mockCell++;
    if (!(cell in mockState)) mockState[cell] = initial;
    const set = (next: unknown) => {
      mockState[cell] = typeof next === "function" ? next(mockState[cell]) : next;
    };
    return [mockState[cell], set];
  },
  useEffect: (effect: () => void) => void (mockEffects && effect()),
}));
const mockStore = new Map<string, string>();
jest.mock(
  "@raycast/api",
  () => ({
    Action: "Action",
    ActionPanel: "ActionPanel",
    Icon: {},
    Widget: { EmptyState: "EmptyState" },
    Cache: jest.fn(() => ({
      clear: () => mockStore.clear(),
      get: (key: string) => mockStore.get(key),
      set: (key: string, value: string) => mockStore.set(key, value),
      remove: (key: string) => mockStore.delete(key),
    })),
  }),
  { virtual: true },
);
jest.mock("../src/composables/WebClient", () => ({ client: { getTokens: jest.fn() } }));
jest.mock("../src/composables/WidgetChanges", () => ({ watchWidgetChanges: jest.fn() }));
jest.mock("../src/composables/WidgetData", () => ({
  ...jest.requireActual("../src/composables/WidgetData"),
  widgetSession: jest.fn(),
  lookupWidgetAccount: jest.fn(),
}));

const session = { request: jest.fn(), userId: "me", url: "https://workspace.awork.test" };
const load = jest.fn();
function read(effects = false) {
  mockCell = 0;
  mockEffects = effects;
  return useWidgetData("today", load);
}
async function refresh() {
  read(true);
  await jest.advanceTimersByTimeAsync(0);
  return read();
}

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 2, 30, 12));
  jest.resetAllMocks();
  mockState.length = 0;
  mockStore.clear();
  jest.mocked(client.getTokens).mockResolvedValue({ accessToken: "one", updatedAt: new Date(), isExpired: () => true });
  jest.mocked(widgetSession).mockImplementation(async (_, cache) => {
    saveAccount(cache!, "one", session);
    return session;
  });
  load.mockResolvedValue(3600);
});
afterEach(() => jest.useRealTimers());

it("keeps showing the last values when a refresh fails before the session is available", async () => {
  expect((await refresh()).snapshot?.data).toBe(3600);
  jest.mocked(widgetSession).mockRejectedValue(new Error("Request timed out"));
  const card = await refresh();
  expect(card.snapshot?.data).toBe(3600);
  expect(card.stale).toContain("Couldn't refresh awork · Last updated");
});

it("keeps showing the last values when a refresh runs into the time limit", async () => {
  expect((await refresh()).snapshot?.data).toBe(3600);
  jest.mocked(widgetSession).mockReturnValue(new Promise(() => {}));
  await refresh();
  await jest.advanceTimersByTimeAsync(25000);
  const card = read();
  expect(card.snapshot?.data).toBe(3600);
  expect(card.stale).toBeDefined();
  expect(card.loading).toBe(false);
});

it("doesn't present yesterday's values as today's after a failed refresh", async () => {
  expect((await refresh()).snapshot?.data).toBe(3600);
  jest.setSystemTime(new Date(2026, 2, 31, 0, 5));
  jest.mocked(widgetSession).mockRejectedValue(new Error("Request timed out"));
  expect((await refresh()).snapshot).toBeUndefined();
});

it("removes the values once awork reports the sign-in as invalid", async () => {
  expect((await refresh()).snapshot?.data).toBe(3600);
  jest.mocked(widgetSession).mockRejectedValue(new WidgetError(401));
  expect((await refresh()).snapshot).toBeUndefined();
});

it("restores the verified account's snapshot after a cold start offline", async () => {
  await refresh();
  mockState.length = 0;
  jest.mocked(widgetSession).mockRejectedValue(new Error("offline"));
  expect((await refresh()).snapshot?.data).toBe(3600);
  expect(mockStore.get("account")).not.toContain('"one"');
});

it("does not restore a snapshot under an unrecognized credential", async () => {
  await refresh();
  jest
    .mocked(client.getTokens)
    .mockResolvedValue({ accessToken: "two", updatedAt: new Date(), isExpired: () => false });
  jest.mocked(widgetSession).mockRejectedValue(new Error("offline"));
  expect((await refresh()).snapshot).toBeUndefined();
});

it.each([{ userId: "other" }, { url: "https://other.awork.test" }])(
  "does not carry data over to a different account %j",
  async (change) => {
    await refresh();
    jest.mocked(widgetSession).mockImplementation(async (_, cache) => {
      const other = { ...session, ...change };
      saveAccount(cache!, "two", other);
      return other;
    });
    jest
      .mocked(client.getTokens)
      .mockResolvedValue({ accessToken: "two", updatedAt: new Date(), isExpired: () => false });
    load.mockRejectedValue(new Error("offline"));
    expect((await refresh()).snapshot).toBeUndefined();
  },
);

const storedTokens = (accessToken: string) => ({ accessToken, updatedAt: new Date(), isExpired: () => false });

it("keeps a fresh result after a concurrent token rotation for the same account", async () => {
  load.mockImplementation(async () => {
    jest.mocked(client.getTokens).mockResolvedValue(storedTokens("two"));
    return 3600;
  });
  jest.mocked(lookupWidgetAccount).mockResolvedValue(session);
  expect((await refresh()).snapshot?.data).toBe(3600);
  expect(lookupWidgetAccount).toHaveBeenCalledWith("two", expect.any(AbortSignal));
});

it.each([{ userId: "another user" }, { url: "https://another-workspace.awork.test" }])(
  "does not display a result after rotating to a different identity %j",
  async (change) => {
    load.mockImplementation(async () => {
      jest.mocked(client.getTokens).mockResolvedValue(storedTokens("two"));
      return 3600;
    });
    jest.mocked(lookupWidgetAccount).mockResolvedValue({ ...session, ...change });
    expect((await refresh()).snapshot).toBeUndefined();
  },
);

it("does not display a result when the token changes again during the identity lookup", async () => {
  load.mockImplementation(async () => {
    jest.mocked(client.getTokens).mockResolvedValue(storedTokens("two"));
    return 3600;
  });
  jest.mocked(lookupWidgetAccount).mockImplementation(async () => {
    jest.mocked(client.getTokens).mockResolvedValue(undefined);
    return session;
  });
  expect((await refresh()).snapshot).toBeUndefined();
});

it("rejects a response when the user changes during a request", async () => {
  load.mockImplementation(async () => {
    jest.mocked(client.getTokens).mockResolvedValue(undefined);
    return 3600;
  });
  expect((await refresh()).snapshot).toBeUndefined();
});

it("removes old snapshots and legacy keys on the first refresh of the next day", async () => {
  await refresh();
  mockStore.set("old", "leftover");
  jest.setSystemTime(new Date(2026, 2, 31, 1));
  jest.mocked(widgetSession).mockRejectedValue(new Error("offline"));
  await refresh();
  expect([...mockStore.keys()]).toEqual(["day"]);
});

it("finishes before the widget deadline even if the credential store hangs", async () => {
  jest.mocked(client.getTokens).mockReturnValue(new Promise(() => {}));
  jest.mocked(widgetSession).mockReturnValue(new Promise(() => {}));
  await refresh();
  await jest.advanceTimersByTimeAsync(27001);
  expect(read().loading).toBe(false);
  expect(read().snapshot).toBeUndefined();
});

it("does not resurrect a revoked snapshot on the next offline refresh", async () => {
  await refresh();
  load.mockRejectedValueOnce(new WidgetError(403));
  expect((await refresh()).snapshot).toBeUndefined();
  jest.mocked(widgetSession).mockRejectedValue(new Error("offline"));
  expect((await refresh()).snapshot).toBeUndefined();
});
