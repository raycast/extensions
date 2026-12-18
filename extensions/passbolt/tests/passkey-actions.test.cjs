const assert = require("node:assert/strict");
const { test } = require("node:test");
const load = require("./load-typescript.cjs");

const component = (members) => Object.assign((props) => ({ type: "mock", props }), members);
const api = {
  useNavigation: () => ({ pop() {} }),
  getPreferenceValues: () => ({ passboltUrl: "https://vault.example.com/team/" }),
  Toast: { Style: {} },
  showToast: async () => ({}),
  Keyboard: { Shortcut: { Common: {} } },
  Icon: {},
  Color: {},
  List: { Item: "Row" },
  Detail: component({ Metadata: component({ Label: "Label", Separator: "Separator" }) }),
  ActionPanel: component({ Section: "Section" }),
  Action: component({ Push: "Push", OpenInBrowser: "Open", CopyToClipboard: "Copy", SubmitForm: "Submit" }),
  Form: component({ Description: "Description", TextField: "Field" }),
};
const { PasskeyListItem, PasskeyHelp } = load("src/passkey-item.tsx", {
  "@raycast/api": api,
  react: { useRef: (current) => ({ current }), useState: () => [undefined, () => {}] },
});

// Inspect the actual React action trees without a Raycast process.
function elements(node) {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node?.props) return [];
  if (typeof node.type === "function") return elements(node.type(node.props));
  return [node, ...elements(node.props.children), ...elements(node.props.actions)];
}

const item = {
  id: "one",
  username: "Ada",
  passkey: { domain: "example.com", prfSupport: true },
  permission: { type: 1 },
  uris: [
    "https://login.example.com/start",
    "https://unrelated.test",
    "http://example.com",
    "https://vault.example.com/",
    "file:///tmp/test",
  ],
};

test("passkey list and detail actions expose only safe account data, including on read-only shares", () => {
  const list = elements(PasskeyListItem({ item }));
  const details = list.find((node) => node.props.title === "Show Passkey Details");
  assert.ok(details);
  for (const actions of [list, elements(details.props.target)]) {
    const copies = actions.filter((node) => node.type === "Copy").map((node) => node.props.content);
    assert.deepEqual(copies, [
      "Ada",
      "https://login.example.com/start",
      "https://vault.example.com/team/app/passwords/view/one",
    ]);
    assert.ok(!actions.some((node) => /Edit Passkey|Password|Paste|Reveal|Export/.test(node.props.title)));
    assert.deepEqual(
      actions.filter((node) => node.type === "Open").map((node) => node.props.url),
      [copies[1], copies[2], "https://www.passbolt.com/docs/user/basic-features/browser/passkeys-for-websites/"],
    );
  }
  assert.ok(
    elements(PasskeyListItem({ item: { ...item, canEditPasskey: true, permission: { type: 7 } } })).some(
      (node) => node.props.title === "Edit Passkey Details",
    ),
  );
});

test("setup opens only an explicit eligible website and leaves registration to Passbolt", async () => {
  const opened = [];
  api.open = async (url) => opened.push(url);
  const target = elements(PasskeyHelp()).find((node) => node.type === "Push").props.target;
  const submit = elements(target).find((node) => node.type === "Submit").props.onSubmit;
  for (const website of [
    "http://example.com",
    "https://127.0.0.1",
    "https://vault.example.com",
    "https://me:password@example.com",
    "javascript:alert(1)",
    "login.example.com",
  ]) {
    await submit({ website });
  }
  assert.deepEqual(opened, ["https://login.example.com/"]);
});

test("rapid favorite actions send one request and refresh once", async () => {
  let calls = 0,
    refreshes = 0;
  const list = elements(
    PasskeyListItem({
      item,
      client: {
        toggleFavorite: async () => {
          calls++;
        },
      },
      refresh: () => refreshes++,
    }),
  );
  const favorite = list.find((node) => node.props.title === "Add to Favorites").props.onAction;
  await Promise.all([favorite(), favorite()]);
  assert.equal(calls, 1);
  assert.equal(refreshes, 1);
});

test("invalid vault preferences never produce a broken permalink or a site launch", () => {
  const original = api.getPreferenceValues;
  try {
    api.getPreferenceValues = () => ({ passboltUrl: "::bad" });
    const list = elements(PasskeyListItem({ item }));
    assert.ok(
      !list.some(
        (node) =>
          node.props.title === "Copy Permalink" ||
          node.props.title === "Manage in Passbolt" ||
          node.props.url?.startsWith("https://login.example.com"),
      ),
    );
  } finally {
    api.getPreferenceValues = original;
  }
});
