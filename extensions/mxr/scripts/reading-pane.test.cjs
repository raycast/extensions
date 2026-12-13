const { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { after, afterEach, beforeEach, test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const React = require("react");
const ts = require("typescript");

const dataDirectory = mkdtempSync(join(tmpdir(), "mxr-reading-pane-tests-"));
writeFileSync(join(dataDirectory, "bridge-port"), "42772");
after(() => rmSync(dataDirectory, { recursive: true, force: true }));

for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = (loaded, filename) => {
    const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        jsx: ts.JsxEmit.ReactJSX,
      },
      fileName: filename,
    });
    loaded._compile(outputText, filename);
  };
}

function host(name, statics = {}) {
  const component = (props) => React.createElement(name, props);
  return Object.assign(component, statics);
}

const metadata = (prefix) =>
  host(`${prefix}.Metadata`, {
    Label: host(`${prefix}.Metadata.Label`),
    Separator: host(`${prefix}.Metadata.Separator`),
    TagList: host(`${prefix}.Metadata.TagList`, { Item: host(`${prefix}.Metadata.TagList.Item`) }),
  });

// A row's `detail` and `actions` are props, but Raycast mounts them.
const ListItem = ({ detail, actions, ...props }) =>
  React.createElement("List.Item", props, detail, actions);
ListItem.Detail = host("List.Item.Detail", { Metadata: metadata("List.Item.Detail") });
const DetailView = ({ metadata: panel, actions, ...props }) =>
  React.createElement("Detail", props, panel, actions);
DetailView.Metadata = metadata("Detail");

const cacheNamespaces = new Map();
function cacheBucket(namespace = "") {
  let bucket = cacheNamespaces.get(namespace);
  if (!bucket) {
    bucket = { store: new Map(), listeners: new Set() };
    cacheNamespaces.set(namespace, bucket);
  }
  return bucket;
}
class Cache {
  constructor(options) {
    this.namespace = options?.namespace ?? "";
  }
  get(key) {
    return cacheBucket(this.namespace).store.get(key);
  }
  set(key, value) {
    const bucket = cacheBucket(this.namespace);
    bucket.store.set(key, value);
    for (const listener of bucket.listeners) listener(key, value);
  }
  has(key) {
    return cacheBucket(this.namespace).store.has(key);
  }
  remove(key) {
    const bucket = cacheBucket(this.namespace);
    const removed = bucket.store.delete(key);
    for (const listener of bucket.listeners) listener(key, undefined);
    return removed;
  }
  subscribe = (listener) => {
    const bucket = cacheBucket(this.namespace);
    bucket.listeners.add(listener);
    return () => {
      bucket.listeners.delete(listener);
    };
  };
}

const names = new Proxy({}, { get: (_, name) => String(name) });
const raycast = {
  Action: host("Action", {
    Push: host("Action.Push"),
    OpenInBrowser: host("Action.OpenInBrowser"),
    CopyToClipboard: host("Action.CopyToClipboard"),
  }),
  ActionPanel: host("ActionPanel", {
    Section: host("ActionPanel.Section"),
    Submenu: host("ActionPanel.Submenu"),
  }),
  Alert: { ActionStyle: names },
  Cache,
  Color: names,
  Detail: DetailView,
  Form: host("Form"),
  Icon: names,
  LaunchType: names,
  List: host("List", {
    Dropdown: host("List.Dropdown", {
      Item: host("List.Dropdown.Item"),
      Section: host("List.Dropdown.Section"),
    }),
    EmptyView: host("List.EmptyView"),
    Item: ListItem,
    Section: host("List.Section"),
  }),
  Toast: { Style: names },
  confirmAlert: async (alert) => {
    alerts.push(alert);
    return confirmChange;
  },
  environment: { appearance: "dark", launchType: "userInitiated" },
  getPreferenceValues: () => ({ dataDirectory }),
  showToast: async () => {
    const toast = { hide: async () => undefined };
    toasts.push(toast);
    return toast;
  },
};

const loadModule = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "@raycast/api") return raycast;
  return loadModule.call(this, request, parent, isMain);
};

const consoleError = console.error;
console.error = (...args) => {
  if (!String(args[0]).includes("react-test-renderer is deprecated")) consoleError(...args);
};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { act, create } = require("react-test-renderer");

const { default: Inbox } = require("../src/inbox.tsx");
const { default: Messages } = require("../src/messages.tsx");
const { default: Updates } = require("../src/updates.tsx");
const { default: Reading } = require("../src/reading.tsx");
const { default: Todo } = require("../src/todo.tsx");
const { fullDate, when: formatArrival } = require("../src/components/time.ts");
const { ThreadDetail } = require("../src/components/ThreadDetail.tsx");
const { senderFace } = require("../src/components/faces.ts");
const { fileSize } = require("../src/components/threadFacts.ts");
const { keyFor } = require("../src/components/keys.ts");

const PAST_READ_DELAY_MS = 800;
const when = "2026-11-10T09:00:00Z";

const thread = {
  thread: { id: "t1", account_id: "a1", subject: "Quarterly report", message_count: 1 },
  messages: [
    {
      id: "m1",
      account_id: "a1",
      thread_id: "t1",
      sender: "Ada Lovelace",
      sender_detail: "ada@example.test",
      subject: "Quarterly report",
      snippet: "The numbers",
      date: when,
      unread: true,
      starred: false,
      has_attachments: true,
      to: [{ name: "BK", email: "bk@example.test" }],
      labels: [
        { id: "l1", name: "INBOX", kind: "system", color: null },
        { id: "l2", name: "Finance", kind: "user", color: "#fb4c2f" },
        { id: "l3", name: "Clients", kind: "folder", color: "not-a-colour" },
      ],
    },
  ],
  bodies: [
    {
      message_id: "m1",
      text_plain: "The body of the newest message.",
      attachments: [
        { id: "f1", filename: "report.pdf", size_bytes: 86016, content_id: null },
        { id: "f2", filename: "logo.png", size_bytes: 2048, content_id: "logo@mail" },
      ],
    },
  ],
};

const mailRow = { ...thread.messages[0], message_count: 1 };
const personRow = {
  id: "person:ada@example.test",
  account_id: "a1",
  kind: "person",
  title: "Ada Lovelace",
  person: { id: "ada@example.test", name: "Ada Lovelace", addresses: ["ada@example.test"] },
  topics: [{ thread_id: "t1", subject: "Quarterly report", reply_to_message_id: "m1" }],
  last_at: when,
  unread: true,
  overdue: true,
  why: "Here because she asked you a question.",
};
const updateLine = {
  id: "u1",
  account_id: "a1",
  source_name: "Build bot",
  sender_email: "bot@example.test",
  fact: "Run failed",
  count: 1,
  latest_at: when,
  latest_thread_id: "t1",
  thread_ids: ["t1"],
  why: "Here because it is automated.",
};
const readingItem = {
  item_key: "m1:0",
  account_id: "a1",
  thread_id: "t1",
  title: "An essay",
  source: "The Letter",
  sender_email: "letter@example.test",
  minutes: 4,
  progress: 0.5,
  on_later: false,
  why: "Here because you subscribed.",
  arrived_at: when,
};
const payment = {
  id: "bill1",
  account_id: "a1",
  title: "Pay registration fee",
  when_label: "act now",
  resolution: {
    id: "receipt1",
    thread_id: "receipt-thread",
    action: "complete",
    status: "pending",
    quote: "We received your payment for registration 42.",
  },
};
const completionPath = "/api/v1/mail/todos/bill1/resolution";

const routes = {
  "/api/v1/auth/local-token": { token: "test-token" },
  "/api/v1/platform/accounts": {
    accounts: [
      { account_id: "a1", key: "work", email: "me@work.test", name: "Work", enabled: true },
    ],
  },
  "/api/v1/mail/mailbox": { mailbox: { groups: [{ rows: [mailRow] }], counts: { total: 1 } } },
  "/api/v1/mail/people": {
    messages: {
      your_turn: [personRow],
      pinned: [],
      recent: [],
      quiet: [],
      recent_total: 0,
      quiet_total: 0,
      row_count: 1,
    },
  },
  "/api/v1/mail/updates": { digest: { needs_a_look: [updateLine], changed: [], routine: [] } },
  "/api/v1/mail/todos": {
    runway: {
      now: [
        {
          id: "todo1",
          account_id: "a1",
          title: "RSVP to dinner",
          counterparty: "Ada Lovelace",
          when_label: "act now",
          source_date: when,
          source_filed_at: "2026-11-11T15:00:00Z",
          thread_id: "t1",
        },
        payment,
      ],
      coming_up: [],
      later: [],
      whenever: [{ id: "todo2", account_id: "a1", title: "Buy stamps", when_label: "no date" }],
    },
  },
  "/api/v1/mail/reading": {
    edition: {
      bands: [{ band: "earlier", label: "Earlier", items: [readingItem] }],
      later: [],
      later_count: 0,
    },
  },
  "/api/v1/mail/threads/t1": thread,
  "/api/v1/mail/codes": { codes: [] },
  "/api/v1/mail/mutations/read": {},
};

let requests;
let alerts;
let toasts;
let confirmChange;
let completionResult;
const originalFetch = global.fetch;
const mounted = [];
beforeEach(() => {
  requests = [];
  alerts = [];
  toasts = [];
  confirmChange = false;
  completionResult = { summary: "Complete the registration fee task.", changed: [payment] };
  cacheNamespaces.clear();
  global.fetch = async (input, init = {}) => {
    const { pathname } = new URL(input);
    requests.push({ method: init.method ?? "GET", path: pathname, body: init.body });
    if (pathname === completionPath) return Response.json({ change: completionResult });
    if (!(pathname in routes)) throw new Error(`Unexpected bridge request: ${pathname}`);
    return Response.json(routes[pathname]);
  };
});
afterEach(async () => {
  await act(async () => mounted.splice(0).forEach((view) => view.unmount()));
  global.fetch = originalFetch;
});

const settle = (ms = 50) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

async function mount(element) {
  let view;
  await act(async () => {
    view = create(element);
  });
  mounted.push(view);
  await settle();
  return view;
}

const paneAction = (view) =>
  view.root.find((node) => node.type === "Action" && /Reading Pane$/.test(node.props.title ?? ""));
const readRequests = () => requests.filter(({ path }) => path.endsWith("/mutations/read"));
const threadRequests = () => requests.filter(({ path }) => path === "/api/v1/mail/threads/t1");

for (const [name, Command, rowId] of [
  ["Inbox", Inbox, "t1"],
  ["Messages", Messages, "turn-a1-person:ada@example.test"],
  ["Updates", Updates, "u1"],
  ["Reading", Reading, "earlier-m1:0"],
]) {
  test(`${name}: the pane shows the newest message and leaves it unread`, async () => {
    const view = await mount(React.createElement(Command));
    const list = () => view.root.findByType("List");
    await act(async () => list().props.onSelectionChange(rowId));
    await settle();
    assert.equal(threadRequests().length, 0, "a hidden pane fetches nothing");

    await act(async () => paneAction(view).props.onAction());
    await settle(PAST_READ_DELAY_MS);

    assert.equal(list().props.isShowingDetail, true);
    const pane = view.root.findByType("List.Item.Detail");
    assert.match(pane.props.markdown, /The body of the newest message\./);
    assert.ok(threadRequests().every(({ method }) => method === "GET"));
    assert.ok(threadRequests().length > 0, "the selected row's conversation is fetched");
    assert.deepEqual(readRequests(), [], "showing the pane must not mark mail read");
  });
}

test("opening the reader does mark the conversation read", async () => {
  await mount(React.createElement(ThreadDetail, { threadId: "t1", webPath: "/m/inbox/t1" }));
  await settle(PAST_READ_DELAY_MS);
  assert.equal(readRequests().length, 1);
  assert.deepEqual(JSON.parse(readRequests()[0].body), { message_ids: ["m1"], read: true });
});

test("To Do shows when the source arrived and left the inbox alongside the action date", async () => {
  const view = await mount(React.createElement(Todo));
  const rows = view.root.findAllByType("List.Item");
  const rsvp = rows.find((row) => row.props.title === "RSVP to dinner");
  assert.equal(
    rsvp.props.subtitle,
    `Left the inbox ${formatArrival("2026-11-11T15:00:00Z")} · Ada Lovelace`,
  );
  assert.ok(rsvp.props.accessories.some(({ text }) => text === "act now"));
  assert.ok(
    rsvp.props.accessories.some(
      ({ text, tooltip }) =>
        text === formatArrival(when) && tooltip === `Received\n${fullDate(when)}`,
    ),
  );
  const manual = rows.find((row) => row.props.title === "Buy stamps");
  assert.equal(manual.props.subtitle, undefined);
  assert.deepEqual(
    manual.props.accessories.map(({ text }) => text).filter((text) => text != null),
    ["no date"],
  );
});

test("To Do previews the quoted receipt before accepting completion and offers undo", async () => {
  const view = await mount(React.createElement(Todo));
  const bill = view.root
    .findAllByType("List.Item")
    .find((row) => row.props.title === payment.title);
  const review = bill
    .findAllByType("Action")
    .find((action) => action.props.title === "Review Completion");
  const resolutionRequests = () =>
    requests.filter(({ path }) => path === completionPath).map(({ body }) => JSON.parse(body));
  assert.equal(bill.props.subtitle, "Completion evidence");

  await act(async () => review.props.onAction());
  assert.ok(alerts[0].message.includes(payment.resolution.quote));
  assert.deepEqual(resolutionRequests(), [
    { action: "accept", suggestion_id: "receipt1", dry_run: true },
  ]);

  confirmChange = true;
  await act(async () => review.props.onAction());
  const toast = toasts.find((candidate) => candidate.primaryAction?.title === "Undo");
  assert.equal(toast.title, "Completed");
  await act(async () => toast.primaryAction.onAction(toast));
  assert.deepEqual(resolutionRequests().slice(1), [
    { action: "accept", suggestion_id: "receipt1", dry_run: true },
    { action: "accept", suggestion_id: "receipt1", dry_run: false },
    { action: "undo", suggestion_id: "receipt1", dry_run: false },
  ]);
});

test("To Do skips confirmation when the completion is already accepted", async () => {
  const view = await mount(React.createElement(Todo));
  const review = view.root
    .findAllByType("Action")
    .find((action) => action.props.title === "Review Completion");
  completionResult = { summary: "This resolution was already accepted.", changed: [] };
  confirmChange = true;

  await act(async () => review.props.onAction());
  assert.deepEqual(alerts, []);
  assert.equal(toasts.at(-1).message, completionResult.summary);
  assert.deepEqual(
    requests.filter(({ path }) => path === completionPath).map(({ body }) => JSON.parse(body)),
    [{ action: "accept", suggestion_id: "receipt1", dry_run: true }],
  );
});

test("initials are drawn locally and survive a hostile sender name", () => {
  global.fetch = async () => assert.fail("initials must not touch the network");
  for (const [name, email, expected] of [
    ["Ada Lovelace", "ada@example.test", "AL"],
    ["<b>&amp;", "x@example.test", "BA"],
    ["&", "ada@example.test", "A"],
    ["<>", null, "?"],
    [null, "no-reply@example.test", "NR"],
    ["sales@example.test", null, "S"],
  ]) {
    const face = senderFace(name, email);
    assert.match(face, /^data:image\/svg\+xml,/);
    const svg = decodeURIComponent(face.slice("data:image/svg+xml,".length));
    assert.equal(svg.match(/<text[^>]*>([^<&]*)<\/text>/)?.[1], expected, String(name));
  }
});
