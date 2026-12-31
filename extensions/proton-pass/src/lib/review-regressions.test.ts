import assert from "node:assert/strict";
import * as fs from "node:fs";
import { readFileSync } from "node:fs";
import * as afs from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { join } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as refresh from "./refresh";
import * as itemCounts from "./item-counts";
import * as download from "./download";
import * as vaultSharing from "./vault-sharing";
import * as format from "./format";
import * as shortcuts from "./shortcuts";
import * as fillSequence from "./fill-sequence";
import * as keyPress from "./key-press";
import * as sharedItems from "./shared-items";
import * as totp from "./totp";
import * as folders from "./folders";
import * as artifact from "./core/artifact";
import * as cliVersion from "./core/cli-version";
import * as installer from "./core/installer";
import * as which from "./core/which";
import * as sessionLock from "./core/session-lock";
import * as unlock from "./core/unlock";
import * as itemFields from "./item-fields";
import * as lockDelay from "./lock-delay";
import * as generatorDefaults from "./generator-defaults";
import { getPanelRows } from "./item-panel";
import { normalizeItemDetail } from "./pass-cli-normalize";
import * as types from "./types";
import { Item, ItemDetail, PassCliError, Vault } from "./types";

type Element = { props: Record<string, unknown> };
type Component = (props: Record<string, unknown>) => Element;

// What item lists hand their folders: the folder views themselves are tested on their own.
const folderViewStub = {
  createFolderSource: () => ({ get: () => undefined, set: () => undefined, subscribe: () => () => undefined }),
  FolderView: () => null,
};

// What views hand a locked session: the Session Locked screen itself is tested on its own.
const sessionLockStub = { SessionLockedView: function SessionLockedView() {} };

// Run the real UI callbacks with Raycast services replaced; no account or clipboard access.
/**
 * The views wait for the session check through pass-cli.ts, which waits longer for a session with a lock code. Stubs of
 * it that don't say wait as for a session without one: SESSION_CHECK_WAIT_MS, and no lock check in Get TOTP Code.
 */
function withSessionWaits(name: string, service: unknown): unknown {
  if ((name !== "./pass-cli" && name !== "./lib/pass-cli") || !service || typeof service !== "object") return service;
  const stub = service as Record<string, unknown>;
  const waits: Record<string, unknown> = {
    waitForSessionCheck: (check: Promise<unknown>) => refresh.withTimeout(check, stub.SESSION_CHECK_WAIT_MS as number),
    lockedSessionError: async () => undefined,
  };
  return new Proxy(stub, { get: (target, key: string) => (key in target ? target[key] : waits[key]) });
}

function loadView(
  file: string,
  services: Record<string, unknown>,
  globals: Record<string, unknown> = {},
): Record<string, Component> {
  const module = { exports: {} };
  const jsx = (_type: unknown, props: Element["props"]) => ({ props });
  const source = readFileSync(join(process.cwd(), "src/lib", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  runInNewContext(outputText, {
    module,
    exports: module.exports,
    require: (name: string) => {
      if (name in services) return withSessionWaits(name, services[name]);
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "./shared-items") return sharedItems;
      if (name === "./format") return format;
      if (name === "./totp") return totp;
      if (name === "./item-fields") return itemFields;
      if (name === "./folders" || name === "./lib/folders") return folders;
      if (name === "./folder-view") return folderViewStub;
      if (name === "./session-lock-view") return sessionLockStub;
      if (name === "./core/unlock") return unlock;
      if (name === "./core/session-lock") return sessionLock;
      if (name === "./lock-delay") return lockDelay;
      if (name === "./types") return types;
      if (name === "./download") return download;
      if (name === "node:fs/promises") return afs;
      if (name === "./sort" || name === "./lib/sort") return sort;
      if (name === "./vault-dropdown" || name === "./lib/vault-dropdown") return vaultDropdown;
      if (name === "./lib/item-counts") return itemCounts;
      if (name === "./lib/shared-items") return sharedItems;
      throw new Error(`Unexpected dependency: ${name}`);
    },
    URL,
    Error,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => undefined,
    process: { platform: "darwin", env: { PATH: "" } },
    console: { error: () => undefined },
    ...globals,
  });
  return module.exports;
}

// The real sorting, with the Sort By preference at its default.
const sort = loadView("sort.tsx", {
  "@raycast/api": { Icon: {}, getPreferenceValues: () => ({}) },
  "@raycast/utils": { useFrecencySorting: (data: unknown[]) => ({ data, visitItem: () => undefined }) },
  "./shortcuts": shortcuts,
});

/** An order chosen in a window, shared by the lists opened from it (see createSortChoice). */
type SortChoice = { get(): string; set(order: string): void; subscribe(listener: () => void): () => void };
const choiceOf = (order: string) => (sort.createSortChoice as unknown as (order: string) => SortChoice)(order);

// The vault menu's element isn't rendered here: only its constant and props matter.
const vaultDropdown = loadView("vault-dropdown.tsx", {
  react: { useRef: (current: unknown) => ({ current }) },
  "@raycast/api": { List: {}, Icon: {} },
  "./item-counts": itemCounts,
});

function actions(element: unknown): Element["props"][] {
  if (!element || typeof element !== "object" || !("props" in element)) return [];
  const props = (element as Element).props;
  return [props, ...[props.children].flat(Infinity).flatMap(actions)];
}

test("autofill targets the app Raycast was opened from, rejects Raycast, and keeps Raycast open meanwhile", async () => {
  const externalApp = { name: "Example", bundleId: "com.example.app" };
  const raycast = { name: "Raycast", bundleId: "com.raycast.macos" };
  for (const initialApp of [externalApp, raycast, undefined]) {
    let closed = false;
    const { getTargetApp } = loadView("autofill.ts", {
      "@raycast/api": {
        PopToRootType: { Suspended: "suspended" },
        // Raycast closes only to fill, once the item is loaded: its toast shows the loading meanwhile.
        closeMainWindow: async () => {
          closed = true;
        },
        getFrontmostApplication: async () => initialApp,
      },
      "@raycast/utils": {},
      "./fill-sequence": fillSequence,
      "./key-press": keyPress,
    }) as unknown as { getTargetApp: () => Promise<typeof externalApp> };
    if (initialApp === externalApp) {
      const target = await getTargetApp();
      assert.equal(target.bundleId, externalApp.bundleId);
      assert.equal(target.name, externalApp.name);
    } else {
      await assert.rejects(getTargetApp(), /Couldn't find the app to fill/);
    }
    assert.equal(closed, false);
  }
});

const item: Item = {
  shareId: "vault",
  itemId: "login",
  title: "Example",
  type: "login",
  vaultName: "Personal",
  hasTotp: false,
  hasPassword: true,
  email: "test@example.com",
};

function itemActions(
  primaryAction?: string,
  selectedItem: Item = item,
  detail?: ItemDetail,
  {
    canFillFrontmostApp = true,
    isInList = true,
    // By default the item's details are already loaded.
    store,
    onLoggedOut,
    download: downloadFile,
  }: {
    canFillFrontmostApp?: boolean;
    isInList?: boolean;
    store?: { peek: () => ItemDetail | undefined; load?: () => Promise<ItemDetail> };
    onLoggedOut?: () => void;
    /** By default a download succeeds, into /Downloads. */
    download?: () => Promise<string>;
  } = {},
) {
  const events: string[] = [];
  const fills: { values: string[]; target: unknown }[] = [];
  const contents: string[] = [];
  const concealed: boolean[] = [];
  const huds: string[] = [];
  const toasts: {
    style: string;
    title: string;
    message?: string;
    primaryAction?: { title: string; onAction: () => void };
  }[] = [];
  const pushed: unknown[] = [];
  const downloads: string[][] = [];
  const shownInFinder: string[] = [];
  const pop = () => events.push("pop");
  const { ItemActions } = loadView("item-actions.tsx", {
    react: { memo: (component: Component) => component },
    "react/jsx-runtime": {
      jsx: (type: unknown, props: Element["props"]) => ({ type, props }),
      jsxs: (type: unknown, props: Element["props"]) => ({ type, props }),
    },
    "@raycast/api": {
      useNavigation: () => ({ push: (view: unknown) => pushed.push(view), pop }),
      Action: {},
      ActionPanel: {},
      Icon: {},
      Toast: { Style: { Animated: "animated", Success: "success", Failure: "failure" } },
      Keyboard: {
        Shortcut: {
          Common: {
            Copy: "copy-shortcut",
            CopyName: {
              macOS: { modifiers: ["cmd", "shift"], key: "." },
              Windows: { modifiers: ["ctrl", "alt"], key: "c" },
            },
          },
        },
      },
      getPreferenceValues: () => ({ primaryAction }),
      Clipboard: {
        copy: async (value: string, options?: { concealed?: boolean }) => {
          contents.push(value);
          concealed.push(Boolean(options?.concealed));
          events.push("copy");
        },
      },
      // Raycast's window stays open while a toast shows; a HUD closes it.
      showToast: async (toast: (typeof toasts)[number]) => {
        toasts.push(toast);
        events.push("toast");
      },
      showHUD: async (title: string) => {
        huds.push(title);
        events.push("hud");
      },
      showInFinder: async (path: string) => {
        shownInFinder.push(path);
        events.push("finder");
      },
    },
    "./pass-cli": {
      downloadAttachment: async (shareId: string, itemId: string, attachment: { id: string; name: string }) => {
        events.push("download");
        downloads.push([shareId, itemId, attachment.id]);
        return downloadFile ? downloadFile() : `/Downloads/${attachment.name}`;
      },
    },
    "./utils": { TOTP_ICON: "totp" },
    "./autofill": {
      canFillFrontmostApp,
      getTargetApp: async () => {
        events.push("target");
        return { name: "Example", bundleId: "com.example.app" };
      },
      fillApp: async (target: unknown, request: { values: string[] }) => {
        events.push("fill");
        fills.push({ ...request, target });
      },
    },
    "./format": { websiteLabels: () => [], toOpenableUrl: (url: string) => url },
    "./item-view": {},
    "./note-view": {},
    "./row-icons": { rowIcon: () => undefined },
    "./shortcuts": shortcuts,
    "./use-totp-code": { getCurrentTotpCode: async () => "123456" },
  });
  const panel = ItemActions({
    item: selectedItem,
    detail,
    store: store ?? {
      peek: () => {
        if (primaryAction === "fill") events.push("load");
        return detail ?? { ...selectedItem, password: "fake-secret" };
      },
    },
    isShowingDetail: true,
    // The item view has no details panel to toggle.
    onToggleDetail: isInList ? () => undefined : undefined,
    onUse: () => events.push("use"),
    onRefresh: () => events.push("refresh"),
    onLoggedOut: onLoggedOut
      ? () => {
          events.push("close");
          onLoggedOut();
        }
      : undefined,
  });
  return {
    entries: actions(panel),
    panel,
    events,
    fills,
    contents,
    concealed,
    huds,
    toasts,
    pushed,
    downloads,
    shownInFinder,
  };
}

/** The titles of the actions in each section of an item's menu, as Raycast shows them. */
function itemMenu(...args: Parameters<typeof itemActions>) {
  return [itemActions(...args).panel.props.children]
    .flat(Infinity)
    .filter(Boolean)
    .map((section) => ({
      title: (section as Element).props.title,
      actions: actions(section)
        .slice(1)
        .map((entry) => entry.title)
        .filter(Boolean),
    }));
}

test("Enter views details by default and copies or fills only when selected in preferences", async () => {
  const titles = (entries: Element["props"][]) => entries.filter((entry) => entry.title).map((entry) => entry.title);
  assert.equal(titles(itemActions().entries)[0], "View Details");
  const { entries, events } = itemActions("copy");
  assert.equal(titles(entries)[0], "Copy Password");
  await (entries.find((entry) => entry.title === "Copy Password")?.onAction as () => Promise<void>)();
  assert.deepEqual(events, ["copy", "use", "hud"]);
  const stale = itemActions("copy", { ...item, hasPassword: false });
  assert.equal(titles(stale.entries)[0], "View Details");
  const explicitCopy = stale.entries.find((entry) => entry.title === "Copy Password");
  assert.ok(explicitCopy);
  await (explicitCopy.onAction as () => Promise<void>)();
  assert.deepEqual(stale.events, ["copy", "use", "hud"]);
  assert.equal(titles(itemActions("copy", { ...item, type: "credit_card" }).entries)[0], "View Details");
  assert.equal(titles(itemActions("copy", { ...item, type: "note" }).entries)[0], "Show Note");
  const addedPassword = { ...item, password: "fake-secret" };
  assert.equal(titles(itemActions("copy", { ...item, hasPassword: false }, addedPassword).entries)[0], "Copy Password");
  assert.equal(titles(itemActions("copy", item, { ...item, password: undefined }).entries)[0], "View Details");

  const filling = itemActions("fill");
  assert.equal(titles(filling.entries)[0], "Fill Login");
  await (filling.entries.find((entry) => entry.title === "Fill Login")?.onAction as () => Promise<void>)();
  assert.deepEqual(Array.from(filling.fills[0].values), [item.email, "fake-secret"]);
  assert.deepEqual(filling.events, ["target", "load", "use", "fill"]);
  assert.equal((filling.fills[0].target as { bundleId: string }).bundleId, "com.example.app");
  assert.equal(titles(itemActions("fill", { ...item, hasPassword: false }).entries)[0], "View Details");
  assert.ok(titles(itemActions("fill", { ...item, hasPassword: false }).entries).includes("Paste Email"));
});

test("Enter's action stands alone at the top, each action shows once, and Fill Login heads the Paste section", () => {
  const login: Item = { ...item, username: "user", hasTotp: true, urls: ["https://example.com"] };
  const byDefault = itemMenu(undefined, login);
  assert.deepEqual(byDefault[0].actions, ["View Details"]);
  // Below Enter's action comes the first Copy action: Copy Username, as the username is the panel's first row.
  assert.equal(byDefault[1].actions[0], "Copy Username");
  assert.deepEqual(byDefault.find((section) => section.title === "Paste")?.actions, [
    "Fill Login",
    "Paste Username",
    "Paste Email",
    "Paste Password",
    "Paste TOTP Code",
  ]);
  const filling = itemMenu("fill", login);
  assert.deepEqual(filling[0].actions, ["Fill Login"]);
  assert.equal(filling[1].actions[0], "Copy Username");
  assert.equal(filling.find((section) => section.title === "Paste")?.actions[0], "Paste Username");
  for (const choice of [
    undefined,
    "details",
    "copy",
    "pastePassword",
    "fill",
    "copyTotp",
    "pasteTotp",
    "openWebsite",
  ]) {
    for (const selected of [login, { ...item, type: "note" as const, email: undefined, hasPassword: undefined }]) {
      const menu = itemMenu(choice, selected);
      assert.equal(menu[0].actions.length, 1);
      const titles = menu.flatMap((section) => section.actions);
      assert.equal(new Set(titles).size, titles.length, `${choice} shows an action twice: ${titles.join(", ")}`);
    }
  }
  // Without View Details, the item view's first Copy action takes Enter, alone too.
  assert.deepEqual(itemMenu(undefined, login, undefined, { isInList: false })[0].actions, ["Copy Password"]);
  const noteView = itemMenu(undefined, { ...item, type: "note" }, undefined, { isInList: false });
  assert.deepEqual(noteView[0].actions, ["Copy Note"]);
});

test("the Copy and Paste actions follow the rows of the details panel, Copy Title last, with their shortcuts kept", () => {
  const login: Item = { ...item, username: "user", hasTotp: true, urls: ["https://example.com"] };
  const menu = itemMenu(undefined, login);
  assert.deepEqual(menu[1].actions, ["Copy Username", "Copy Email", "Copy Password", "Copy TOTP Code", "Copy Title"]);
  assert.deepEqual(menu.find((section) => section.title === "Paste")?.actions, [
    "Fill Login",
    "Paste Username",
    "Paste Email",
    "Paste Password",
    "Paste TOTP Code",
  ]);
  const { entries } = itemActions(undefined, login);
  const shortcutOf = (title: string) => JSON.stringify(entries.find((entry) => entry.title === title)?.shortcut);
  assert.equal(shortcutOf("Copy Password"), JSON.stringify("copy-shortcut"));
  assert.equal(shortcutOf("Copy Username"), JSON.stringify(shortcuts.platformShortcut(["cmd", "shift"], "u")));
  assert.equal(shortcutOf("Copy Email"), JSON.stringify(shortcuts.platformShortcut(["cmd", "opt"], "c")));
  assert.equal(shortcutOf("Copy TOTP Code"), JSON.stringify(shortcuts.platformShortcut(["cmd"], "t")));
  assert.equal(shortcutOf("Paste Password"), JSON.stringify(shortcuts.platformShortcut(["cmd", "shift"], "p")));
  assert.equal(shortcutOf("Paste TOTP Code"), JSON.stringify(shortcuts.platformShortcut(["cmd", "shift"], "t")));

  // Every type's Copy actions come in the order of its rows, whose values they copy.
  const other = { ...item, email: undefined, hasPassword: undefined };
  const identity: ItemDetail = {
    ...other,
    type: "identity",
    fields: {
      fullName: "Alex Example",
      identityEmail: "alex@example.com",
      address: "12 Example Street, 75000 Paris",
      streetAddress: "12 Example Street",
      zipOrPostalCode: "75000",
      city: "Paris",
      firstName: "Alex",
      workEmail: "work@example.com",
    },
  };
  const cases: [Item, ItemDetail | undefined][] = [
    [login, undefined],
    [{ ...login, username: undefined }, undefined],
    [{ ...other, type: "note", hasNote: true }, undefined],
    [{ ...other, type: "credit_card" }, undefined],
    [identity, identity],
    [
      { ...other, type: "wifi" },
      { ...other, type: "wifi", fields: { ssid: "Example", wifiPassword: "secret" } },
    ],
    [
      { ...other, type: "alias" },
      { ...other, type: "alias", fields: { aliasAddress: "news@example.com" } },
    ],
    [
      { ...other, type: "ssh_key" },
      { ...other, type: "ssh_key", fields: { publicKey: "ssh-ed25519 AAAA" } },
    ],
  ];
  for (const [selected, detail] of cases) {
    const rows = getPanelRows({ item: selected, detail, isLoading: false }).main.map((row) => `Copy ${row.title}`);
    const copies = itemMenu(undefined, selected, detail)[1].actions.map(String);
    assert.deepEqual(
      copies.filter((title) => rows.includes(title)),
      rows.filter((title) => copies.includes(title)),
      `${selected.type}: ${copies.join(", ")}`,
    );
    assert.equal(copies[copies.length - 1], "Copy Title");
  }
  // The item view's Enter stays what it was: Copy Password, a note's Copy Note, or the type's first field.
  for (const [selected, enter] of [
    [login, "Copy Password"],
    [{ ...other, type: "note" as const, hasNote: true }, "Copy Note"],
    [{ ...other, type: "credit_card" as const }, "Copy Cardholder Name"],
  ] as const) {
    assert.deepEqual(itemMenu(undefined, selected, undefined, { isInList: false })[0].actions, [enter]);
  }
  // An identity's address parts have no row: they're copied right after the whole address.
  const identityCopies = itemMenu(undefined, identity, identity)[1].actions;
  assert.deepEqual(
    identityCopies.slice(identityCopies.indexOf("Copy Address"), identityCopies.indexOf("Copy First Name")),
    ["Copy Address", "Copy Street Address", "Copy ZIP or Postal Code", "Copy City"],
  );
});

test("Enter can paste the password, copy or paste the TOTP code, or open the website, which saved choices keep", async () => {
  const enter = (...args: Parameters<typeof itemActions>) => itemMenu(...args)[0].actions[0];
  const login: Item = { ...item, hasTotp: true, urls: ["https://example.com"] };
  assert.equal(enter("pastePassword", login), "Paste Password");
  assert.equal(enter("copyTotp", login), "Copy TOTP Code");
  assert.equal(enter("pasteTotp", login), "Paste TOTP Code");
  assert.equal(enter("openWebsite", login), "Open Website");
  // Where Raycast can't paste, Fill Login and the Paste choices copy instead.
  const windows = { canFillFrontmostApp: false };
  assert.equal(enter("pastePassword", login, undefined, windows), "Copy Password");
  assert.equal(enter("fill", login, undefined, windows), "Copy Password");
  assert.equal(enter("pasteTotp", login, undefined, windows), "Copy TOTP Code");
  // Without what the choice needs, an item opens its details and a note shows its note.
  const bare: Item = { ...item, hasPassword: false, hasTotp: false };
  for (const choice of ["pastePassword", "copyTotp", "pasteTotp", "openWebsite"]) {
    assert.equal(enter(choice, bare), "View Details");
    assert.equal(enter(choice, { ...bare, type: "note" }), "Show Note");
  }
  const pasting = itemActions("pastePassword", login);
  await (pasting.entries.find((entry) => entry.title === "Paste Password")?.onAction as () => Promise<void>)();
  assert.deepEqual(Array.from(pasting.fills[0].values), ["fake-secret"]);

  // Every choice in the preferences is one the menu knows, the saved values details, copy and fill included.
  const manifest = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
  const choices = (
    manifest.preferences.find((preference: { name: string }) => preference.name === "primaryAction").data as {
      value: string;
    }[]
  ).map((choice) => choice.value);
  for (const saved of ["details", "copy", "fill"]) assert.ok(choices.includes(saved));
  // In the order of the actions: details, the Copy actions, Fill Login and the Paste actions, then the website.
  assert.deepEqual(choices, ["details", "copy", "copyTotp", "fill", "pastePassword", "pasteTotp", "openWebsite"]);
  for (const choice of choices) {
    assert.equal(enter(choice, login) === "View Details", choice === "details", `Enter ignores ${choice}`);
  }
});

test("copying and pasting item fields uses loaded values and omits fields removed since the cached listing", async () => {
  const loaded = { ...item, username: "new-user", email: "new@example.com", title: "New title" };
  const { entries, contents, fills } = itemActions(undefined, item, loaded);
  const pasteUsername = entries.find((entry) => entry.title === "Paste Username");
  assert.ok(pasteUsername);
  await (pasteUsername.onAction as () => Promise<void>)();
  assert.deepEqual(Array.from(fills[0].values), [loaded.username]);
  for (const title of ["Copy Username", "Copy Email", "Copy Title"]) {
    await (entries.find((entry) => entry.title === title)!.onAction as () => Promise<void>)();
  }
  assert.deepEqual(contents, [loaded.username, loaded.email, loaded.title]);
  const removed = itemActions(
    undefined,
    { ...item, username: "old-user" },
    { ...item, username: undefined, email: undefined },
  );
  assert.equal(
    removed.entries.some((entry) =>
      ["Copy Username", "Copy Email", "Paste Username", "Paste Email"].includes(String(entry.title)),
    ),
    false,
  );
});

test("cards, aliases, SSH keys and Wi-Fi networks copy their own fields, their secrets kept out of the history", async () => {
  const card: Item = { ...item, type: "credit_card", email: undefined, hasPassword: undefined };
  const titles = (entries: Element["props"][]) => entries.map((entry) => entry.title).filter(Boolean);
  // Until the details are loaded, the card's fields that are always shown are offered, like Copy Password.
  assert.deepEqual(
    titles(itemActions(undefined, card).entries)
      .filter((title) => String(title).startsWith("Copy "))
      .slice(0, 5),
    ["Copy Cardholder Name", "Copy Card Number", "Copy Expiration Date", "Copy Security Code", "Copy PIN"],
  );
  const loaded: ItemDetail = { ...card, fields: { cardNumber: "4242424242424242", expirationDate: "12/27" } };
  const { entries, contents, concealed } = itemActions(undefined, card, loaded);
  assert.equal(titles(entries).includes("Copy Security Code"), false);
  const copyNumber = entries.find((entry) => entry.title === "Copy Card Number");
  assert.equal(copyNumber?.shortcut, "copy-shortcut");
  await (copyNumber?.onAction as () => Promise<void>)();
  await (entries.find((entry) => entry.title === "Copy Expiration Date")?.onAction as () => Promise<void>)();
  assert.deepEqual(contents, ["4242424242424242", "12/27"]);
  assert.deepEqual(concealed, [true, false]);
  assert.equal(titles(entries).includes("Copy Password"), false);

  const wifi: Item = { ...card, type: "wifi" };
  const wifiActions = itemActions(undefined, wifi, { ...wifi, fields: { ssid: "Example", wifiPassword: "secret" } });
  assert.equal(wifiActions.entries.find((entry) => entry.title === "Copy Password")?.shortcut, "copy-shortcut");
  assert.equal(titles(wifiActions.entries).includes("Fill Login"), false);
  const alias: Item = { ...card, type: "alias" };
  const aliasActions = itemActions(undefined, alias, { ...alias, fields: { aliasAddress: "news@example.com" } });
  assert.equal(aliasActions.entries.find((entry) => entry.title === "Copy Alias Address")?.shortcut, "copy-shortcut");
});

test("Copy Password, the field Copy actions and Fill Login give secrets exactly as pass-cli prints them", async () => {
  // As `pass-cli item view` prints them, with spaces at their ends that are part of the secrets.
  const loaded = normalizeItemDetail(
    {
      id: "login",
      content: {
        title: "Example",
        content: { Login: { email: "test@example.com", password: " pass phrase " } },
        extra_fields: [{ name: "API Key", content: { Hidden: " key-123 " } }],
      },
    },
    "Personal",
    "vault",
  );
  const { entries, contents } = itemActions(undefined, item, loaded);
  for (const title of ["Copy Password", "Copy API Key"]) {
    await (entries.find((entry) => entry.title === title)?.onAction as () => Promise<void>)();
  }
  assert.deepEqual(contents, [" pass phrase ", " key-123 "]);

  const filling = itemActions("fill", item, loaded);
  await (filling.entries.find((entry) => entry.title === "Fill Login")?.onAction as () => Promise<void>)();
  assert.deepEqual(Array.from(filling.fills[0].values), ["test@example.com", " pass phrase "]);

  const wifi: Item = { ...item, type: "wifi", email: undefined, hasPassword: undefined };
  const network = normalizeItemDetail(
    { id: "wifi", content: { title: "Home", content: { Wifi: { ssid: "Example", password: " network secret " } } } },
    "Personal",
    "vault",
  );
  const wifiActions = itemActions(undefined, wifi, network);
  await (wifiActions.entries.find((entry) => entry.title === "Copy Password")?.onAction as () => Promise<void>)();
  assert.deepEqual(wifiActions.contents, [" network secret "]);
});

test("custom fields copy a TOTP field's current code, concealed, and a date as shown", async () => {
  const detail: ItemDetail = {
    ...item,
    customFields: [
      // RFC 6238 test secret ("12345678901234567890"), not a real account.
      { name: "Backup Code", value: "otpauth://totp/Example?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", type: "totp" },
      { name: "Renewal", value: "Jun 14, 2026", type: "date", section: "Contract" },
    ],
  };
  const { entries, contents, concealed } = itemActions(undefined, item, detail);
  for (const title of ["Copy Backup Code", "Copy Renewal"]) {
    await (entries.find((entry) => entry.title === title)?.onAction as () => Promise<void>)();
  }
  assert.match(contents[0], /^\d{6}$/);
  assert.equal(contents[1], "Jun 14, 2026");
  assert.deepEqual(concealed, [true, false]);
});

test("Copy Email and Copy Title have distinct Windows shortcuts", () => {
  const { entries } = itemActions();
  const shortcut = (title: string) =>
    (entries.find((entry) => entry.title === title)?.shortcut as { Windows: unknown }).Windows;
  assert.notEqual(JSON.stringify(shortcut("Copy Email")), JSON.stringify(shortcut("Copy Title")));
});

test("copying closes Raycast with a HUD like Raycast's own Copy actions, and keeps it open while loading or failing", async () => {
  const run = (entries: Element["props"][], title: string) =>
    (entries.find((entry) => entry.title === title)!.onAction as () => Promise<void>)();
  const loaded = itemActions();
  await run(loaded.entries, "Copy Password");
  assert.deepEqual(loaded.huds, ["Password Copied"]);
  assert.deepEqual(loaded.toasts, []);

  // The loading toast shows in Raycast's window, which the HUD closes once copied.
  const loading = itemActions(undefined, item, undefined, {
    store: { peek: () => undefined, load: async () => ({ ...item, password: "fake-secret" }) },
  });
  await run(loading.entries, "Copy Password");
  assert.deepEqual(loading.events, ["toast", "copy", "use", "hud"]);
  assert.equal(loading.toasts[0].title, "Loading Item…");

  // Nothing saved, or the item fails to load: Raycast stays open with the reason.
  const missing = itemActions(undefined, item, undefined, {
    store: { peek: () => ({ ...item, password: undefined }) },
  });
  await run(missing.entries, "Copy Password");
  const failing = itemActions(undefined, item, undefined, {
    store: {
      peek: () => undefined,
      load: async () => {
        throw new Error("Offline");
      },
    },
  });
  await run(failing.entries, "Copy Password");
  for (const { huds, contents } of [missing, failing]) {
    assert.deepEqual(huds, []);
    assert.deepEqual(contents, []);
  }
  const shown = (toasts: { style: string; title: string }[]) => toasts.map((toast) => `${toast.style}: ${toast.title}`);
  assert.deepEqual(shown(missing.toasts), ["failure: No Password Saved for This Item"]);
  assert.deepEqual(shown(failing.toasts), ["animated: Loading Item…", "failure: Failed to Copy Password"]);
  assert.equal(failing.toasts[1].message, "Offline");

  // The other copies close the same way, Copy Item Debug Info included.
  const all = itemActions(undefined, { ...item, username: "example-user", urls: ["https://example.com"] });
  for (const title of ["Copy Username", "Copy Email", "Copy Title", "Copy Website URL", "Copy Item Debug Info"]) {
    await run(all.entries, title);
  }
  assert.deepEqual(all.huds, ["Username Copied", "Email Copied", "Title Copied", "URL Copied", "Debug Info Copied"]);
  assert.deepEqual(all.toasts, []);
});

const attachments = [
  { id: "attachment-1", name: "passport.pdf", size: 1_258_291 },
  { id: "attachment-2", name: "contract.pdf" },
];

test("each attachment has a Download action, in a section of its own, once the item's details are loaded", () => {
  const detail = { ...item, attachments };
  const menu = itemMenu(undefined, item, detail);
  assert.deepEqual(menu.find((section) => section.title === "Attachments")?.actions, [
    "Download passport.pdf",
    "Download contract.pdf",
  ]);
  // After the item's own fields and websites, before the list's actions.
  const sections = menu.map((section) => section.title ?? section.actions[0]);
  assert.ok(sections.indexOf("Attachments") < sections.indexOf("Hide Details"));
  // The item's own view has them too.
  assert.ok(itemMenu(undefined, item, detail, { isInList: false }).some((section) => section.title === "Attachments"));
  // Which files an item has is only known with its details, like its custom fields.
  const listed = { ...item, hasAttachments: true };
  for (const loaded of [{ ...listed, attachments: [] }, { ...listed }, undefined]) {
    assert.equal(
      itemMenu(undefined, listed, loaded, { store: { peek: () => undefined } }).some(
        (section) => section.title === "Attachments",
      ),
      false,
    );
  }
});

test("Download saves the attachment and shows the file in the Finder, without opening it", async () => {
  const { entries, events, toasts, downloads, shownInFinder, huds } = itemActions(undefined, item, {
    ...item,
    attachments,
  });
  await (entries.find((entry) => entry.title === "Download contract.pdf")?.onAction as () => Promise<void>)();
  assert.deepEqual(downloads, [["vault", "login", "attachment-2"]]);
  assert.deepEqual(shownInFinder, ["/Downloads/contract.pdf"]);
  assert.deepEqual(events, ["toast", "download", "use", "toast", "finder"]);
  assert.deepEqual(
    toasts.map((toast) => `${toast.style}: ${toast.title}`),
    ["animated: Downloading contract.pdf…", "success: Downloaded contract.pdf"],
  );
  assert.deepEqual(huds, []);
});

test("a download that fails says why and shows nothing in the Finder, and a locked session offers to unlock it", async () => {
  const detail = { ...item, attachments };
  const run = (fixture: ReturnType<typeof itemActions>) =>
    (fixture.entries.find((entry) => entry.title === "Download passport.pdf")?.onAction as () => Promise<void>)();
  const failing = itemActions(undefined, item, detail, {
    download: async () => {
      throw new Error("Offline");
    },
  });
  await run(failing);
  assert.deepEqual(failing.shownInFinder, []);
  assert.deepEqual(failing.events, ["toast", "download", "toast"]);
  assert.deepEqual(
    failing.toasts.map((toast) => `${toast.style}: ${toast.title}`),
    ["animated: Downloading passport.pdf…", "failure: Failed to Download passport.pdf"],
  );
  assert.equal(failing.toasts[1].message, "Offline");

  const locked = itemActions(undefined, item, detail, {
    download: async () => {
      throw new PassCliError("Your pass-cli session is locked.", "session_locked");
    },
  });
  await run(locked);
  assert.deepEqual(locked.shownInFinder, []);
  assert.equal(locked.toasts[1].title, "Session Locked");
  assert.equal(locked.toasts[1].primaryAction?.title, "Unlock Session");
});

test("the debug info counts an item's attachments and never names them", async () => {
  const { entries, contents } = itemActions(undefined, { ...item, hasAttachments: true }, { ...item, attachments });
  await (entries.find((entry) => entry.title === "Copy Item Debug Info")?.onAction as () => Promise<void>)();
  const info = JSON.parse(contents[0]) as { hasAttachments?: boolean; attachmentsCount?: number };
  assert.equal(info.hasAttachments, true);
  assert.equal(info.attachmentsCount, 2);
  assert.equal(/passport|contract/.test(contents[0]), false);
});

test("the details show each attachment as a label that does nothing when clicked, unlike a website's", () => {
  type Typed = { type: unknown; props: Record<string, unknown> };
  const TagList = Object.assign(function TagList() {}, { Item: function TagListItem() {} });
  const Metadata = Object.assign(function Metadata() {}, {
    Label: function Label() {},
    Separator: function Separator() {},
    TagList,
  });
  const opened: string[] = [];
  const { renderItemMetadata } = loadView("item-detail-panel.tsx", {
    react: { memo: (component: Component) => component },
    "react/jsx-runtime": typedJsx,
    "@raycast/api": {
      Color: { SecondaryText: "secondary" },
      Detail: { Metadata },
      Icon: {},
      List: { Item: { Detail: { Metadata } } },
      open: (url: string) => opened.push(url),
    },
    "./item-panel": { getPanelRows },
    "./row-icons": { rowIcon: () => undefined },
    "./use-totp-code": { useTotpCode: () => ({}) },
    "./utils": { formatTotpCode: (code: string) => code, getItemIcon: () => "", totpProgressIcon: () => "" },
  }) as unknown as { renderItemMetadata: (metadata: unknown, item: Item, rows: unknown) => Typed };
  const login: Item = { ...item, urls: ["https://example.com"] };
  const rows = getPanelRows({ item: login, detail: { ...login, attachments }, isLoading: false });
  const children = [renderItemMetadata(Metadata, login, rows).props.children].flat(Infinity) as Typed[];
  const tags = (title: string) => {
    const row = children.find((child) => child?.type === TagList && child.props.title === title);
    return [row?.props.children].flat(Infinity) as Typed[];
  };
  assert.deepEqual(
    tags("Attachments").map((tag) => [tag.props.text, tag.props.color, typeof tag.props.onAction]),
    [
      ["passport.pdf · 1.2 MB", "secondary", "undefined"],
      ["contract.pdf", "secondary", "undefined"],
    ],
  );
  // A website's label opens it.
  (tags("Website")[0].props.onAction as () => void)();
  assert.deepEqual(opened, ["https://example.com"]);
});

test("the Primary Action choices that copy close Raycast with a HUD too, Windows' paste fallbacks included", async () => {
  const totpItem: Item = { ...item, hasTotp: true };
  const cases: [string, boolean, string][] = [
    ["copy", true, "Password Copied"],
    ["copyTotp", true, "TOTP Code Copied"],
    // Where Raycast can't paste, the Paste choices and Fill Login copy instead.
    ["pastePassword", false, "Password Copied"],
    ["fill", false, "Password Copied"],
    ["pasteTotp", false, "TOTP Code Copied"],
  ];
  for (const [primaryAction, canFillFrontmostApp, hud] of cases) {
    const { entries, huds, toasts } = itemActions(primaryAction, totpItem, undefined, { canFillFrontmostApp });
    await (entries.find((entry) => entry.title)!.onAction as () => Promise<void>)();
    assert.deepEqual(huds, [hud], primaryAction);
    assert.deepEqual(toasts, [], primaryAction);
  }
});

test("Paste Password has ⌘⇧P, which no other item action uses", () => {
  const listed: Item = {
    ...item,
    username: "example-user",
    hasTotp: true,
    hasNote: true,
    urls: ["https://example.com"],
  };
  const loaded: ItemDetail = {
    ...listed,
    password: "fake-secret",
    note: "Example note",
    customFields: [{ name: "PIN", value: "0000", type: "hidden" }],
  };
  const { entries } = itemActions(undefined, listed, loaded);
  const pastePassword = entries.find((entry) => entry.title === "Paste Password");
  assert.equal(
    JSON.stringify(pastePassword?.shortcut),
    JSON.stringify(shortcuts.platformShortcut(["cmd", "shift"], "p")),
  );
  for (const platform of ["macOS", "Windows"] as const) {
    const used = entries
      .filter((entry) => entry.shortcut)
      .map((entry) => JSON.stringify((entry.shortcut as Record<string, unknown>)[platform] ?? entry.shortcut));
    assert.equal(new Set(used).size, used.length, `${platform}: ${used.join(" ")}`);
  }
});

test("Show Note copying follows the Transient Clipboard preference and conceals by default", () => {
  for (const copyPasswordTransient of [undefined, true, false]) {
    const { NoteView } = loadView("note-view.tsx", {
      "@raycast/api": {
        Action: {},
        ActionPanel: {},
        Detail: {},
        getPreferenceValues: () => ({ copyPasswordTransient }),
      },
      "@raycast/utils": { usePromise: () => ({ data: { note: "fake note" }, isLoading: false }) },
      "./format": format,
    });
    const view = NoteView({ item: { ...item, type: "note" }, store: {} });
    const copy = actions(view.props.actions).find((entry) => entry.title === "Copy Note");
    assert.equal(copy?.content, "fake note");
    assert.equal(copy?.concealed, copyPasswordTransient ?? true);
  }
});

function hookHarness() {
  const slots: unknown[] = [];
  let cursor = 0;
  const effects: (() => void)[] = [];
  const cell = (initial: unknown) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = initial;
    return index;
  };
  return {
    effects,
    render(component: Component, props: Record<string, unknown>) {
      cursor = 0;
      return component(props);
    },
    react: {
      useState: (initial: unknown) => {
        // Like React, a function is called once for the initial value.
        const index = cursor in slots ? cell(undefined) : cell(typeof initial === "function" ? initial() : initial);
        return [
          slots[index],
          // Like React, an updater function receives the current value.
          (value: unknown) => {
            slots[index] = typeof value === "function" ? value(slots[index]) : value;
          },
        ];
      },
      useRef: (initial: unknown) => slots[cell({ current: initial })],
      useMemo: (factory: () => unknown, deps: unknown[]) => {
        const index = cursor++;
        const previous = slots[index] as { deps: unknown[]; value: unknown } | undefined;
        if (!previous || deps.some((dep, i) => dep !== previous.deps[i])) slots[index] = { deps, value: factory() };
        return (slots[index] as { value: unknown }).value;
      },
      useEffect: (effect: () => void) => {
        const index = cell(false);
        if (slots[index] === false) {
          effects.push(effect);
          slots[index] = true;
        }
      },
    },
  };
}

test("a failed full load keeps early vault items visible and offers a working Retry", async () => {
  const harness = hookHarness();
  const toasts: { title: string; message: string; primaryAction: { onAction: () => void } }[] = [];
  let calls = 0;
  const { SearchItemsView } = loadView("search-items-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      List: { Dropdown: { Section: {}, Item: {} } },
      Icon: {},
      getPreferenceValues: () => ({}),
      Toast: { Style: { Failure: "failure" } },
      showToast: async (toast: (typeof toasts)[number]) => {
        toasts.push(toast);
      },
    },
    "@raycast/utils": { usePromise: () => ({ isLoading: false }) },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listItems: async () => [item],
      listVaultsAndItems: async () => {
        calls++;
        throw new PassCliError("Network unavailable", "network_error");
      },
    },
    "./types": { PassCliError },
    "./cache": {
      getCachedItems: async () => null,
      getCachedVaults: async () => null,
      getCachedFolders: async () => null,
    },
    "./error-views": { renderErrorView: (type: unknown) => (type ? { props: { error: type } } : null) },
    "./login-view": {},
    "./format": {},
    "./item-list": {},
    "./refresh": refresh,
    "./item-counts": itemCounts,
  });
  const render = () => {
    return harness.render(SearchItemsView, { initialVault: { shareId: "vault", name: "Personal" } });
  };
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  assert.deepEqual(render().props.items, [item]);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].title, "Couldn't Load Items");
  assert.equal(toasts[0].message, "Network unavailable");
  assert.equal(calls, 1);
  toasts[0].primaryAction.onAction();
  await new Promise(setImmediate);
  assert.equal(calls, 2);
  assert.deepEqual(render().props.items, [item]);
});

test("the pass-cli not found screen opens the extension preferences first", async () => {
  let opened = 0;
  const { CliPathErrorView } = loadView("error-views.tsx", {
    react: {},
    "@raycast/api": {
      List: { EmptyView: {} },
      ActionPanel: {},
      Action: { OpenInBrowser: {} },
      Icon: {},
      Toast: { Style: {} },
      showToast: async () => undefined,
      openExtensionPreferences: async () => {
        opened++;
      },
    },
    "./types": { PassCliError, PROTON_PASS_CLI_DOCS: "https://example.com/docs" },
    "./cli": { clearCliCache: async () => undefined },
    "./core/cli-version": { MIN_PASS_CLI_VERSION: "2.5.1" },
    "./login-view": {},
  });

  // The empty view holds its actions in a prop rather than in its children.
  const emptyView = actions(CliPathErrorView({ errorType: "not_installed" })).find((props) => "description" in props);
  assert.equal(emptyView?.title, "Proton Pass CLI Not Found");
  const [fix, guide] = actions(emptyView?.actions).filter((props) => "title" in props);
  // The CLI Path preference is the fix, so its action is the one Enter runs.
  assert.equal(fix.title, "Open Extension Preferences");
  await (fix.onAction as () => Promise<void>)();
  assert.equal(opened, 1);
  assert.equal(guide.title, "Open Installation Guide");
  assert.equal(guide.url, "https://example.com/docs");
});

test("pass-cli missing, too old or unable to run at CLI Path shows its screen instead of the cached items, which can't load passwords or codes", async () => {
  for (const failure of [
    new PassCliError("pass-cli not found at '/example/pass-cli'.", "not_installed"),
    new PassCliError("CLI Path has pass-cli 2.4.2; 2.5.1 or later needed", "outdated_cli"),
    new PassCliError("CLI Path's /example/pass-cli can't run", "unrunnable_cli"),
  ]) {
    await assertCliPathScreen(failure);
  }
});

test("the vault list shows the CLI Path screens over saved vaults too, as the item list does", async () => {
  const render = async (failure: PassCliError) => {
    const harness = hookHarness();
    const { VaultsView } = loadView("vaults-view.tsx", {
      react: harness.react,
      "@raycast/api": {
        List: { Item: {}, EmptyView: {} },
        ActionPanel: {},
        Action: { Push: {}, CopyToClipboard: {}, OpenInBrowser: {} },
        Icon: {},
        Keyboard: { Shortcut: { Common: { Copy: {} } } },
        getPreferenceValues: () => ({}),
        useNavigation: () => ({ push: () => undefined }),
      },
      "./pass-cli": {
        // The session check doesn't report pass-cli failing to run: the listing does.
        endedSessionError: async () => undefined,
        listVaultSharing: async () => new Map(),
        listVaultsAndItems: async () => {
          throw failure;
        },
      },
      "./types": { PassCliError },
      "./search-items-view": {},
      "./error-views": { CliPathErrorView: () => null },
      "./login-view": {},
      "./cache": {
        getCachedItems: async () => null,
        getCachedFolders: async () => null,
        getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: true }),
        getCachedSharing: async () => null,
        setCachedSharing: async () => undefined,
        setCachedItems: async () => undefined,
        setCachedFolders: async () => undefined,
        setCachedVaults: async () => undefined,
      },
      "./item-counts": itemCounts,
      "./refresh": refresh,
      "./shortcuts": shortcuts,
      "./vault-sharing": vaultSharing,
    });
    harness.render(VaultsView, { startOnItems: false });
    const [load] = harness.effects;
    load();
    await new Promise(setImmediate);
    return harness.render(VaultsView, { startOnItems: false });
  };

  for (const failure of [
    new PassCliError("pass-cli not found at '/example/pass-cli'.", "not_installed"),
    new PassCliError("CLI Path has pass-cli 2.4.2; 2.5.1 or later needed", "outdated_cli"),
    new PassCliError("CLI Path's /example/pass-cli can't run", "unrunnable_cli"),
  ]) {
    assert.equal((await render(failure)).props.errorType, failure.type, failure.type);
  }
  // Offline, the saved vaults stay.
  assert.equal((await render(new PassCliError("Network error", "network_error"))).props.errorType, undefined);
});

async function assertCliPathScreen(failure: PassCliError) {
  const notFound = async (): Promise<never> => {
    throw failure;
  };
  const errorViews = { renderErrorView: (type: unknown) => (type ? { props: { error: type } } : null) };

  const search = hookHarness();
  const { SearchItemsView } = loadView("search-items-view.tsx", {
    react: search.react,
    "@raycast/api": {
      List: { Dropdown: { Section: {}, Item: {} } },
      Icon: {},
      getPreferenceValues: () => ({}),
      Toast: { Style: { Failure: "failure" } },
      showToast: async () => undefined,
    },
    "@raycast/utils": { usePromise: () => ({ isLoading: false }) },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listItems: notFound,
      listVaultsAndItems: notFound,
    },
    "./types": { PassCliError },
    "./cache": {
      getCachedItems: async () => ({ data: [item], isStale: true }),
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: true }),
    },
    "./error-views": errorViews,
    "./login-view": {},
    "./format": {},
    "./item-counts": itemCounts,
    "./item-list": {},
    "./refresh": refresh,
  });
  search.render(SearchItemsView, {});
  search.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  assert.equal(search.render(SearchItemsView, {}).props.error, failure.type);

  const totp = hookHarness();
  const { default: Command } = loadView("../get-totp.tsx", {
    react: totp.react,
    "@raycast/api": {
      List: { Section: {}, EmptyView: {} },
      Action: {},
      ActionPanel: {},
      Icon: {},
      Color: { Green: "green" },
      Keyboard: { Shortcut: { Common: { Refresh: {} } } },
      Toast: { Style: {} },
      showToast: async () => undefined,
      getPreferenceValues: () => ({}),
    },
    "./lib/pass-cli": { getTotp: notFound, listVaultsAndItems: notFound, localTotpCode: () => undefined },
    "./lib/types": { PassCliError },
    // Fixed-width digits are checked in format.test.ts; plain ones keep these assertions readable.
    "./lib/format": { itemKey: format.itemKey, monospace: (text: string) => text },
    "./lib/item-icon": { getListIcon: () => "" },
    "./lib/shortcuts": shortcuts,
    "@raycast/utils": {
      useFrecencySorting: (items: Item[]) => ({ data: items, visitItem: () => undefined }),
      useCachedState: (_key: string, initial: unknown) => [initial, () => undefined],
    },
    "./lib/utils": {
      getTotpRemainingSeconds: () => 30,
      totpProgressIcon: () => "",
      totpTimerColor: () => "",
      getItemIcon: () => "",
      formatTotpCode: (code: string) => code,
    },
    "./lib/cache": {
      getCachedItems: async () => ({ data: [{ ...item, hasTotp: true }] }),
      setCachedItems: async () => undefined,
      clearCache: async () => undefined,
    },
    "./lib/refresh": refresh,
    "./lib/error-views": errorViews,
  });
  totp.render(Command, {});
  totp.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  assert.equal(totp.render(Command, {}).props.error, failure.type);
}

test("item-list authentication failures clear saved session metadata on both listing paths", async () => {
  let clears = 0;
  const vault = { shareId: "vault", name: "Personal" };
  const api = loadView("pass-cli.ts", {
    "@raycast/api": { environment: { isDevelopment: false, supportPath: "/fixture" }, getPreferenceValues: () => ({}) },
    "node:os": { homedir: () => "/fixture" },
    "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
    "./cache": {
      clearCache: async () => {
        clears++;
      },
    },
    "./cli": { ensureCli: async () => "/fixture-cli" },
    "./core/adapter": {
      createPassCliAdapter: () => ({
        listVaults: async () => [vault],
        listItemShares: async () => [],
        listItems: async () => {
          throw new PassCliError("Session ended", "not_authenticated");
        },
      }),
    },
    "./core/login": { isDetachedLoginRunning: async () => false },
    "./mock-data": {},
    "./types": { PassCliError },
  }) as unknown as {
    listItems: (id: string, vaults: unknown[]) => Promise<unknown>;
    listVaultsAndItems: () => Promise<unknown>;
  };
  await assert.rejects(api.listItems("vault", [vault]), /Session ended/);
  await assert.rejects(api.listVaultsAndItems(), /Session ended/);
  assert.equal(clears, 2);
});

function passCliDownloading(isDevelopment: boolean) {
  const calls: string[][] = [];
  const written: string[][] = [];
  const api = loadView("pass-cli.ts", {
    "@raycast/api": { environment: { isDevelopment, supportPath: "/fixture" }, getPreferenceValues: () => ({}) },
    "node:os": { homedir: () => "/fixture" },
    "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
    "node:fs/promises": {
      writeFile: async (path: string, text: string) => {
        written.push([path, text]);
      },
    },
    "./cache": { clearCache: async () => undefined },
    "./cli": { ensureCli: async () => "/fixture-cli" },
    "./core/adapter": {
      createPassCliAdapter: () => ({
        downloadAttachment: async (...args: string[]) => {
          calls.push(args);
        },
      }),
    },
    "./core/login": { isDetachedLoginRunning: async () => false },
    // The file's place and name are tested on their own: here the name asked for is free.
    "./download": {
      saveDownload: async (folder: string, name: string, write: (path: string) => Promise<void>) => {
        await write(`${folder}/${name}`);
        return `${folder}/${name}`;
      },
    },
    "./mock-data": { MOCK_ATTACHMENT_TEXT: "Demo attachment" },
    "./types": { PassCliError },
  }) as unknown as {
    downloadAttachment: (shareId: string, itemId: string, attachment: { id: string; name: string }) => Promise<string>;
  };
  return { api, calls, written };
}

test("an attachment is downloaded by pass-cli into the Downloads folder, under its own name", async () => {
  const { api, calls, written } = passCliDownloading(false);
  const path = await api.downloadAttachment("vault", "login", { id: "attachment-1", name: "passport.pdf" });
  assert.equal(path, "/fixture/Downloads/passport.pdf");
  assert.deepEqual(calls, [["vault", "login", "attachment-1", "/fixture/Downloads/passport.pdf"]]);
  assert.deepEqual(written, []);
});

test("with the development data, a download writes a stand-in file and runs no pass-cli", async () => {
  const { api, calls, written } = passCliDownloading(true);
  const path = await api.downloadAttachment("vault", "login", { id: "attachment-1", name: "notes.txt" });
  assert.equal(path, "/fixture/Downloads/notes.txt");
  assert.deepEqual(calls, []);
  assert.deepEqual(written, [["/fixture/Downloads/notes.txt", "Demo attachment"]]);
});

function passCliWithAdapter(adapter: Record<string, unknown>) {
  return loadView("pass-cli.ts", {
    "@raycast/api": { environment: { isDevelopment: false, supportPath: "/fixture" }, getPreferenceValues: () => ({}) },
    "node:os": { homedir: () => "/fixture" },
    "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
    "./cache": { clearCache: async () => undefined },
    "./cli": { ensureCli: async () => "/fixture-cli" },
    "./core/adapter": { createPassCliAdapter: () => adapter },
    "./core/login": { isDetachedLoginRunning: async () => false },
    "./mock-data": {},
    "./types": { PassCliError },
  }) as unknown as {
    listVaultsAndItems: () => Promise<{
      vaults: Vault[];
      items: Item[];
      failedVaults: { vault: Vault; message: string; shareIds?: string[] }[];
      folders: { shareIds: string[]; folders: { shareId: string; path: { name: string }[] }[] };
    }>;
  };
}

test("items shared one by one are listed under Shared with Me, through their own share", async () => {
  const listed: string[] = [];
  const api = passCliWithAdapter({
    listVaults: async () => [{ shareId: "vault", name: "Personal" }],
    listItemShares: async () => ["item-share", "also-in-vault"],
    listItems: async (shareId: string, vaultName: string) => {
      listed.push(shareId);
      if (shareId === "vault") return [{ ...item, shareId, itemId: "in-vault", vaultName }];
      // The share printed can be the one of the vault the item comes from, which the user can't open.
      return [{ ...item, shareId: "owner-vault", itemId: shareId === "item-share" ? "shared" : "in-vault", vaultName }];
    },
  });
  const { vaults, items, failedVaults } = await api.listVaultsAndItems();
  assert.equal(listed.sort().join(), "also-in-vault,item-share,vault");
  assert.equal(vaults.map((vault) => vault.name).join(), "Personal,Shared with Me");
  assert.equal(
    items.map((entry) => `${entry.itemId} ${entry.shareId} ${entry.vaultName} ${entry.sharedWithMe === true}`).join(),
    "in-vault vault Personal false,shared item-share Shared with Me true",
  );
  assert.equal(failedVaults.length, 0);
});

test("every vault's folders are listed with its items, empty ones included, and their failure keeps the items", async () => {
  const folderLists: string[] = [];
  const api = passCliWithAdapter({
    listVaults: async () => [
      { shareId: "personal", name: "Personal" },
      { shareId: "work", name: "Work" },
      { shareId: "family", name: "Family" },
    ],
    listItemShares: async () => ["item-share"],
    listItems: async (shareId: string, vaultName: string) => [
      { ...item, shareId, itemId: `${shareId}-item`, vaultName, folderId: shareId === "work" ? undefined : "f" },
    ],
    listFolders: async (shareId: string) => {
      folderLists.push(shareId);
      if (shareId === "family") throw new PassCliError("Network error", "network_error");
      return [
        { folderId: "f", name: "Banking" },
        { folderId: "empty", name: "Travel" },
      ];
    },
  });
  const { items, failedVaults, folders } = await api.listVaultsAndItems();
  // Work has no item in a folder, but may have empty folders. An item shared on its own can't open its owner's folders.
  assert.equal(folderLists.sort().join(), "family,personal,work");
  assert.equal(
    items
      .map((entry) => `${entry.itemId}:${entry.folderPath?.map((folder) => folder.name).join("/") ?? "-"}`)
      .sort()
      .join(),
    "family-item:-,item-share-item:-,personal-item:Banking,work-item:-",
  );
  // Family's folders couldn't be listed: the ones known before stay for it.
  assert.equal(folders.shareIds.sort().join(), "personal,work");
  assert.equal(
    folders.folders.map((folder) => `${folder.shareId}:${folder.path.map(({ name }) => name).join("/")}`).join(),
    "personal:Banking,personal:Travel,work:Banking,work:Travel",
  );
  assert.equal(failedVaults.length, 0);
});

test("a vault's folders come with its items from pass-cli 2.6.0: one command per vault instead of two", async () => {
  const folderLists: string[] = [];
  const api = passCliWithAdapter({
    listVaults: async () => [
      { shareId: "personal", name: "Personal" },
      { shareId: "older", name: "Older" },
    ],
    listItemShares: async () => [],
    listItems: async (
      shareId: string,
      vaultName: string,
      listeners?: { onFolders?: (folders: { folderId: string; name: string }[]) => void },
    ) => {
      // pass-cli 2.5.1 prints the items alone.
      if (shareId === "personal") {
        listeners?.onFolders?.([
          { folderId: "f", name: "Banking" },
          { folderId: "empty", name: "Travel" },
        ]);
      }
      return [{ ...item, shareId, itemId: `${shareId}-item`, vaultName, folderId: "f" }];
    },
    listFolders: async (shareId: string) => {
      folderLists.push(shareId);
      return [{ folderId: "f", name: "Cards" }];
    },
  });
  const { items, folders } = await api.listVaultsAndItems();
  assert.equal(folderLists.join(), "older");
  assert.equal(
    items
      .map((entry) => `${entry.itemId}:${entry.folderPath?.map(({ name }) => name).join("/")}`)
      .sort()
      .join(),
    "older-item:Cards,personal-item:Banking",
  );
  assert.equal(folders.shareIds.sort().join(), "older,personal");
  assert.equal(
    folders.folders
      .map((folder) => `${folder.shareId}:${folder.path.map(({ name }) => name).join("/")}`)
      .sort()
      .join(),
    "older:Cards,personal:Banking,personal:Travel",
  );
});

test("the vaults' items don't wait for the shares of the items shared with the user, which can take seconds", async () => {
  let releaseShares: (shareIds: string[]) => void = () => undefined;
  const listed: string[] = [];
  const api = passCliWithAdapter({
    listVaults: async () => [{ shareId: "vault", name: "Personal" }],
    listItemShares: () =>
      new Promise((resolve) => {
        releaseShares = resolve;
      }),
    listItems: async (shareId: string, vaultName: string) => {
      listed.push(shareId);
      return [{ ...item, shareId, itemId: shareId, vaultName }];
    },
  });
  const listing = api.listVaultsAndItems();
  await new Promise(setImmediate);
  assert.equal(listed.join(), "vault");

  releaseShares(["item-share"]);
  const { items } = await listing;
  assert.equal(listed.join(), "vault,item-share");
  assert.equal(items.length, 2);
});

test("vault and shared item listings run at most 8 pass-cli commands at once, together", async () => {
  let running = 0;
  let most = 0;
  const api = passCliWithAdapter({
    listVaults: async () => Array.from({ length: 12 }, (_, index) => ({ shareId: `vault-${index}`, name: "Vault" })),
    listItemShares: async () => Array.from({ length: 6 }, (_, index) => `item-share-${index}`),
    listItems: async (shareId: string, vaultName: string) => {
      running++;
      most = Math.max(most, running);
      await new Promise(setImmediate);
      running--;
      return [{ ...item, shareId, itemId: shareId, vaultName }];
    },
  });
  const { items } = await api.listVaultsAndItems();
  assert.equal(items.length, 18);
  assert.equal(most, 8);
});

test("overlapping listings, e.g. the vault list and the item list it opens, still run at most 8 commands at once", async () => {
  let running = 0;
  let most = 0;
  const api = passCliWithAdapter({
    listVaults: async () => Array.from({ length: 12 }, (_, index) => ({ shareId: `vault-${index}`, name: "Vault" })),
    listItemShares: async () => [],
    listItems: async (shareId: string, vaultName: string) => {
      running++;
      most = Math.max(most, running);
      await new Promise(setImmediate);
      running--;
      return [{ ...item, shareId, itemId: shareId, vaultName }];
    },
  });
  const [first, second] = await Promise.all([api.listVaultsAndItems(), api.listVaultsAndItems()]);
  assert.equal(first.items.length + second.items.length, 24);
  assert.equal(most, 8);
});

test("every listing command counts toward the 8 at once: vaults, shares, items of one vault and members", async () => {
  let running = 0;
  let most = 0;
  const command =
    <T>(result: T, ticks = 1) =>
    async () => {
      running++;
      most = Math.max(most, running);
      for (let tick = 0; tick < ticks; tick++) await new Promise(setImmediate);
      running--;
      return result;
    };
  const vaults = Array.from({ length: 12 }, (_, index) => ({ shareId: `vault-${index}`, name: "Vault" }));
  const api = passCliWithAdapter({
    listVaults: command(vaults),
    // Slow, as it can be: it used to run beside 8 item listings.
    listItemShares: command([], 5),
    listItems: (shareId: string, vaultName: string) => command([{ ...item, shareId, itemId: shareId, vaultName }])(),
    listVaultRoles: command(new Map(vaults.map(({ shareId }) => [shareId, "owner"]))),
    countVaultMembers: command(1),
  }) as unknown as {
    listVaultsAndItems: () => Promise<{ items: Item[] }>;
    listItems: (shareId: string, vaults: Vault[]) => Promise<Item[]>;
    listVaultSharing: () => Promise<Map<string, unknown>>;
  };
  const [first, second, oneVault, sharing] = await Promise.all([
    api.listVaultsAndItems(),
    api.listVaultsAndItems(),
    api.listItems("vault-0", [vaults[0]]),
    api.listVaultSharing(),
  ]);
  assert.equal(first.items.length + second.items.length + oneVault.length, 25);
  assert.equal(sharing.size, 12);
  assert.equal(most, 8);
});

test("a shared item failing to load is named, so that the shared items that loaded aren't kept twice", async () => {
  const api = passCliWithAdapter({
    listVaults: async () => [{ shareId: "vault", name: "Personal" }],
    listItemShares: async () => ["loaded-share", "failed-share"],
    listItems: async (shareId: string, vaultName: string) => {
      if (shareId === "failed-share") throw new PassCliError("Network unavailable", "network_error");
      return [{ ...item, shareId, itemId: shareId, vaultName }];
    },
  });
  const { items, failedVaults } = await api.listVaultsAndItems();
  assert.equal(items.map(({ shareId }) => shareId).join(), "vault,loaded-share");
  assert.equal(
    JSON.stringify(failedVaults.map(({ vault, shareIds }) => ({ name: vault.name, shareIds }))),
    JSON.stringify([{ name: "Shared with Me", shareIds: ["failed-share"] }]),
  );
});

test("listed TOTP secrets stay in memory to generate codes, and are forgotten once the session ends", async () => {
  const uri = "otpauth://totp/Example?secret=JBSWY3DPEHPK3PXP";
  let ended = false;
  const api = passCliWithAdapter({
    listVaults: async () => [{ shareId: "vault", name: "Personal" }],
    listItemShares: async () => [],
    listItems: async (
      shareId: string,
      vaultName: string,
      { onTotpUri }: { onTotpUri: (itemId: string, uri: string) => void },
    ) => {
      if (ended) throw new PassCliError("Session ended", "not_authenticated");
      onTotpUri("login", uri);
      return [{ ...item, shareId, vaultName, hasTotp: true }];
    },
  }) as unknown as {
    listVaultsAndItems: () => Promise<{ items: Item[] }>;
    localTotpCode: (shareId: string, itemId: string) => string | undefined;
  };
  assert.equal(api.localTotpCode("vault", "login"), undefined);
  const { items } = await api.listVaultsAndItems();
  assert.equal(JSON.stringify(items).includes("otpauth"), false);
  assert.equal(api.localTotpCode("vault", "login"), totp.generateTotp(totp.parseOtpauthUri(uri)!).code);

  ended = true;
  await assert.rejects(api.listVaultsAndItems(), /Session ended/);
  assert.equal(api.localTotpCode("vault", "login"), undefined);
});

test("Shared with Me failing to load doesn't hold the vaults back, unlike an ended session", async () => {
  let shareError = new PassCliError("Network unavailable", "network_error");
  const api = passCliWithAdapter({
    listVaults: async () => [{ shareId: "vault", name: "Personal" }],
    listItemShares: async () => {
      throw shareError;
    },
    listItems: async (shareId: string, vaultName: string) => [{ ...item, shareId, vaultName }],
  });
  const { vaults, items, failedVaults } = await api.listVaultsAndItems();
  // Shared with Me stays listed, so that the shared items known already keep showing.
  assert.equal(vaults.map((vault) => vault.name).join(), "Personal,Shared with Me");
  assert.equal(items.length, 1);
  assert.equal(
    failedVaults.map(({ vault, message }) => `${vault.name}: ${message}`).join(),
    "Shared with Me: Network unavailable",
  );

  shareError = new PassCliError("Session ended", "not_authenticated");
  await assert.rejects(api.listVaultsAndItems(), /Session ended/);
});

test("pass-cli commands wait for the session check, during which pass-cli can catch up with the account", async () => {
  const started: string[] = [];
  let finishCheck: () => void = () => undefined;
  const api = loadView("pass-cli.ts", {
    "@raycast/api": { environment: { isDevelopment: false, supportPath: "/fixture" }, getPreferenceValues: () => ({}) },
    "node:os": { homedir: () => "/fixture" },
    "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
    "./cache": { setSessionHasLock: async () => undefined },
    "./cli": { ensureCli: async () => "/fixture-cli" },
    "./core/adapter": {
      createPassCliAdapter: () => ({
        checkSession: () => {
          started.push("info");
          return new Promise((resolve) => {
            finishCheck = () => resolve({ state: "open", hasLock: false });
          });
        },
        getItem: async () => {
          started.push("item view");
          return item;
        },
      }),
    },
    "./core/login": { isDetachedLoginRunning: async () => false },
    "./mock-data": {},
    "./types": { PassCliError },
  }) as unknown as {
    endedSessionError: () => Promise<PassCliError | undefined>;
    getItem: (shareId: string, itemId: string) => Promise<unknown>;
  };
  const check = api.endedSessionError();
  // Started meanwhile, it would catch up with the account again, as long as the check.
  const detail = api.getItem("vault", "login");
  await new Promise(setImmediate);
  assert.equal(started.join(), "info");

  finishCheck();
  assert.equal(await check, undefined);
  await detail;
  assert.equal(started.join(), "info,item view");
});

test("the session check reports a CLI Path that can't run, so that saved items still fresh don't hide its screen", async () => {
  // With a fresh cache and Background Refresh off, the lists run no other pass-cli command.
  const check = async (failure: PassCliError, failsAt: "version check" | "command") => {
    const api = loadView("pass-cli.ts", {
      "@raycast/api": {
        environment: { isDevelopment: false, supportPath: "/fixture" },
        getPreferenceValues: () => ({ cliPath: "/fixture/pass-cli" }),
      },
      "node:os": { homedir: () => "/fixture" },
      "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
      "./cache": { clearCache: async () => assert.fail("only an ended session clears the cache") },
      "./cli": {
        checkCliVersion: async (cliPath: string) => {
          if (failsAt === "version check") throw failure;
          return cliPath;
        },
      },
      "./core/adapter": {
        createPassCliAdapter: () => ({
          checkSession: async () => {
            throw failure;
          },
        }),
      },
      "./core/login": { isDetachedLoginRunning: async () => false },
      "./mock-data": {},
      "./types": { PassCliError },
    }) as unknown as { endedSessionError: () => Promise<PassCliError | undefined> };
    return api.endedSessionError();
  };

  // Missing: pass-cli can't start. Out of date or unable to run: refused before it starts.
  const notFound = new PassCliError("pass-cli not found at /fixture/pass-cli", "not_installed");
  assert.equal(await check(notFound, "command"), notFound);
  for (const type of ["outdated_cli", "unrunnable_cli"] as const) {
    const failure = new PassCliError("CLI Path's pass-cli can't be used", type);
    assert.equal(await check(failure, "version check"), failure);
  }
  // Offline, pass-cli can't tell: saved items still show.
  assert.equal(await check(new PassCliError("Network unavailable", "network_error"), "command"), undefined);
});

test("only the user's own vaults have their members counted, to know whether they're shared", async () => {
  const counted: string[] = [];
  const api = loadView("pass-cli.ts", {
    "@raycast/api": { environment: { isDevelopment: false, supportPath: "/fixture" }, getPreferenceValues: () => ({}) },
    "node:os": { homedir: () => "/fixture" },
    "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
    "./cache": {},
    "./cli": { ensureCli: async () => "/fixture-cli" },
    "./core/adapter": {
      createPassCliAdapter: () => ({
        listVaultRoles: async () =>
          new Map([
            ["personal", "owner"],
            ["family", "owner"],
            ["work", "viewer"],
            ["offline", "owner"],
          ]),
        countVaultMembers: async (shareId: string) => {
          counted.push(shareId);
          if (shareId === "offline") throw new PassCliError("Network unavailable", "network_error");
          return shareId === "family" ? 3 : 1;
        },
      }),
    },
    "./core/login": { isDetachedLoginRunning: async () => false },
    "./mock-data": {},
    "./types": { PassCliError },
  }) as unknown as { listVaultSharing: () => Promise<Map<string, unknown>> };

  const sharing = await api.listVaultSharing();
  assert.deepEqual(counted.sort(), ["family", "offline", "personal"]);
  // A vault whose members couldn't be counted isn't known to be shared, or not.
  assert.deepEqual(JSON.parse(JSON.stringify([...sharing])), [
    ["personal", { role: "owner", isShared: false }],
    ["family", { role: "owner", isShared: true }],
    ["work", { role: "viewer", isShared: true }],
    ["offline", { role: "owner" }],
  ]);
});

for (const stalled of ["roles", "members"]) {
  test(`sharing refresh starts no member commands after login begins during ${stalled}`, async () => {
    let release!: () => void;
    const pause = new Promise<void>((resolve) => {
      release = resolve;
    });
    let loginRunning = false;
    const counted: boolean[] = [];
    const api = loadView("pass-cli.ts", {
      "@raycast/api": {
        environment: { isDevelopment: false, supportPath: "/fixture" },
        getPreferenceValues: () => ({}),
      },
      "node:os": { homedir: () => "/fixture" },
      "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
      "./cache": {},
      "./cli": { ensureCli: async () => "/fixture-cli" },
      "./core/adapter": {
        createPassCliAdapter: () => ({
          listVaultRoles: async () => {
            if (stalled === "roles") await pause;
            return new Map(Array.from({ length: 9 }, (_, i) => [`vault-${i}`, "owner"]));
          },
          countVaultMembers: async () => {
            counted.push(loginRunning);
            if (stalled === "members") await pause;
            return 2;
          },
        }),
      },
      "./core/login": { isDetachedLoginRunning: async () => loginRunning },
      "./mock-data": {},
      "./types": { PassCliError },
    }) as unknown as { listVaultSharing: () => Promise<Map<string, unknown>> };

    const result = api.listVaultSharing().then(
      () => undefined,
      (error: unknown) => error,
    );
    await new Promise(setImmediate);
    assert.equal(counted.length, stalled === "roles" ? 0 : 8);
    loginRunning = true;
    release();
    const error = await result;
    assert.equal(counted.filter(Boolean).length, 0);
    assert.ok(error instanceof PassCliError);
    assert.equal(error.type, "not_authenticated");
  });
}

test("opening a vault offline preserves its earlier per-vault item cache", async () => {
  const other = { ...item, shareId: "other" };
  const newer = { ...item, itemId: "new", title: "Newer saved login" };
  const deleted = { ...item, itemId: "deleted", title: "Deleted login" };
  const now = Date.now();
  const cases = [
    { shared: undefined, legacy: [item], sharedTime: now, legacyTime: now, expected: [item] },
    { shared: [other], legacy: [item], sharedTime: now, legacyTime: now, expected: [item] },
    {
      shared: [deleted, other],
      legacy: [item, newer],
      sharedTime: now - 1000,
      legacyTime: now,
      expected: [item, newer],
    },
    { shared: [newer, other], legacy: [deleted], sharedTime: now, legacyTime: now - 1000, expected: [newer] },
    { shared: [deleted, other], legacy: [], sharedTime: now - 1000, legacyTime: now, expected: [] },
  ];
  for (const scenario of cases) {
    const vault = { shareId: "vault", name: "Personal" };
    const saved = new Map([
      ["proton_pass_items_cache_vault", JSON.stringify({ data: scenario.legacy, timestamp: scenario.legacyTime })],
    ]);
    if (scenario.shared)
      saved.set("proton_pass_items_cache", JSON.stringify({ data: scenario.shared, timestamp: scenario.sharedTime }));
    const cache = loadView("cache.ts", {
      "@raycast/api": {
        getPreferenceValues: () => ({}),
        LocalStorage: { getItem: async (key: string) => saved.get(key) },
      },
    });
    const harness = hookHarness();
    const { SearchItemsView } = loadView("search-items-view.tsx", {
      react: harness.react,
      "@raycast/api": {
        List: { Dropdown: { Section: {}, Item: {} } },
        Icon: {},
        getPreferenceValues: () => ({ enableBackgroundRefresh: false }),
        Toast: { Style: {} },
        showToast: async () => undefined,
      },
      "@raycast/utils": { usePromise: () => ({ isLoading: false }) },
      "./pass-cli": {
        endedSessionError: async () => undefined,
        listItems: async () => {
          throw new PassCliError("Offline", "network_error");
        },
        listVaultsAndItems: async () => {
          throw new PassCliError("Offline", "network_error");
        },
      },
      "./types": { PassCliError },
      "./cache": cache,
      "./error-views": { renderErrorView: (type: unknown) => (type ? { props: { error: type } } : null) },
      "./login-view": {},
      "./format": {},
      "./item-list": {},
      "./refresh": refresh,
      "./item-counts": itemCounts,
    });
    const render = () => harness.render(SearchItemsView, { initialVault: vault });
    render();
    harness.effects.forEach((effect) => effect());
    await new Promise(setImmediate);
    assert.deepEqual(
      Array.from((render().props.items as Item[] | undefined) ?? [], ({ itemId }) => itemId),
      scenario.expected.map(({ itemId }) => itemId),
    );
  }
});

test("failed vault loads remain retryable and never write a fresh empty cache", async () => {
  const harness = hookHarness();
  let calls = 0;
  let writes = 0;
  const { SearchItemsView } = loadView("search-items-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      List: { Dropdown: { Section: {}, Item: {} } },
      Icon: {},
      getPreferenceValues: () => ({}),
      Toast: { Style: {} },
      showToast: async () => undefined,
    },
    "@raycast/utils": { usePromise: () => ({ isLoading: false }) },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listVaultsAndItems: async () => {
        calls++;
        return {
          vaults: [{ shareId: "vault", name: "Personal" }],
          items: [],
          failedVaults: [{ vault: { shareId: "vault", name: "Personal" }, message: "Offline" }],
        };
      },
    },
    "./types": { PassCliError },
    "./cache": {
      getCachedItems: async () => null,
      getCachedFolders: async () => null,
      getCachedVaults: async () => null,
      setCachedItems: async () => {
        writes++;
      },
      setCachedFolders: async () => undefined,
      setCachedVaults: async () => {
        writes++;
      },
    },
    "./error-views": {
      renderErrorView: (type: unknown, onRetry: unknown, _title: unknown, message: unknown) =>
        type ? { props: { error: type, onRetry, message } } : null,
    },
    "./login-view": {},
    "./format": {},
    "./item-list": {},
    "./refresh": refresh,
    "./item-counts": itemCounts,
  });
  const render = () => harness.render(SearchItemsView, {});
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  assert.equal(writes, 0);
  assert.equal(render().props.error, "unknown");
  assert.equal(render().props.message, "Offline");
  await (render().props.onRetry as () => Promise<void>)();
  assert.equal(calls, 2);
  assert.equal(writes, 0);
});

test("hiding item details stops automatic secret loads while showing them selects the item", () => {
  for (const isShowingDetail of [false, true]) {
    let requested: Item | undefined;
    const { ItemList } = loadView("item-list.tsx", {
      "@raycast/api": {
        List: { Item: {}, Section: {}, EmptyView: {} },
        Icon: {},
        Image: { Mask: {} },
        getPreferenceValues: () => ({}),
      },
      "@raycast/utils": {
        useCachedState: () => [isShowingDetail, () => undefined],
        useFrecencySorting: (items: Item[]) => ({ data: items, visitItem: () => undefined }),
      },
      react: {
        useMemo: (factory: () => unknown) => factory(),
        useState: () => [undefined, () => undefined],
        useRef: (value: unknown) => ({ current: value }),
        useCallback: (callback: unknown) => callback,
        useEffect: () => undefined,
      },
      "./item-icon": { getListIcon: () => "" },
      "./format": format,
      "./item-counts": itemCounts,
      "./shortcuts": shortcuts,
      "./item-actions": {},
      "./item-detail-panel": {},
      "./item-detail-store": {
        ItemDetailStore: class {
          peek() {
            return undefined;
          }
        },
        useItemDetail: (_store: unknown, selected: Item | undefined) => {
          requested = selected;
          return { isLoading: false };
        },
      },
      "./utils": {
        getItemIcon: () => "",
        getTotpRemainingSeconds: () => 30,
        totpCircle: () => "circle",
        totpProgressIcon: () => "circle",
        totpTimerColor: () => "",
      },
    });
    const list = ItemList({ items: [item], isLoading: false, emptyView: {} });
    const row = (list.props.children as Element[])[0];
    assert.equal(Boolean(row.props.detail), isShowingDetail);
    assert.equal(requested, isShowingDetail ? item : undefined);
  }
});

function loadItemList() {
  const harness = hookHarness();
  const state: { requested?: Item; visits: string[] } = { visits: [] };
  // Raycast's ranking is the order given; a use is recorded under its namespace.
  const frecency = (entries: unknown[], options: { namespace: string; key: (entry: unknown) => string }) => ({
    data: entries,
    visitItem: (entry: unknown) => state.visits.push(`${options.namespace}:${options.key(entry)}`),
  });
  const { ItemList } = loadView("item-list.tsx", {
    react: { ...harness.react, useCallback: (callback: unknown) => callback },
    "@raycast/api": {
      List: { Item: { Detail: { Metadata: { Label: {} } } }, Section: {}, EmptyView: {} },
      Action: { Push: {}, CopyToClipboard: {} },
      ActionPanel: { Section: {} },
      Keyboard: { Shortcut: { Common: {} } },
      Icon: {},
      Image: { Mask: {} },
      getPreferenceValues: () => ({}),
    },
    "@raycast/utils": {
      // Details shown; the items' last uses from Raycast kept as Raycast would.
      useCachedState: (key: string, initial: unknown) =>
        key === "show-item-details" ? [true, () => undefined] : harness.react.useState(initial),
      useFrecencySorting: frecency,
    },
    // The real sorting, with the folders' ranking recorded as the items'.
    "./sort": loadView("sort.tsx", {
      "@raycast/api": { Icon: {}, getPreferenceValues: () => ({}) },
      "@raycast/utils": { useFrecencySorting: frecency },
      "./shortcuts": shortcuts,
    }),
    "./item-icon": { getListIcon: () => "" },
    "./format": format,
    "./item-counts": itemCounts,
    "./shortcuts": shortcuts,
    "./item-actions": {},
    "./item-detail-panel": {},
    "./item-detail-store": {
      ItemDetailStore: class {
        peek() {
          return undefined;
        }
      },
      useItemDetail: (_store: unknown, selected: Item | undefined) => {
        state.requested = selected;
        return {};
      },
    },
    "./utils": {
      getItemIcon: () => "",
      getTotpRemainingSeconds: () => 30,
      totpCircle: () => "circle",
      totpProgressIcon: () => "circle",
      totpTimerColor: () => "",
    },
  });
  const render = (items: Item[], suggestedItems: Item[] = [], props: Record<string, unknown> = {}) =>
    harness.render(ItemList, { items, suggestedItems, isLoading: false, emptyView: {}, ...props });
  const select = (list: Element, id: string | null) =>
    (list.props.onSelectionChange as (id: string | null) => void)(id);
  return { render, select, state, effects: harness.effects };
}

test("details follow the selection Raycast reports, which is only set when the list appears", () => {
  const { render, select, state } = loadItemList();
  const second = { ...item, itemId: "second" };
  const anotherVault = { ...item, shareId: "other", itemId: "third" };
  const initial = render([item, second], [item]);
  assert.equal(initial.props.selectedItemId, format.itemKey(item));
  // Once Raycast reports the suggestion it selected, the selection is left to Raycast, which would otherwise
  // recentre the list on every move.
  select(initial, format.itemKey(item));
  select(render([item, second], [item]), format.itemKey(second));
  assert.equal(render([item, second], [item]).props.selectedItemId, undefined);
  assert.equal(state.requested, second);
  const changedVault = render([anotherVault]);
  assert.equal(changedVault.props.selectedItemId, undefined);
  assert.equal(state.requested, anotherVault);
  select(changedVault, null);
  render([anotherVault]);
  assert.equal(state.requested, undefined);
});

test("an item with attachments shows a paperclip in the list, between its note and its TOTP code", () => {
  const { render } = loadItemList();
  const full = { ...item, itemId: "full", hasNote: true, hasTotp: true, hasAttachments: true };
  const rows = actions(render([full, item])).filter((entry) => entry.accessories);
  assert.deepEqual(
    rows.map((row) => (JSON.parse(JSON.stringify(row.accessories)) as { tooltip?: string }[]).map((a) => a.tooltip)),
    [["Has a note", "Has attachments", "Has a TOTP code"], []],
  );
});

test("a suggestion showing up after the list appeared doesn't move the cursor", () => {
  const { render } = loadItemList();
  const second = { ...item, itemId: "second" };
  assert.equal(render([], []).props.selectedItemId, undefined);
  assert.equal(render([item, second]).props.selectedItemId, undefined);
  assert.equal(render([item, second], [second]).props.selectedItemId, undefined);
});

/** Each section of a list: its title, then its rows' titles. */
function sectionsOf(list: Element): string[] {
  const fragment = list.props.children as Element;
  return (fragment.props.children as (Element | false)[])
    .filter((section): section is Element => Boolean(section))
    .map(
      (section) =>
        `${section.props.title}: ${(section.props.children as Element[]).map((row) => row.props.title).join()}`,
    );
}

test("pinned items come first in their own section, in the list's order, once, and first in a folder's panel", () => {
  const { render, state } = loadItemList();
  const items = [
    { ...item, itemId: "b", title: "Beta" },
    { ...item, itemId: "z", title: "Zulu", pinned: true },
    { ...item, itemId: "a", title: "Alpha" },
    { ...item, itemId: "k", title: "Kilo", pinned: true },
  ];
  const byName = { sortChoice: choiceOf("name") };
  const list = render(items, [], byName);
  assert.equal(sectionsOf(list).join(" | "), "Pinned: Kilo,Zulu | All Items: Alpha,Beta");
  // Until Raycast reports a selection, the first row is the selected one.
  assert.equal(state.requested?.title, "Kilo");
  // A suggestion stays first, and a pinned one shows once.
  assert.equal(
    sectionsOf(render(items, [items[1]], byName)).join(" | "),
    "Suggested: Zulu | Pinned: Kilo | All Items: Alpha,Beta",
  );
  // In a vault, before its folders; a folder's panel shows its pinned items first too, then its subfolders and its
  // other items, as the folder will.
  const folder = { shareId: "vault", path: [{ id: "f", name: "Banking" }], itemCount: 3 };
  const subfolder = { shareId: "vault", path: [...folder.path, { id: "a", name: "Archives" }], itemCount: 1 };
  const inFolder = [
    { ...item, itemId: "c", title: "Card" },
    { ...item, itemId: "s", title: "Savings", pinned: true },
  ];
  const vault = render(items, [], {
    ...byName,
    folders: [folder],
    insideFolders: new Map([[folders.folderEntryValue(folder), { folders: [subfolder], items: inFolder }]]),
  });
  assert.equal(sectionsOf(vault).join(" | "), "Pinned: Kilo,Zulu | Folders: Banking | Items: Alpha,Beta");
  const fragment = vault.props.children as Element;
  const folderRow = ((fragment.props.children as Element[])[2].props.children as Element[])[0];
  const panel = (folderRow.props.detail as Element).props.metadata as Element;
  assert.equal(
    [panel.props.children]
      .flat(Infinity)
      .map((label) => (label as Element).props.title)
      .join(),
    "Savings,Archives,Card",
  );
  // Without pinned items, as before: no sections.
  assert.equal(
    (render([items[0], items[2]], [], byName).props.children as Element[]).map((row) => row.props.title).join(),
    "Alpha,Beta",
  );
});

test("Recently Used counts a use from Browse Items at once, and Most Used still counts it", () => {
  const { render, state } = loadItemList();
  const items = [
    { ...item, itemId: "a", title: "Alpha", lastUsedAt: "2026-01-01T00:00:00.000Z" },
    { ...item, itemId: "b", title: "Beta" },
  ];
  const sortChoice = choiceOf("recentlyUsed");
  const titles = (list: Element) => (list.props.children as Element[]).map((row) => row.props.title).join();
  const list = render(items, [], { sortChoice });
  assert.equal(titles(list), "Alpha,Beta");
  const beta = (list.props.children as Element[])[1].props.actions as Element;
  (beta.props.onUse as (entry: Item) => void)(items[1]);
  assert.equal(titles(render(items, [], { sortChoice })), "Beta,Alpha");
  assert.deepEqual(state.visits, [`items:${format.itemKey(items[1])}`]);
});

test("a complete shared cache replaces legacy per-vault caches", async () => {
  const saved = new Map([["proton_pass_items_cache_vault", JSON.stringify({ data: [item], timestamp: 0 })]]);
  const cache = loadView("cache.ts", {
    "@raycast/api": {
      getPreferenceValues: () => ({}),
      LocalStorage: {
        getItem: async (key: string) => saved.get(key),
        setItem: async (key: string, value: string) => {
          saved.set(key, value);
        },
        allItems: async () => Object.fromEntries(saved),
        removeItem: async (key: string) => {
          saved.delete(key);
        },
      },
    },
  }) as unknown as { setCachedItems: (items: Item[], completeListing?: boolean) => Promise<void> };
  await cache.setCachedItems([]);
  assert.equal(saved.has("proton_pass_items_cache_vault"), true);
  await cache.setCachedItems([], true);
  assert.equal(saved.has("proton_pass_items_cache_vault"), false);
  assert.deepEqual(JSON.parse(saved.get("proton_pass_items_cache")!).data, []);
});

test("Get TOTP preserves failed-vault codes with Retry and retires legacy items only after a complete listing", async () => {
  const totpItem = { ...item, hasTotp: true };
  for (const { complete, previousItems, failedShareId = "vault" } of [
    { complete: true, previousItems: [] },
    { complete: false, previousItems: [totpItem] },
    { complete: false, previousItems: [] },
    { complete: false, previousItems: [item] },
    { complete: false, previousItems: [totpItem], failedShareId: "other" },
  ]) {
    const harness = hookHarness();
    let calls = 0;
    const toasts: { message: string; primaryAction: { onAction: () => Promise<void> } }[] = [];
    const saved = new Map([
      ["proton_pass_items_cache_vault", JSON.stringify({ data: [item], timestamp: 0 })],
      ["proton_pass_items_cache", JSON.stringify({ data: previousItems, timestamp: 0 })],
    ]);
    const api = {
      List: { Section: {}, EmptyView: {} },
      Action: {},
      ActionPanel: {},
      Icon: {},
      Color: { Green: "green" },
      Keyboard: { Shortcut: { Common: { Refresh: {} } } },
      Toast: { Style: {} },
      showToast: async (toast: (typeof toasts)[number]) => {
        toasts.push(toast);
      },
      getPreferenceValues: () => ({}),
      LocalStorage: {
        getItem: async (key: string) => saved.get(key),
        setItem: async (key: string, value: string) => {
          saved.set(key, value);
        },
        allItems: async () => Object.fromEntries(saved),
        removeItem: async (key: string) => {
          saved.delete(key);
        },
      },
    };
    const cache = loadView("cache.ts", { "@raycast/api": api });
    const { default: Command } = loadView("../get-totp.tsx", {
      react: harness.react,
      "@raycast/api": api,
      "./lib/pass-cli": {
        localTotpCode: () => undefined,
        getTotp: async () => "123456",
        listVaultsAndItems: async () => {
          calls++;
          return {
            items: [],
            failedVaults:
              complete || calls > 1
                ? []
                : [{ vault: { shareId: failedShareId, name: "Personal" }, message: "Offline" }],
          };
        },
      },
      "./lib/types": { PassCliError },
      // Fixed-width digits are checked in format.test.ts; plain ones keep these assertions readable.
      "./lib/format": { itemKey: format.itemKey, monospace: (text: string) => text },
      "./lib/item-icon": { getListIcon: () => "" },
      "./lib/shortcuts": shortcuts,
      "@raycast/utils": {
        useFrecencySorting: (items: Item[]) => ({ data: items, visitItem: () => undefined }),
        useCachedState: (_key: string, initial: unknown) => [initial, () => undefined],
      },
      "./lib/utils": {
        getTotpRemainingSeconds: () => 30,
        totpProgressIcon: () => "",
        totpTimerColor: () => "",
        getItemIcon: () => "",
        formatTotpCode: (code: string) => code,
        hiddenTotpCode: (code: string) => "•".repeat(code.length),
      },
      "./lib/cache": cache,
      "./lib/refresh": refresh,
      "./lib/error-views": {
        renderErrorView: (error: unknown, onRetry: unknown) => (error ? { props: { error, onRetry } } : null),
      },
    });
    harness.render(Command, {});
    harness.effects.forEach((effect) => effect());
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(saved.has("proton_pass_items_cache_vault"), !complete);
    assert.deepEqual(JSON.parse(saved.get("proton_pass_items_cache")!).data, previousItems);
    if (!complete) {
      const view = harness.render(Command, {});
      const hasSavedCodes = previousItems.some((item) => item.hasTotp && item.shareId === failedShareId);
      const retry = hasSavedCodes ? toasts[0]?.primaryAction.onAction : view.props.onRetry;
      if (hasSavedCodes) {
        const row = actions(view).find((entry) => entry.title === totpItem.title);
        assert.equal((row?.accessories as { tag: { value: string } }[] | undefined)?.[0]?.tag.value, "123456");
        assert.equal(toasts[0]?.message, "Offline");
      } else {
        assert.equal(view.props.error, "unknown");
        assert.equal(
          actions(view).some((entry) => entry.title === totpItem.title),
          false,
        );
      }
      assert.equal(typeof retry, "function");
      await (retry as () => Promise<void>)();
      assert.equal(calls, 2);
      assert.equal(saved.has("proton_pass_items_cache_vault"), false);
      assert.deepEqual(JSON.parse(saved.get("proton_pass_items_cache")!).data, []);
    }
  }
});

function totpCommandFixture(
  listVaultsAndItems: () => Promise<{
    items: Item[];
    failedVaults: { vault: { shareId: string; name: string }; message: string }[];
  }>,
  getTotp: (shareId: string, itemId: string) => Promise<string> = async () => "123456",
  writeCache: (items: Item[]) => Promise<void> = async () => undefined,
  globals: Record<string, unknown> = {},
  localTotpCode: (shareId: string, itemId: string) => string | undefined = () => undefined,
  cachedItems: Item[] | null = null,
  preferences: Record<string, unknown> = {},
) {
  const harness = hookHarness();
  const toasts: { primaryAction: { onAction: () => Promise<void> } }[] = [];
  const writes: Item[][] = [];
  const copied: string[] = [];
  const huds: string[] = [];
  const visited: Item[] = [];
  let clears = 0;
  let savedItems: Item[] = [];
  const { default: Command } = loadView(
    "../get-totp.tsx",
    {
      react: harness.react,
      "@raycast/api": {
        List: { Section: {}, EmptyView: {} },
        Action: {},
        ActionPanel: {},
        Icon: {},
        Color: {},
        Keyboard: { Shortcut: { Common: { Refresh: {} } } },
        Toast: { Style: {} },
        getPreferenceValues: () => preferences,
        Clipboard: {
          copy: async (value: string) => {
            copied.push(value);
          },
        },
        showToast: async (toast: (typeof toasts)[number]) => {
          toasts.push(toast);
        },
        showHUD: async (title: string) => {
          huds.push(title);
        },
      },
      "./lib/pass-cli": { listVaultsAndItems, getTotp, localTotpCode },
      "./lib/types": { PassCliError },
      // Fixed-width digits are checked in format.test.ts; plain ones keep these assertions readable.
      "./lib/format": { itemKey: format.itemKey, monospace: (text: string) => text },
      "./lib/item-icon": { getListIcon: () => "" },
      "./lib/shortcuts": shortcuts,
      "@raycast/utils": {
        useFrecencySorting: (items: Item[]) => ({ data: items, visitItem: (entry: Item) => visited.push(entry) }),
        useCachedState: (_key: string, initial: unknown) => harness.react.useState(initial),
      },
      "./lib/utils": {
        getTotpRemainingSeconds: () => 30,
        totpProgressIcon: () => "",
        totpTimerColor: () => "",
        getItemIcon: () => "",
        formatTotpCode: (code: string) => code,
        hiddenTotpCode: (code: string) => "•".repeat(code.length),
      },
      "./lib/cache": {
        getCachedItems: async () => (cachedItems ? { data: cachedItems } : null),
        setCachedItems: async (items: Item[]) => {
          await writeCache(items);
          savedItems = items;
          writes.push(items);
        },
        clearCache: async () => {
          clears++;
          savedItems = [];
        },
      },
      "./lib/refresh": refresh,
      "./lib/error-views": {
        renderErrorView: (error: unknown, onRetry: unknown) => (error ? { props: { error, onRetry } } : null),
      },
    },
    {
      Date: class extends Date {
        static now() {
          return 0;
        }
      },
      ...globals,
    },
  );
  const render = () => harness.render(Command, {});
  render();
  harness.effects.forEach((effect) => effect());
  return {
    render,
    toasts,
    writes,
    copied,
    huds,
    visited,
    get clears() {
      return clears;
    },
    get savedItems() {
      return savedItems;
    },
  };
}

test("Generate Password's Copy Password closes Raycast with a HUD, and Copy and Generate Next keeps it open", async () => {
  const harness = hookHarness();
  const copied: string[] = [];
  const huds: string[] = [];
  const toasts: { title: string }[] = [];
  let generated = 0;
  const { default: Command } = loadView("../generate-password.tsx", {
    react: { ...harness.react, useCallback: (callback: unknown) => callback },
    "@raycast/api": {
      List: { Item: {}, EmptyView: {}, Dropdown: { Item: {} } },
      Action: {},
      ActionPanel: {},
      Icon: {},
      Toast: { Style: {} },
      Keyboard: { Shortcut: { Common: { Copy: "copy-shortcut", Refresh: "refresh-shortcut" } } },
      getPreferenceValues: () => ({}),
      Clipboard: {
        copy: async (value: string) => {
          copied.push(value);
        },
      },
      showHUD: async (title: string) => {
        huds.push(title);
      },
      showToast: async (toast: { title: string }) => {
        toasts.push(toast);
      },
    },
    "./lib/pass-cli": {
      generatePassword: async () => `fake-generated-${++generated}`,
      passwordScore: async () => ({ passwordScore: "strong", numericScore: 100, penalties: [] }),
    },
    "./lib/types": { PassCliError },
    "./lib/utils": {
      getPasswordStrengthLabel: () => "Strong",
      getPasswordStrengthIcon: () => "",
      maskPassword: (password: string) => password,
    },
    "./lib/error-views": { renderErrorView: () => null },
    "./lib/shortcuts": shortcuts,
    "./lib/generator-defaults": generatorDefaults,
  });
  harness.render(Command, {});
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  const run = (title: string) => {
    const row = actions(harness.render(Command, {})).find((entry) => entry.title === "Generated Password")!;
    return (actions(row.actions).find((entry) => entry.title === title)!.onAction as () => Promise<void>)();
  };
  await run("Copy and Generate Next");
  assert.deepEqual(huds, []);
  assert.deepEqual(
    toasts.map((toast) => toast.title),
    ["Password Copied"],
  );
  await run("Copy Password");
  assert.deepEqual(copied, ["fake-generated-1", "fake-generated-2"]);
  assert.deepEqual(huds, ["Password Copied"]);
  assert.equal(toasts.length, 1);
});

test("the TOTP countdown uses Raycast's own circles, in quarters, and turns from green to yellow to red with them", () => {
  const icons = {
    CircleProgress100: "100",
    CircleProgress75: "75",
    CircleProgress50: "50",
    CircleProgress25: "25",
    Circle: "empty",
  };
  const { totpProgressIcon, totpTimerColor } = loadView("utils.ts", {
    "@raycast/api": { Color: { Green: "green", Yellow: "yellow", Red: "red" }, Icon: icons },
  }) as unknown as {
    totpProgressIcon: (remaining: number, period: number, tint?: string) => unknown;
    totpTimerColor: (remaining: number, period?: number) => string;
  };
  assert.equal(
    [30, 23, 22, 16, 15, 8, 7, 1].map((seconds) => totpProgressIcon(seconds, 30)).join(),
    "100,100,75,75,50,50,25,25",
  );
  assert.deepEqual(JSON.parse(JSON.stringify(totpProgressIcon(30, 30, "green"))), {
    source: "100",
    tintColor: "green",
  });
  assert.equal(
    [30, 16, 15, 8, 7, 1].map((seconds) => totpTimerColor(seconds)).join(),
    "green,green,yellow,yellow,red,red",
  );
  assert.equal([31, 30, 16, 15].map((seconds) => totpTimerColor(seconds, 60)).join(), "green,yellow,yellow,red");
});

test("logins show their initials, or their website's icon with Show Website Icons, in Browse Items and Get TOTP", () => {
  const favicons: string[] = [];
  const { getListIcon } = loadView("item-icon.ts", {
    "@raycast/api": { Image: { Mask: { RoundedRectangle: "rounded" } } },
    "@raycast/utils": {
      getFavicon: (url: string, options: { fallback: string }) => {
        favicons.push(url);
        return { favicon: url, fallback: options.fallback };
      },
    },
    "./avatar": { getInitialIconDataUri: (title: string) => `initials:${title}` },
    "./utils": { getItemIcon: (type: string) => `type:${type}` },
  }) as unknown as { getListIcon: (item: Item, showWebsiteIcons: boolean) => unknown };
  // Plain copies: objects made in the module's context don't share this one's prototypes.
  const iconOf = (entry: Item, showWebsiteIcons: boolean) =>
    JSON.parse(JSON.stringify(getListIcon(entry, showWebsiteIcons)));
  const login = { ...item, type: "login" as const, urls: ["example.com/login"] };
  assert.deepEqual(iconOf(login, false), { source: `initials:${login.title}`, fallback: "type:login" });
  assert.deepEqual(iconOf(login, true), {
    favicon: "https://example.com/login",
    fallback: `initials:${login.title}`,
  });
  assert.deepEqual(iconOf({ ...login, urls: [] }, true), {
    source: `initials:${login.title}`,
    fallback: "type:login",
  });
  assert.equal(iconOf({ ...item, type: "note" }, true), "type:note");
  assert.deepEqual(favicons, ["https://example.com/login"]);
});

test("TOTP codes have their halves set apart like Proton Authenticator's, and longer codes stay whole", () => {
  const { formatTotpCode } = loadView("utils.ts", { "@raycast/api": { Color: {}, Icon: {} } }) as unknown as {
    formatTotpCode: (code: string) => string;
  };
  assert.equal(formatTotpCode("123456"), "123\u2002456");
  assert.equal(formatTotpCode("12345678"), "12345678");
});

test("hidden TOTP codes have one dot per digit, since Raycast spaces out each character of a tag", () => {
  const { hiddenTotpCode } = loadView("utils.ts", { "@raycast/api": { Color: {}, Icon: {} } }) as unknown as {
    hiddenTotpCode: (code: string) => string;
  };
  assert.equal(hiddenTotpCode("123456"), "⦁⦁⦁\u2005⦁⦁⦁");
  assert.equal(hiddenTotpCode("123456").length, "123\u2002456".length);
  assert.equal(hiddenTotpCode("12345678"), "⦁⦁⦁⦁⦁⦁⦁⦁");
});

test("Get TOTP Code generates codes from the listing instead of asking pass-cli for each item", async () => {
  let asked = 0;
  const fixture = totpCommandFixture(
    async () => ({ items: [{ ...item, hasTotp: true }], failedVaults: [] }),
    async () => {
      asked++;
      return "123456";
    },
    undefined,
    {},
    () => "654321",
  );
  await new Promise(setImmediate);
  const row = actions(fixture.render()).find((entry) => entry.title === item.title);
  assert.equal((row?.accessories as { tag: { value: string } }[] | undefined)?.[0].tag.value, "654321");
  assert.equal(asked, 0);
});

test("Sort by puts names in alphabetical order, and dates newest first with undated items last", () => {
  const sortItems = sort.sortItems as unknown as (items: Item[], order: string, mostUsed: Item[]) => Item[];
  const titles = (items: Item[]) => items.map((entry) => entry.title).join();
  const items = [
    { ...item, title: "item 10", modifiedAt: "2026-01-01T00:00:00.000Z", createdAt: "2025-01-01T00:00:00.000Z" },
    { ...item, title: "Été", modifiedAt: "2025-06-01T00:00:00.000Z", createdAt: "2026-02-01T00:00:00.000Z" },
    { ...item, title: "item 9" },
  ];
  assert.equal(titles(sortItems(items, "name", [])), "Été,item 9,item 10");
  assert.equal(titles(sortItems(items, "modified", [])), "item 10,Été,item 9");
  assert.equal(titles(sortItems(items, "created", [])), "Été,item 10,item 9");
  assert.equal(sortItems(items, "mostUsed", items.slice(1)).length, 2);
});

test("Recently Used puts the item used last first, by Proton Pass or from Raycast, and never-used items last by name", () => {
  const sortItems = sort.sortItems as unknown as (
    items: Item[],
    order: string,
    mostUsed: Item[],
    lastUses?: Record<string, number>,
  ) => Item[];
  const titles = (items: Item[]) => items.map((entry) => entry.title).join();
  const items = [
    { ...item, itemId: "never-b", title: "Beta" },
    { ...item, itemId: "proton", title: "Filled by Proton Pass", lastUsedAt: "2026-12-01T10:00:00.000Z" },
    { ...item, itemId: "raycast", title: "Copied in Raycast" },
    { ...item, itemId: "both", title: "Both", lastUsedAt: "2026-11-01T10:00:00.000Z" },
    { ...item, itemId: "never-a", title: "Alpha" },
  ];
  const lastUses = {
    [format.itemKey(items[2])]: Date.parse("2026-12-05T10:00:00.000Z"),
    // Used in Raycast before Proton Pass last filled it: Proton Pass's use is the last.
    [format.itemKey(items[3])]: Date.parse("2026-10-01T10:00:00.000Z"),
  };
  assert.equal(
    titles(sortItems(items, "recentlyUsed", [], lastUses)),
    "Copied in Raycast,Filled by Proton Pass,Both,Alpha,Beta",
  );
  // Before pass-cli 2.7.1, items have no date from Proton Pass: Raycast's uses alone count.
  const older = items.map((entry) => ({ ...entry, lastUsedAt: undefined }));
  assert.equal(
    titles(sortItems(older, "recentlyUsed", [], lastUses)),
    "Copied in Raycast,Both,Alpha,Beta,Filled by Proton Pass",
  );
});

test("Recently Used is offered after Most Used in Sort by, the search bar's menu and both commands' preferences", () => {
  const titles = (element: unknown) =>
    actions(element)
      .slice(1)
      .map((entry) => entry.title)
      .join();
  const onChange = () => undefined;
  const menus = loadView("sort.tsx", {
    "@raycast/api": {
      Icon: {},
      Action: {},
      ActionPanel: {},
      List: { Dropdown: {} },
      getPreferenceValues: () => ({ sortBy: "recentlyUsed" }),
    },
    "@raycast/utils": { useFrecencySorting: () => ({ data: [] }) },
    "./shortcuts": shortcuts,
  });
  assert.equal(
    titles((menus.SortByMenu as Component)({ value: "recentlyUsed", onChange })),
    "Most Used,Recently Used,Name,Last Modified,Date Created",
  );
  assert.equal(
    titles((menus.SortItemsByDropdown as Component)({ value: "recentlyUsed", onChange })),
    "Sort by Most Used,Sort by Recently Used,Sort by Name,Sort by Last Modified,Sort by Date Created",
  );
  const manifest = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as {
    commands: { name: string; preferences?: { name: string; default?: string; data?: { value: string }[] }[] }[];
  };
  for (const command of ["search-items", "get-totp"]) {
    const sortBy = manifest.commands
      .find((entry) => entry.name === command)
      ?.preferences?.find((preference) => preference.name === "sortBy");
    assert.equal(sortBy?.data?.map((choice) => choice.value).join(), "mostUsed,recentlyUsed,name,modified,created");
    // Saved choices keep their meaning.
    assert.equal(sortBy?.default, "mostUsed");
  }
  assert.equal((menus.preferredSortOrder as unknown as () => string)(), "recentlyUsed");
});

test("Sort by changes Browse Items' order, and holds for the item lists opened next from the same window", () => {
  const sortChoice = choiceOf("mostUsed");
  const items = [
    { ...item, itemId: "b", title: "Beta", modifiedAt: "2026-01-01T00:00:00.000Z" },
    { ...item, itemId: "a", title: "Alpha", modifiedAt: "2025-01-01T00:00:00.000Z" },
  ];
  const titles = (list: Element) => (list.props.children as Element[]).map((row) => row.props.title).join();
  const first = loadItemList();
  const list = first.render(items, [], { sortChoice });
  assert.equal(titles(list), "Beta,Alpha");
  const menu = (list.props.children as Element[])[0].props.actions as Element;
  assert.equal(menu.props.sortOrder, "mostUsed");
  (menu.props.onSortOrderChange as (order: string) => void)("name");
  assert.equal(titles(first.render(items, [], { sortChoice })), "Alpha,Beta");
  assert.equal(sortChoice.get(), "name");
  // A vault opened next from the vault list starts in the order chosen.
  assert.equal(titles(loadItemList().render(items, [], { sortChoice })), "Alpha,Beta");
});

test("Get TOTP Code sorts like Browse Items, and a copied code counts as a use", async () => {
  const fixture = totpCommandFixture(
    async () => ({
      items: [
        { ...item, itemId: "b", title: "Beta", hasTotp: true },
        { ...item, itemId: "a", title: "Alpha", hasTotp: true },
      ],
      failedVaults: [],
    }),
    undefined,
    undefined,
    {},
    () => "654321",
  );
  await new Promise(setImmediate);
  const rows = () => actions(fixture.render()).filter((entry) => entry.accessories);
  assert.equal(
    rows()
      .map((row) => row.title)
      .join(),
    "Beta,Alpha",
  );
  const sortMenu = actions(rows()[0].actions).find((entry) => "onChange" in entry && "value" in entry)!;
  assert.equal(sortMenu.value, "mostUsed");
  (sortMenu.onChange as (order: string) => void)("name");
  assert.equal(
    rows()
      .map((row) => row.title)
      .join(),
    "Alpha,Beta",
  );
  await (
    actions(rows()[0].actions).find((entry) => entry.title === "Copy TOTP Code")!.onAction as () => Promise<void>
  )();
  assert.deepEqual(
    fixture.visited.map((entry) => entry.itemId),
    ["a"],
  );
});

test("Get TOTP Code shows pinned codes first in their own section, and a copied code comes first in Recently Used", async () => {
  const fixture = totpCommandFixture(
    async () => ({
      items: [
        { ...item, itemId: "b", title: "Beta", hasTotp: true },
        { ...item, itemId: "k", title: "Kilo", hasTotp: true, pinned: true },
        { ...item, itemId: "a", title: "Alpha", hasTotp: true },
      ],
      failedVaults: [],
    }),
    undefined,
    undefined,
    {},
    () => "654321",
  );
  await new Promise(setImmediate);
  const rows = () => actions(fixture.render()).filter((entry) => entry.accessories);
  const titles = () =>
    rows()
      .map((row) => row.title)
      .join();
  const sortMenu = () => actions(rows()[0].actions).find((entry) => "onChange" in entry && "value" in entry)!;
  (sortMenu().onChange as (order: string) => void)("name");
  assert.equal(titles(), "Kilo,Alpha,Beta");
  assert.equal(
    actions(fixture.render())
      .filter((entry) => entry.title === "Pinned" || entry.title === "All Items")
      .map((entry) => entry.title)
      .join(),
    "Pinned,All Items",
  );
  await (
    actions(rows()[2].actions).find((entry) => entry.title === "Copy TOTP Code")!.onAction as () => Promise<void>
  )();
  (sortMenu().onChange as (order: string) => void)("recentlyUsed");
  assert.equal(titles(), "Kilo,Beta,Alpha");
});

test("Get TOTP Code has Browse Items' vault menu, with the vaults that have codes and their counts", async () => {
  const fixture = totpCommandFixture(
    async () => ({
      items: [
        { ...item, itemId: "a", title: "Alpha", hasTotp: true },
        { ...item, shareId: "work", vaultName: "Work", itemId: "b", title: "Beta", hasTotp: true },
        { ...item, shareId: "work", vaultName: "Work", itemId: "c", title: "Gamma", hasTotp: true },
        {
          ...item,
          shareId: "share-1",
          vaultName: "Unknown Vault",
          itemId: "d",
          title: "Delta",
          hasTotp: true,
          sharedWithMe: true,
        },
        { ...item, shareId: "empty", vaultName: "No Codes", itemId: "e", title: "Epsilon" },
      ],
      failedVaults: [],
    }),
    undefined,
    undefined,
    {},
    () => "654321",
  );
  await new Promise(setImmediate);
  const menu = () =>
    (fixture.render().props.searchBarAccessory as Element).props as {
      vaults: Vault[];
      itemCounts: Map<string, number>;
      onVaultChange: (shareId: string) => void;
    };
  const titles = () =>
    actions(fixture.render())
      .filter((entry) => entry.accessories)
      .map((row) => row.title)
      .join();
  assert.equal(
    menu()
      .vaults.map((vault) => vault.name)
      .join(),
    "Personal,Work,Shared with Me",
  );
  // Arrays made in the module's context: compared as text.
  assert.equal(Array.from(menu().itemCounts.values()).join(), "1,2,1");
  assert.equal(titles(), "Alpha,Beta,Gamma,Delta");
  menu().onVaultChange("work");
  assert.equal(titles(), "Beta,Gamma");
  menu().onVaultChange(menu().vaults[2].shareId);
  assert.equal(titles(), "Delta");
});

test("Hide Codes shows dots instead of the codes until Show Codes, and copying still gives the code", async () => {
  for (const hideCodes of [false, true]) {
    const fixture = totpCommandFixture(
      async () => ({ items: [{ ...item, hasTotp: true }], failedVaults: [] }),
      undefined,
      undefined,
      {},
      () => "654321",
      null,
      { hideCodes },
    );
    await new Promise(setImmediate);
    const row = () => actions(fixture.render()).find((entry) => entry.title === item.title)!;
    const tag = () => (row().accessories as { tag: { value: string } }[])[0].tag.value;
    const action = (title: string) => actions(row().actions).find((entry) => entry.title === title);
    assert.equal(tag(), hideCodes ? "••••••" : "654321");
    assert.equal(Boolean(action("Show Codes")), hideCodes);
    await (action("Copy TOTP Code")!.onAction as () => Promise<void>)();
    assert.deepEqual(fixture.copied, ["654321"]);
    // Like Raycast's own Copy actions, a HUD closes Raycast once copied.
    assert.deepEqual(fixture.huds, ["TOTP Code Copied"]);
    if (!hideCodes) continue;
    (action("Show Codes")!.onAction as () => void)();
    assert.equal(tag(), "654321");
    (action("Hide Codes")!.onAction as () => void)();
    assert.equal(tag(), "••••••");
  }
});

test("a new TOTP period during the listing waits for it instead of asking pass-cli for each cached item", async () => {
  let now = 0;
  let tick!: () => void;
  let asked = 0;
  let listed = false;
  let finishListing!: () => void;
  const listing = new Promise<void>((resolve) => {
    finishListing = resolve;
  });
  const fixture = totpCommandFixture(
    async () => {
      await listing;
      listed = true;
      return { items: [{ ...item, hasTotp: true }], failedVaults: [] };
    },
    async () => {
      asked++;
      return "123456";
    },
    undefined,
    {
      Date: class extends Date {
        static now() {
          return now;
        }
      },
      setInterval: (callback: () => void) => {
        tick = callback;
        return 0;
      },
    },
    // Codes are only generated here for listed items.
    () => (listed ? "654321" : undefined),
    [{ ...item, hasTotp: true }],
  );
  await new Promise(setImmediate);
  const loading = actions(fixture.render()).find((entry) => entry.title === item.title)!;
  assert.equal((loading.accessories as { tag: { value: string } }[])[0].tag.value, "Loading…");
  now = 30_000;
  tick();
  finishListing();
  await new Promise(setImmediate);
  const row = actions(fixture.render()).find((entry) => entry.title === item.title)!;
  assert.equal((row.accessories as { tag: { value: string } }[])[0].tag.value, "654321");
  assert.equal(asked, 0);
});

test("TOTP Retry keeps unsaved visible codes when their vault fails, then removes them after a successful deletion", async () => {
  let calls = 0;
  const fixture = totpCommandFixture(
    async () => {
      calls++;
      return {
        items: calls === 1 ? [{ ...item, hasTotp: true }] : [],
        failedVaults:
          calls < 3
            ? [{ vault: { shareId: calls === 1 ? "other" : "vault", name: "Offline vault" }, message: "Offline" }]
            : [],
      };
    },
    async () => {
      if (calls > 1) throw new Error("Offline");
      return "123456";
    },
  );
  await new Promise(setImmediate);
  await fixture.toasts[0].primaryAction.onAction();
  const row = actions(fixture.render()).find((entry) => entry.title === item.title);
  assert.equal((row?.accessories as { tag: { value: string } }[] | undefined)?.[0].tag.value, "123456");
  assert.equal(fixture.writes.length, 0);
  await fixture.toasts[1].primaryAction.onAction();
  assert.equal(
    actions(fixture.render()).some((entry) => entry.title === item.title),
    false,
  );
  assert.deepEqual(fixture.writes, [[]]);
});

test("only the latest TOTP load can replace codes, cache, loading state, or errors", async () => {
  for (const olderFails of [false, true]) {
    let calls = 0;
    let finishOlder!: () => void;
    const oldResult = new Promise<void>((resolve) => {
      finishOlder = resolve;
    });
    const newer = { ...item, itemId: "new", title: "New login", hasTotp: true };
    const fixture = totpCommandFixture(async () => {
      calls++;
      if (calls === 1)
        return {
          items: [{ ...item, hasTotp: true }],
          failedVaults: [{ vault: { shareId: "other", name: "Other" }, message: "Offline" }],
        };
      if (calls === 2) {
        await oldResult;
        if (olderFails) throw new Error("Old failure");
        return { items: [{ ...item, hasTotp: true }], failedVaults: [] };
      }
      return { items: [newer], failedVaults: [] };
    });
    await new Promise(setImmediate);
    const retry = fixture.toasts[0].primaryAction.onAction;
    const older = retry();
    await new Promise(setImmediate);
    await retry();
    finishOlder();
    await older;
    const view = fixture.render();
    assert.equal(
      actions(view).some((entry) => entry.title === item.title),
      false,
    );
    assert.equal(
      actions(view).some((entry) => entry.title === newer.title),
      true,
    );
    assert.deepEqual(fixture.writes, [[newer]]);
    assert.equal(fixture.toasts.length, 1);
    assert.equal(view.props.isLoading, false);
  }
});

test("TOTP loads discard late code results and order in-flight cache writes", async () => {
  for (const stalled of ["codes", "cache"]) {
    let calls = 0;
    let finishOlder!: () => void;
    const wait = new Promise<void>((resolve) => {
      finishOlder = resolve;
    });
    const olderItem = { ...item, itemId: "old", title: "Old login", hasTotp: true };
    const newerItem = { ...item, itemId: "new", title: "New login", hasTotp: true };
    const fixture = totpCommandFixture(
      async () => {
        calls++;
        return {
          items: [calls === 2 ? olderItem : newerItem],
          failedVaults: calls === 1 ? [{ vault: { shareId: "other", name: "Other" }, message: "Offline" }] : [],
        };
      },
      async (_shareId, itemId) => {
        if (stalled === "codes" && itemId === "old") await wait;
        return "123456";
      },
      async (items) => {
        if (stalled === "cache" && items[0].itemId === "old") await wait;
      },
    );
    await new Promise(setImmediate);
    const retry = fixture.toasts[0].primaryAction.onAction;
    const older = retry();
    await new Promise(setImmediate);
    const newer = retry();
    await new Promise(setImmediate);
    if (stalled === "codes") await newer;
    else assert.equal(fixture.render().props.isLoading, true);
    finishOlder();
    await Promise.all([older, newer]);
    assert.equal(
      actions(fixture.render()).some((entry) => entry.title === olderItem.title),
      false,
    );
    assert.equal(
      actions(fixture.render()).some((entry) => entry.title === newerItem.title),
      true,
    );
    assert.deepEqual(fixture.writes.at(-1), [newerItem]);
    assert.equal(fixture.writes.length, stalled === "codes" ? 1 : 2);
    assert.equal(fixture.render().props.isLoading, false);
  }
});

test("expired TOTP codes are hidden and cannot be copied after a failed Retry", async () => {
  let now = 0;
  let calls = 0;
  const fixture = totpCommandFixture(
    async () => ({
      items: calls === 0 ? [{ ...item, hasTotp: true }] : [],
      failedVaults: [{ vault: { shareId: calls === 0 ? "other" : "vault", name: "Offline" }, message: "Offline" }],
    }),
    async () => {
      if (++calls > 1) throw new Error("Offline");
      return "123456";
    },
    undefined,
    {
      Date: class extends Date {
        static now() {
          return now;
        }
      },
    },
  );
  await new Promise(setImmediate);
  const row = actions(fixture.render()).find((entry) => entry.title === item.title)!;
  const oldCopy = actions(row.actions).find((entry) => entry.title === "Copy TOTP Code")!
    .onAction as () => Promise<void>;
  now = 30_000;
  await fixture.toasts[0].primaryAction.onAction();
  const expiredRow = actions(fixture.render()).find((entry) => entry.title === item.title)!;
  assert.equal((expiredRow.accessories as { tag: { value: string } }[])[0].tag.value, "Unavailable");
  assert.equal(
    actions(expiredRow.actions).some((entry) => entry.title === "Copy TOTP Code"),
    false,
  );
  await oldCopy();
  assert.deepEqual(fixture.copied, []);
  // Raycast stays open to show why.
  assert.deepEqual(fixture.huds, []);
  await new Promise(setImmediate);
});

test("a boundary refresh fetches current codes for a list that replaced its snapshot", async () => {
  let now = 0;
  let tick!: () => void;
  let listings = 0;
  let codes = 0;
  let finishListingCode!: (code: string) => void;
  let finishRefreshCode!: (code: string) => void;
  const listingCode = new Promise<string>((resolve) => {
    finishListingCode = resolve;
  });
  const refreshCode = new Promise<string>((resolve) => {
    finishRefreshCode = resolve;
  });
  const replacement = { ...item, itemId: "replacement", title: "Replacement", hasTotp: true };
  const fixture = totpCommandFixture(
    async () => {
      listings++;
      return {
        items: [listings === 1 ? { ...item, hasTotp: true } : replacement],
        failedVaults: [{ vault: { shareId: "other", name: "Other" }, message: "Offline" }],
      };
    },
    async () => {
      codes++;
      if (codes === 2) return listingCode;
      if (codes === 3) return refreshCode;
      return codes === 1 ? "123456" : "654321";
    },
    undefined,
    {
      Date: class extends Date {
        static now() {
          return now;
        }
      },
      setInterval: (callback: () => void) => {
        tick = callback;
        return 0;
      },
    },
  );
  await new Promise(setImmediate);
  now = 29_999;
  const retry = fixture.toasts[0].primaryAction.onAction();
  await new Promise(setImmediate);
  now = 30_000;
  tick();
  finishListingCode("111111");
  await retry;
  finishRefreshCode("222222");
  await new Promise(setImmediate);
  const row = actions(fixture.render()).find((entry) => entry.title === replacement.title)!;
  assert.equal((row.accessories as { tag: { value: string } }[])[0].tag.value, "654321");
  assert.equal(codes, 4);
});

test("a slow code refresh retries in the new time step instead of waiting for another boundary", async () => {
  let now = 0;
  let tick!: () => void;
  let codes = 0;
  let finishOldCode!: (code: string) => void;
  const oldCode = new Promise<string>((resolve) => {
    finishOldCode = resolve;
  });
  const fixture = totpCommandFixture(
    async () => ({ items: [{ ...item, hasTotp: true }], failedVaults: [] }),
    async () => {
      codes++;
      if (codes === 2) return oldCode;
      return codes === 1 ? "123456" : "654321";
    },
    undefined,
    {
      Date: class extends Date {
        static now() {
          return now;
        }
      },
      setInterval: (callback: () => void) => {
        tick = callback;
        return 0;
      },
    },
  );
  await new Promise(setImmediate);
  now = 29_999;
  const row = actions(fixture.render()).find((entry) => entry.title === item.title)!;
  const refresh = actions(row.actions).find((entry) => entry.title === "Refresh Codes")!
    .onAction as () => Promise<void>;
  const pending = refresh();
  now = 30_000;
  tick();
  finishOldCode("111111");
  await pending;
  const updated = actions(fixture.render()).find((entry) => entry.title === item.title)!;
  assert.equal((updated.accessories as { tag: { value: string } }[])[0].tag.value, "654321");
  assert.equal(codes, 3);
  assert.equal(fixture.render().props.isLoading, false);
});

test("repeated slow TOTP responses stop with Retry instead of keeping refresh running", async () => {
  let now = 0;
  let codes = 0;
  const fixture = totpCommandFixture(
    async () => ({ items: [{ ...item, hasTotp: true }], failedVaults: [] }),
    async () => {
      codes++;
      if (codes === 2 || codes === 3) now += 31_000;
      return "123456";
    },
    undefined,
    {
      Date: class extends Date {
        static now() {
          return now;
        }
      },
    },
  );
  await new Promise(setImmediate);
  const row = actions(fixture.render()).find((entry) => entry.title === item.title)!;
  await (actions(row.actions).find((entry) => entry.title === "Refresh Codes")!.onAction as () => Promise<void>)();
  assert.equal(codes, 3);
  assert.equal(fixture.render().props.isLoading, false);
  const updated = actions(fixture.render()).find((entry) => entry.title === item.title)!;
  assert.equal((updated.accessories as { tag: { value: string } }[])[0].tag.value, "Unavailable");
  const retry = fixture.toasts.at(-1)?.primaryAction;
  assert.equal(typeof retry?.onAction, "function");
  await retry!.onAction();
  assert.equal(codes, 4);
});

test("TOTP session expiry clears rows and cache and prevents old copy callbacks or partial retries restoring them", async () => {
  for (const source of ["listing", "code", "refresh"]) {
    let listings = 0;
    let codes = 0;
    const fixture = totpCommandFixture(
      async () => {
        listings++;
        if (source === "listing" && listings === 2) throw new PassCliError("Session ended", "not_authenticated");
        return {
          items: listings < 3 ? [{ ...item, hasTotp: true }] : [],
          failedVaults: [{ vault: { shareId: listings < 3 ? "other" : "vault", name: "Offline" }, message: "Offline" }],
        };
      },
      async () => {
        if (++codes === 2 && source !== "listing") throw new PassCliError("Session ended", "not_authenticated");
        return "123456";
      },
    );
    await new Promise(setImmediate);
    const row = actions(fixture.render()).find((entry) => entry.title === item.title)!;
    const oldCopy = actions(row.actions).find((entry) => entry.title === "Copy TOTP Code")!
      .onAction as () => Promise<void>;
    if (source === "refresh") {
      await (actions(row.actions).find((entry) => entry.title === "Refresh Codes")!.onAction as () => Promise<void>)();
      listings++;
    } else await fixture.toasts[0].primaryAction.onAction();
    const errorView = fixture.render();
    assert.equal(errorView.props.error, "not_authenticated");
    assert.equal(fixture.clears, 1);
    assert.deepEqual(fixture.savedItems, []);
    await oldCopy();
    await new Promise(setImmediate);
    assert.deepEqual(fixture.copied, []);
    await (errorView.props.onRetry as () => Promise<void>)();
    assert.equal(fixture.render().props.error, "unknown");
    assert.equal(
      actions(fixture.render()).some((entry) => entry.title === item.title),
      false,
    );
  }
});

test("TOTP session reset clears an in-flight cache write and prevents that load restoring rows", async () => {
  let listings = 0;
  let rejectCodes = false;
  let finishWrite!: () => void;
  const write = new Promise<void>((resolve) => {
    finishWrite = resolve;
  });
  const fresh = { ...item, itemId: "new", title: "New login", hasTotp: true };
  const fixture = totpCommandFixture(
    async () => {
      listings++;
      return {
        items: [listings === 1 ? { ...item, hasTotp: true } : fresh],
        failedVaults: listings === 1 ? [{ vault: { shareId: "other", name: "Other" }, message: "Offline" }] : [],
      };
    },
    async () => {
      if (rejectCodes) throw new PassCliError("Session ended", "not_authenticated");
      return "123456";
    },
    async () => write,
  );
  await new Promise(setImmediate);
  const loading = fixture.toasts[0].primaryAction.onAction();
  await new Promise(setImmediate);
  rejectCodes = true;
  const row = actions(fixture.render()).find((entry) => entry.title === item.title)!;
  const refreshing = (
    actions(row.actions).find((entry) => entry.title === "Refresh Codes")!.onAction as () => Promise<void>
  )();
  await new Promise(setImmediate);
  finishWrite();
  await Promise.all([loading, refreshing]);
  assert.equal(fixture.render().props.error, "not_authenticated");
  assert.deepEqual(fixture.savedItems, []);
  assert.equal(fixture.clears, 1);
});

test("an empty failed selected vault offers lasting Retry while other vaults load", async () => {
  const harness = hookHarness();
  const vault = { shareId: "vault", name: "Personal" };
  let calls = 0;
  let writes = 0;
  const { SearchItemsView } = loadView("search-items-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      List: { Dropdown: { Section: {}, Item: {} } },
      Icon: {},
      getPreferenceValues: () => ({}),
      Toast: { Style: {} },
      showToast: async () => undefined,
    },
    "@raycast/utils": { usePromise: () => ({ isLoading: false }) },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listItems: async () => [],
      listVaultsAndItems: async () => {
        calls++;
        if (calls === 2) throw new PassCliError("Offline retry", "network_error");
        return {
          vaults: [vault, { shareId: "other", name: "Other" }],
          items: [{ ...item, shareId: "other" }],
          failedVaults: [{ vault, message: "Offline" }],
        };
      },
    },
    "./types": { PassCliError },
    "./cache": {
      getCachedItems: async () => null,
      getCachedFolders: async () => null,
      getCachedVaults: async () => null,
      setCachedItems: async () => {
        writes++;
      },
      setCachedFolders: async () => undefined,
      setCachedVaults: async () => {
        writes++;
      },
    },
    "./error-views": { renderErrorView: (type: unknown) => (type ? { props: { error: type } } : null) },
    "./login-view": {},
    "./format": {},
    "./item-list": {},
    "./refresh": refresh,
    "./item-counts": itemCounts,
  });
  const render = () => harness.render(SearchItemsView, { initialVault: vault });
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  assert.equal((render().props.items as Item[]).length, 0);
  const empty = render().props.emptyView as { title: string; description: string; onRetry: () => Promise<void> };
  assert.equal(empty.title, "Couldn't Load Items");
  assert.equal(empty.description, "Offline");
  await empty.onRetry();
  assert.equal(calls, 2);
  assert.equal(writes, 0);
  const retriedEmpty = render().props.emptyView as typeof empty;
  assert.equal(retriedEmpty.description, "Offline retry");
  assert.equal(typeof retriedEmpty.onRetry, "function");
});

function searchItemsFixture(services: {
  "./pass-cli": unknown;
  "./cache": unknown;
  "./item-counts"?: unknown;
  "./error-views"?: unknown;
}) {
  const harness = hookHarness();
  const { SearchItemsView } = loadView("search-items-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      List: { Dropdown: { Section: {}, Item: {} } },
      Icon: {},
      getPreferenceValues: () => ({}),
      Toast: { Style: {} },
      showToast: async () => undefined,
    },
    "@raycast/utils": { usePromise: () => ({ isLoading: false }) },
    "./types": { PassCliError },
    "./error-views": { renderErrorView: (type: unknown) => (type ? { props: { error: type } } : null) },
    "./login-view": {},
    "./format": {},
    "./item-list": {},
    "./refresh": refresh,
    "./item-counts": itemCounts,
    ...services,
  });
  return { harness, SearchItemsView };
}

test("an ended session shows the login screen at once, without showing the saved items first", async () => {
  let shownSaved = false;
  let listings = 0;
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      endedSessionError: async () => new PassCliError("Not authenticated.", "not_authenticated"),
      listItems: async () => [],
      listVaultsAndItems: async () => {
        listings++;
        return { vaults: [], items: [], failedVaults: [] };
      },
    },
    "./cache": {
      getCachedItems: async () => ({ data: [item], isStale: false }),
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: false }),
    },
    "./item-counts": {
      ...itemCounts,
      // Counted when the saved items show.
      countItemsByVault: (...args: Parameters<typeof itemCounts.countItemsByVault>) => {
        shownSaved = true;
        return itemCounts.countItemsByVault(...args);
      },
    },
  });
  const render = () => harness.render(SearchItemsView, {});
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  assert.equal(shownSaved, false);
  assert.equal(listings, 0);
  // NotLoggedInView, which reloads once logged in.
  assert.equal(typeof render().props.reload, "function");
});

test("a slow session check doesn't hold the saved items back, and an ended session still shows the login screen", async () => {
  let shownSaved = false;
  let listings = 0;
  let endSession: (error: PassCliError) => void = () => undefined;
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      SESSION_CHECK_WAIT_MS: 5,
      endedSessionError: () =>
        new Promise((resolve) => {
          endSession = resolve;
        }),
      listItems: async () => [],
      listVaultsAndItems: async () => {
        listings++;
        return { vaults: [], items: [], failedVaults: [] };
      },
    },
    "./cache": {
      getCachedItems: async () => ({ data: [item], isStale: false }),
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: false }),
    },
    "./item-counts": {
      ...itemCounts,
      // Counted when the saved items show.
      countItemsByVault: (...args: Parameters<typeof itemCounts.countItemsByVault>) => {
        shownSaved = true;
        return itemCounts.countItemsByVault(...args);
      },
    },
  });
  const render = () => harness.render(SearchItemsView, {});
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(shownSaved, true);
  // The listing waits for the answer.
  assert.equal(listings, 0);

  endSession(new PassCliError("Not authenticated.", "not_authenticated"));
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.equal(typeof render().props.reload, "function");
  assert.equal(listings, 0);
});

test("an item list opened from the vault list once the session is confirmed doesn't ask pass-cli again", async () => {
  let checks = 0;
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      endedSessionError: async () => {
        checks++;
        return undefined;
      },
      listItems: async () => [],
      // Still listing: the saved items are on screen.
      listVaultsAndItems: () => new Promise(() => undefined),
    },
    "./cache": {
      getCachedItems: async () => ({ data: [item], isStale: false }),
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: false }),
    },
  });
  const props = { initialVault: { shareId: "vault", name: "Personal" }, sessionConfirmed: true };
  harness.render(SearchItemsView, props);
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  assert.equal(checks, 0);
  // The saved items show at once, rather than after pass-cli answers.
  assert.equal((harness.render(SearchItemsView, props).props.items as Item[]).length, 1);
});

test("Shared with Me opened with nothing saved waits for the vaults, rather than showing items that then move", async () => {
  const previewed = async (initialVault: Vault) => {
    const shareIds: string[] = [];
    const { harness, SearchItemsView } = searchItemsFixture({
      "./pass-cli": {
        endedSessionError: async () => undefined,
        listItems: async (shareId: string) => {
          shareIds.push(shareId);
          return [{ ...item, shareId }];
        },
        listVaultsAndItems: () => new Promise(() => undefined),
      },
      "./cache": {
        getCachedItems: async () => null,
        getCachedFolders: async () => null,
        getCachedVaults: async () => null,
      },
    });
    harness.render(SearchItemsView, { initialVault, sessionConfirmed: true });
    harness.effects.forEach((effect) => effect());
    await new Promise(setImmediate);
    return shareIds.join();
  };
  assert.equal(await previewed({ shareId: "vault", name: "Personal" }), "vault");
  // An item shared with the user that is also in one of their vaults shows with that vault only.
  assert.equal(await previewed(sharedItems.SHARED_WITH_ME), "");
});

test("the vault list passes on a session it confirmed to the item lists it opens", async () => {
  const harness = hookHarness();
  const { VaultsView } = loadView("vaults-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      List: { Item: {}, EmptyView: {} },
      ActionPanel: {},
      Action: { Push: {}, CopyToClipboard: {}, OpenInBrowser: {} },
      Icon: {},
      Keyboard: { Shortcut: { Common: { Copy: {} } } },
      getPreferenceValues: () => ({}),
      useNavigation: () => ({ push: () => undefined }),
    },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listVaultSharing: async () => new Map(),
      listVaultsAndItems: async () => ({
        vaults: [{ shareId: "vault", name: "Personal" }, sharedItems.SHARED_WITH_ME],
        items: [{ ...item, shareId: "item-share", sharedWithMe: true }],
        failedVaults: [],
      }),
    },
    "./types": { PassCliError },
    "./search-items-view": {},
    "./error-views": {},
    "./login-view": {},
    "./cache": {
      getCachedItems: async () => null,
      getCachedFolders: async () => null,
      getCachedVaults: async () => null,
      getCachedSharing: async () => null,
      setCachedSharing: async () => undefined,
      setCachedItems: async () => undefined,
      setCachedFolders: async () => undefined,
      setCachedVaults: async () => undefined,
    },
    "./item-counts": itemCounts,
    "./refresh": refresh,
    "./shortcuts": shortcuts,
    "./vault-sharing": vaultSharing,
  });
  const confirmed = () =>
    actions(harness.render(VaultsView, { startOnItems: false }))
      .flatMap((entry) => (entry.actions ? actions(entry.actions) : []))
      .filter((entry) => entry.title === "View Items")
      .map((entry) => (entry.target as Element).props.sessionConfirmed);
  harness.render(VaultsView, { startOnItems: false });
  const [load] = harness.effects;
  load();
  await new Promise(setImmediate);
  // All Vaults, the vault and Shared with Me.
  assert.equal(confirmed().join(), "true,true,true");
  // They share one folders' order for the window, which opens on Sort folders by: Name by default.
  const folderChoices = actions(harness.render(VaultsView, { startOnItems: false }))
    .flatMap((entry) => (entry.actions ? actions(entry.actions) : []))
    .filter((entry) => entry.title === "View Items")
    .map((entry) => (entry.target as Element).props.folderSortChoice as SortChoice);
  assert.equal(folderChoices.length, 3);
  assert.ok(folderChoices.every((choice) => choice === folderChoices[0]));
  assert.equal(folderChoices[0].get(), "name");
});

test("the vault list shows and saves items before optional sharing, from complete listings only", async () => {
  const personal = { shareId: "vault", name: "Personal" };
  const added = { shareId: "added", name: "Added" };
  const saved: string[] = [];
  const pendingSharing: ((sharing: Map<string, unknown>) => void)[] = [];
  let failing = true;
  const harness = hookHarness();
  const { VaultsView } = loadView("vaults-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      List: { Item: {}, EmptyView: {} },
      ActionPanel: {},
      Action: { Push: {}, CopyToClipboard: {}, OpenInBrowser: {} },
      Icon: {},
      Keyboard: { Shortcut: { Common: { Copy: {} } } },
      getPreferenceValues: () => ({}),
      useNavigation: () => ({ push: () => undefined }),
    },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listVaultSharing: () => new Promise((resolve) => pendingSharing.push(resolve)),
      listVaultsAndItems: async () => ({
        vaults: [personal, added],
        items: [item],
        failedVaults: failing ? [{ vault: added, message: "Offline" }] : [],
      }),
    },
    "./types": { PassCliError },
    "./search-items-view": {},
    "./error-views": {},
    "./login-view": {},
    "./cache": {
      getCachedItems: async () => null,
      getCachedFolders: async () => null,
      getCachedVaults: async () => null,
      getCachedSharing: async () => null,
      setCachedSharing: async () => {
        saved.push("sharing");
      },
      setCachedItems: async () => {
        saved.push("items");
      },
      setCachedFolders: async () => undefined,
      setCachedVaults: async () => {
        saved.push("vaults");
      },
    },
    "./item-counts": itemCounts,
    "./refresh": refresh,
    "./shortcuts": shortcuts,
    "./vault-sharing": vaultSharing,
  });
  harness.render(VaultsView, { startOnItems: false });
  const [load] = harness.effects;
  load();
  await new Promise(setImmediate);
  const view = harness.render(VaultsView, { startOnItems: false });
  assert.equal(view.props.isLoading, false);
  const row = actions(view).find((entry) => entry.title === personal.name)!;
  assert.ok(row);
  assert.deepEqual(JSON.parse(JSON.stringify(row.accessories)), [{ text: "1 item" }]);
  assert.deepEqual(saved, []);
  pendingSharing[0](new Map([["vault", { role: "owner", isShared: true }]]));
  await new Promise(setImmediate);
  const sharedRow = actions(harness.render(VaultsView, { startOnItems: false })).find(
    (entry) => entry.title === personal.name,
  )!;
  assert.deepEqual(JSON.parse(JSON.stringify(sharedRow.accessories)), [
    { tooltip: "Shared by you" },
    { text: "1 item" },
  ]);
  // Saved without its items, the vault that failed would count 0 items on the next open.
  assert.deepEqual(saved, ["sharing"]);

  failing = false;
  load();
  await new Promise(setImmediate);
  assert.deepEqual(saved.sort(), ["items", "sharing", "vaults"]);
  pendingSharing[1](new Map([["vault", { role: "owner", isShared: true }]]));
  await new Promise(setImmediate);
  assert.deepEqual(saved.sort(), ["items", "sharing", "sharing", "vaults"]);
});

test("Sort vaults by puts vaults by name or by item count, the uncounted last", () => {
  const sortVaults = sort.sortVaults as unknown as (
    vaults: Vault[],
    order: string,
    countOf: (vault: Vault) => number | undefined,
    mostUsed: Vault[],
  ) => Vault[];
  const vaults = [
    { shareId: "w", name: "work" },
    { shareId: "p", name: "Personal" },
    { shareId: "a", name: "Archive" },
  ];
  const counts = new Map([
    ["w", 12],
    ["p", 40],
  ]);
  const names = (order: string) =>
    sortVaults(vaults, order, (vault) => counts.get(vault.shareId), vaults.slice(1))
      .map((vault) => vault.name)
      .join();
  assert.equal(names("name"), "Archive,Personal,work");
  assert.equal(names("itemCount"), "Personal,work,Archive");
  assert.equal(names("mostUsed"), "Personal,Archive");
});

test("Sort folders by opens on Name unless Raycast's settings hold another of its orders", () => {
  const preferredWith = (preferences: Record<string, unknown>) =>
    loadView("sort.tsx", {
      "@raycast/api": { Icon: {}, getPreferenceValues: () => preferences },
      "@raycast/utils": { useFrecencySorting: (data: unknown[]) => ({ data, visitItem: () => undefined }) },
      "./shortcuts": shortcuts,
    }).preferredFolderSortOrder as unknown as () => string;
  // A new setting: until it's changed, folders stay by name, as before it existed.
  assert.equal(preferredWith({})(), "name");
  assert.equal(preferredWith({ sortFoldersBy: "itemCount" })(), "itemCount");
  assert.equal(preferredWith({ sortFoldersBy: "mostUsed" })(), "mostUsed");
  assert.equal(preferredWith({ sortFoldersBy: "modified" })(), "name");

  // A setting of Browse Items, after Sort items by and Sort vaults by, which keep their place and saved values.
  type Preference = { name: string; title: string; description: string; default: string; data: Preference[] };
  type Choice = { title: string; value: string };
  const manifest = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as {
    commands: { name: string; preferences?: Preference[] }[];
  };
  const preferences = manifest.commands.find((command) => command.name === "search-items")?.preferences ?? [];
  assert.deepEqual(
    preferences.map((preference) => preference.name),
    ["sortBy", "sortVaultsBy", "sortFoldersBy"],
  );
  const setting = preferences[2];
  assert.equal(setting.title, "Sort folders by");
  assert.equal(setting.default, "name");
  assert.deepEqual(
    (setting.data as unknown as Choice[]).map((choice) => `${choice.title}: ${choice.value}`),
    ["Name: name", "Item Count: itemCount", "Most Used: mostUsed"],
  );
  // Short enough for Raycast's settings to show it whole, without Show more.
  assert.ok([...setting.description].length <= 80, setting.description);
});

test("Sort Folders by is on ⌘⇧S, as Sort by on an item, and names the orders as the setting does", () => {
  const chosen: string[] = [];
  const { SortFoldersByMenu } = loadView("sort.tsx", {
    "@raycast/api": { ActionPanel: { Submenu: {} }, Action: {}, Icon: {}, getPreferenceValues: () => ({}) },
    "@raycast/utils": {},
    "./shortcuts": shortcuts,
  });
  const menu = SortFoldersByMenu({ value: "name", onChange: (order: string) => chosen.push(order) });
  assert.equal(menu.props.title, "Sort Folders by");
  assert.equal(JSON.stringify(menu.props.shortcut), JSON.stringify(shortcuts.platformShortcut(["cmd", "shift"], "s")));
  // Made in another context, the array is compared as text.
  const choices = Array.from(menu.props.children as Element[]).map((choice) => choice.props);
  assert.equal(choices.map((choice) => choice.title).join(), "Name,Item Count,Most Used");
  choices.forEach((choice) => (choice.onAction as () => void)());
  assert.deepEqual(chosen, ["name", "itemCount", "mostUsed"]);
});

test("the vault menu follows the vaults' order, and only a vault chosen in it counts as a use", () => {
  const visits: string[] = [];
  const changes: string[] = [];
  const { VaultDropdown } = loadView("vault-dropdown.tsx", {
    react: { useRef: (current: unknown) => ({ current }) },
    "@raycast/api": { List: { Dropdown: { Item: {}, Section: {} } }, Icon: {} },
    "./item-counts": itemCounts,
    "./sort": {
      ...sort,
      useVaultFrecency: (data: Vault[]) => ({ data, visitItem: (vault: Vault) => visits.push(vault.shareId) }),
    },
  });
  const menu = VaultDropdown({
    vaults: [{ shareId: "w", name: "Work" }, { shareId: "p", name: "Personal" }, sharedItems.SHARED_WITH_ME],
    itemCounts: new Map([
      ["w", 3],
      ["p", 1],
    ]),
    order: "itemCount",
    onVaultChange: (shareId: string) => changes.push(shareId),
  } as unknown as Record<string, unknown>);
  assert.equal(
    actions(menu)
      .filter((entry) => typeof entry.value === "string")
      .map((entry) => entry.value)
      .join(),
    "all,w,p,shared-with-me",
  );
  const onChange = menu.props.onChange as (shareId: string) => void;
  // The vault Raycast opens on, then one the user picks.
  onChange("w");
  onChange("p");
  assert.equal(changes.join(), "w,p");
  assert.equal(visits.join(), "p");
});
test("the vault list is sorted by name by default, and Sort by or its search bar menu reorders it and the vault menus opened from it", async () => {
  const harness = hookHarness();
  const { VaultsView } = loadView("vaults-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      List: { Item: {}, EmptyView: {} },
      ActionPanel: {},
      Action: { Push: {}, CopyToClipboard: {}, OpenInBrowser: {} },
      Icon: {},
      Keyboard: { Shortcut: { Common: { Copy: {} } } },
      getPreferenceValues: () => ({}),
      useNavigation: () => ({ push: () => undefined }),
    },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listVaultSharing: async () => new Map(),
      listVaultsAndItems: async () => ({
        vaults: [
          { shareId: "b", name: "Beta" },
          { shareId: "a", name: "Alpha" },
        ],
        items: [
          { ...item, shareId: "b", itemId: "1" },
          { ...item, shareId: "b", itemId: "2" },
          { ...item, shareId: "a", itemId: "3" },
        ],
        failedVaults: [],
      }),
    },
    "./types": { PassCliError },
    "./search-items-view": {},
    "./error-views": {},
    "./login-view": {},
    "./cache": {
      getCachedItems: async () => null,
      getCachedFolders: async () => null,
      getCachedVaults: async () => null,
      getCachedSharing: async () => null,
      setCachedSharing: async () => undefined,
      setCachedItems: async () => undefined,
      setCachedFolders: async () => undefined,
      setCachedVaults: async () => undefined,
    },
    "./item-counts": itemCounts,
    "./refresh": refresh,
    "./shortcuts": shortcuts,
    "./vault-sharing": vaultSharing,
  });
  harness.render(VaultsView, { startOnItems: false });
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  const rows = () =>
    actions(harness.render(VaultsView, { startOnItems: false })).filter(
      (entry) => entry.actions && entry.title !== "All Vaults",
    );
  assert.equal(
    rows()
      .map((row) => row.title)
      .join(),
    "Alpha,Beta",
  );
  const sortMenu = actions(rows()[0].actions).find((entry) => "onChange" in entry && "value" in entry)!;
  assert.equal(sortMenu.value, "name");
  (sortMenu.onChange as (order: string) => void)("itemCount");
  assert.equal(
    rows()
      .map((row) => row.title)
      .join(),
    "Beta,Alpha",
  );
  // The item lists opened from here show their vault menu in the same order.
  const open = actions(rows()[0].actions).find((entry) => entry.title === "View Items")!;
  assert.equal((open.target as Element).props.vaultOrder, "itemCount");
  // The search bar menu shows the same order and changes it too.
  const dropdown = harness.render(VaultsView, { startOnItems: false }).props.searchBarAccessory as Element;
  assert.equal(dropdown.props.value, "itemCount");
  (dropdown.props.onChange as (order: string) => void)("name");
  assert.equal(
    rows()
      .map((row) => row.title)
      .join(),
    "Alpha,Beta",
  );
});

test("an older vault list load can't replace newer sharing or displayed counts", async () => {
  const vault = { shareId: "vault", name: "Personal" };
  const savedSharing: unknown[] = [];
  const pending: ((sharing: Map<string, unknown>) => void)[] = [];
  let listings = 0;
  const harness = hookHarness();
  const { VaultsView } = loadView("vaults-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      List: { Item: {}, EmptyView: {} },
      ActionPanel: {},
      Action: { Push: {}, CopyToClipboard: {}, OpenInBrowser: {} },
      Icon: {},
      Keyboard: { Shortcut: { Common: { Copy: {} } } },
      getPreferenceValues: () => ({}),
      useNavigation: () => ({ push: () => undefined }),
    },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listVaultSharing: () => new Promise((resolve) => pending.push(resolve)),
      listVaultsAndItems: async () => ({
        vaults: [vault],
        items: ++listings === 1 ? [item] : [item, { ...item, itemId: "second" }],
        failedVaults: [],
      }),
    },
    "./types": { PassCliError },
    "./search-items-view": {},
    "./error-views": {},
    "./login-view": {},
    "./cache": {
      getCachedItems: async () => null,
      getCachedFolders: async () => null,
      getCachedVaults: async () => null,
      getCachedSharing: async () => null,
      setCachedSharing: async (sharing: unknown) => {
        savedSharing.push(sharing);
      },
      setCachedItems: async () => undefined,
      setCachedFolders: async () => undefined,
      setCachedVaults: async () => undefined,
    },
    "./item-counts": itemCounts,
    "./refresh": refresh,
    "./shortcuts": shortcuts,
    "./vault-sharing": vaultSharing,
  });
  harness.render(VaultsView, { startOnItems: false });
  const [load] = harness.effects;
  load();
  await new Promise(setImmediate);
  load();
  await new Promise(setImmediate);

  // The newer load finishes first, then the older one.
  pending[1](new Map([["vault", { role: "viewer", isShared: true }]]));
  await new Promise(setImmediate);
  pending[0](new Map([["vault", { role: "owner", isShared: false }]]));
  await new Promise(setImmediate);
  assert.deepEqual(JSON.parse(JSON.stringify(savedSharing)), [{ vault: { role: "viewer", isShared: true } }]);
  const row = actions(harness.render(VaultsView, { startOnItems: false })).find((entry) => entry.title === vault.name)!;
  assert.deepEqual(JSON.parse(JSON.stringify(row.accessories)), [
    { tooltip: "Shared with you · Viewer" },
    { text: "2 items" },
  ]);
});

test("List Vaults opens Browse Items on the vault list, and says so when Browse Items is disabled", async () => {
  const { default: BrowseItems } = loadView("../search-items.tsx", { "./lib/vaults-view": { VaultsView: {} } });
  assert.equal(BrowseItems({}).props.startOnItems, true);
  assert.equal(BrowseItems({ launchContext: { openOn: "vaults" } }).props.startOnItems, false);
  const launched: unknown[] = [];
  const toasts: { title: string }[] = [];
  let isEnabled = true;
  const { default: ListVaults } = loadView("../list-vaults.tsx", {
    "@raycast/api": {
      LaunchType: { UserInitiated: "userInitiated" },
      Toast: { Style: { Failure: "failure" } },
      launchCommand: async (options: unknown) => {
        if (!isEnabled) throw new Error("Command is disabled");
        launched.push(options);
      },
      showToast: async (toast: { title: string }) => {
        toasts.push(toast);
      },
    },
    "./search-items": {},
  });
  await ListVaults({});
  assert.deepEqual(JSON.parse(JSON.stringify(launched)), [
    { name: "search-items", type: "userInitiated", context: { openOn: "vaults" } },
  ]);
  isEnabled = false;
  await ListVaults({});
  assert.equal(toasts[0].title, "Couldn't Open Browse Items");
});

test("Browse Items opens all items over the vaults, which load only once they're shown", async () => {
  const pushed: { view: Element; onPop?: () => void }[] = [];
  let listings = 0;
  const harness = hookHarness();
  const { VaultsView } = loadView("vaults-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      List: { Item: {}, EmptyView: {} },
      ActionPanel: {},
      Action: { Push: {}, CopyToClipboard: {}, OpenInBrowser: {} },
      Icon: {},
      Keyboard: { Shortcut: { Common: { Copy: {} } } },
      getPreferenceValues: () => ({}),
      useNavigation: () => ({
        push: (view: Element, onPop?: () => void) => {
          pushed.push({ view, onPop });
        },
      }),
    },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listVaultSharing: async () => new Map(),
      listVaultsAndItems: async () => {
        listings++;
        return { vaults: [{ shareId: "vault", name: "Personal" }], items: [item], failedVaults: [] };
      },
    },
    "./types": { PassCliError },
    "./search-items-view": {},
    "./error-views": {},
    "./login-view": {},
    "./cache": {
      getCachedItems: async () => null,
      getCachedFolders: async () => null,
      getCachedVaults: async () => null,
      getCachedSharing: async () => null,
      setCachedSharing: async () => undefined,
      setCachedItems: async () => undefined,
      setCachedFolders: async () => undefined,
      setCachedVaults: async () => undefined,
    },
    "./item-counts": itemCounts,
    "./refresh": refresh,
    "./shortcuts": shortcuts,
    "./vault-sharing": vaultSharing,
  });
  const render = () => harness.render(VaultsView, { startOnItems: true });
  render();
  // Twice, as React does in development: a second copy of the items would take a second Esc to leave.
  harness.effects.forEach((effect) => effect());
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  // All items, rather than a vault, and nothing listed for the vaults underneath meanwhile.
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].view.props.initialVault, undefined);
  assert.equal(listings, 0);

  pushed[0].onPop?.();
  await new Promise(setImmediate);
  assert.equal(listings, 1);
  const rows = (render().props.children as { props: { children: unknown[] } }).props.children.flat();
  const titles = rows.flatMap((row) => (row && typeof row === "object" ? [(row as Element).props.title] : []));
  assert.equal(titles.join(", "), "All Vaults, Personal");
});

test("a vault opened from the vault list keeps its count when its items can't be listed", async () => {
  const failed = { shareId: "vault", name: "Personal" };
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listItems: async () => {
        throw new PassCliError("Offline", "network_error");
      },
      listVaultsAndItems: async () => ({
        vaults: [failed, { shareId: "other", name: "Work" }],
        items: [{ ...item, shareId: "other" }],
        failedVaults: [{ vault: failed, message: "Offline" }],
      }),
    },
    "./cache": {
      getCachedItems: async () => null,
      getCachedVaults: async () => null,
      getCachedFolders: async () => null,
    },
  });
  const render = () => harness.render(SearchItemsView, { initialVault: { ...failed, itemCount: 7 } });
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  const dropdown = render().props.searchBarAccessory as Element;
  assert.deepEqual(Object.fromEntries(dropdown.props.itemCounts as Map<string, number>), { vault: 7, other: 1 });
});

test("Check Again in Search Items keeps the login screen until the items have loaded", async () => {
  const harness = hookHarness();
  const vault = { shareId: "vault", name: "Personal" };
  let isLoggedIn = false;
  const { SearchItemsView } = loadView("search-items-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      List: { Dropdown: { Section: {}, Item: {} } },
      Icon: {},
      getPreferenceValues: () => ({}),
      Toast: { Style: {} },
      showToast: async () => undefined,
    },
    "@raycast/utils": { usePromise: () => ({ isLoading: false }) },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listVaultsAndItems: async () => {
        if (!isLoggedIn) throw new PassCliError("Session ended", "not_authenticated");
        return { vaults: [vault], items: [item], failedVaults: [] };
      },
    },
    "./types": { PassCliError },
    "./cache": {
      getCachedItems: async () => ({ data: [item], timestamp: 0, isStale: true }),
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [vault], timestamp: 0, isStale: true }),
      setCachedItems: async () => undefined,
      setCachedFolders: async () => undefined,
      setCachedVaults: async () => undefined,
    },
    "./error-views": { renderErrorView: (type: unknown) => (type ? { props: { error: type } } : null) },
    "./login-view": {},
    "./format": {},
    "./item-list": {},
    "./refresh": refresh,
    "./item-counts": itemCounts,
  });
  const render = () => harness.render(SearchItemsView, {});
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  const notLoggedIn = render();
  assert.equal(typeof notLoggedIn.props.reload, "function");

  isLoggedIn = true;
  const checking = (notLoggedIn.props.reload as () => Promise<void>)();
  // No empty list, nor the ended session's vaults, while the items load.
  assert.equal(typeof render().props.reload, "function");
  assert.equal("items" in render().props, false);

  await checking;
  assert.deepEqual(render().props.items, [item]);
});

test("Login with Browser shows what's left to do, then reloads once the login succeeded", async () => {
  const harness = hookHarness();
  const url = "https://account.proton.me/desktop/login?app=pass#payload=FAKE_PAYLOAD_TOKEN";
  const statuses: unknown[] = [{ state: "none" }, { state: "succeeded" }];
  let reloads = 0;
  let finishReload = () => {};
  const reload = () => {
    reloads++;
    return new Promise<void>((done) => {
      finishReload = done;
    });
  };
  const { NotLoggedInView, LoginScreen } = loadView("login-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      Action: { OpenInBrowser: {}, Style: { Destructive: "destructive" } },
      ActionPanel: {},
      Icon: {},
      Keyboard: { Shortcut: { Common: { Refresh: {} } } },
      List: { EmptyView: {} },
      Toast: { Style: { Success: "success" } },
      showToast: async () => ({ hide: async () => undefined }),
    },
    "./core/login": {},
    "./pass-cli": {
      startBrowserLogin: async () => url,
      checkBrowserLogin: async () => statuses.shift(),
      cancelBrowserLogin: async () => undefined,
    },
    "./shortcuts": shortcuts,
    "./terminal": { openTerminalForLogin: () => undefined },
    "./types": { PassCliError, PROTON_PASS_CLI_DOCS: "https://example.com/docs" },
  });
  const screen = () => LoginScreen(harness.render(NotLoggedInView, { reload }).props);
  // The empty view holds its actions in a prop rather than in its children.
  const tree = (element: unknown): Element["props"][] =>
    actions(element).flatMap((props) => [props, ...(props.actions ? tree(props.actions) : [])]);
  const action = (title: string) => tree(screen()).find((props) => props.title === title);

  screen();
  const [checkLogin] = harness.effects;
  checkLogin();
  await new Promise(setImmediate);
  await (action("Login with Browser")?.onAction as () => Promise<void>)();

  const title = () => tree(screen()).find((props) => "description" in props)?.title;
  assert.equal(title(), "Log In in Your Browser");
  assert.equal(action("Open Login Page Again")?.url, url);
  assert.equal(reloads, 0);

  // The view checks on the login while it waits.
  checkLogin();
  await new Promise(setImmediate);
  assert.equal(reloads, 1);
  // Rather than an empty list, until the view has loaded.
  assert.equal(title(), "You're Logged In");

  // Still on screen once the view has loaded, the login didn't hold: the actions are back.
  finishReload();
  await new Promise(setImmediate);
  assert.equal(title(), "Not Logged In");
  assert.equal(typeof action("Login with Browser")?.onAction, "function");
});

test("a login started while a check is in flight lets it finish, and keeps its own status", async () => {
  const harness = hookHarness();
  const events: string[] = [];
  let finishCheck: (status: unknown) => void = () => undefined;
  const { NotLoggedInView } = loadView("login-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      Action: { OpenInBrowser: {}, Style: { Destructive: "destructive" } },
      ActionPanel: {},
      Icon: {},
      Keyboard: { Shortcut: { Common: { Refresh: {} } } },
      List: { EmptyView: {} },
      Toast: { Style: { Success: "success" } },
      showToast: async () => ({ hide: async () => undefined }),
    },
    "./core/login": {},
    "./pass-cli": {
      startBrowserLogin: async () => {
        events.push("start login");
        return "https://account.proton.me/desktop/login?app=pass#payload=FAKE_PAYLOAD_TOKEN";
      },
      checkBrowserLogin: () => {
        events.push("check");
        return new Promise((resolve) => {
          finishCheck = (status) => {
            events.push("check done");
            resolve(status);
          };
        });
      },
      cancelBrowserLogin: async () => undefined,
    },
    "./shortcuts": shortcuts,
    "./terminal": { openTerminalForLogin: () => undefined },
    "./types": { PassCliError, PROTON_PASS_CLI_DOCS: "https://example.com/docs" },
  });
  const login = () =>
    harness.render(NotLoggedInView, { reload: () => undefined }).props.login as {
      start: () => Promise<void>;
      status: { state: string };
    };

  login();
  const [checkLogin] = harness.effects;
  checkLogin();
  await new Promise(setImmediate);
  // Login with Browser pressed right away, while the check of an earlier login is still running.
  const starting = login().start();
  await new Promise(setImmediate);
  // That check would remove the new login's files, and report its own result over the new login's.
  assert.deepEqual(events, ["check"]);

  finishCheck({ state: "none" });
  await starting;
  assert.deepEqual(events, ["check", "check done", "start login"]);
  assert.equal(login().status.state, "waiting");
});

test("no check runs while a login is canceled, which would put it back on screen", async () => {
  const harness = hookHarness();
  const waiting = { state: "waiting", url: "https://account.proton.me/desktop/login?app=pass", isFinishing: false };
  let checks = 0;
  let finishCancel = () => {};
  const { NotLoggedInView } = loadView("login-view.tsx", {
    react: harness.react,
    "@raycast/api": {
      Action: { OpenInBrowser: {}, Style: { Destructive: "destructive" } },
      ActionPanel: {},
      Icon: {},
      Keyboard: { Shortcut: { Common: { Refresh: {} } } },
      List: { EmptyView: {} },
      Toast: { Style: { Success: "success" } },
      showToast: async () => ({ hide: async () => undefined }),
    },
    "./core/login": {},
    "./pass-cli": {
      startBrowserLogin: async () => waiting.url,
      // Still running for the extension, until its files are removed.
      checkBrowserLogin: async () => {
        checks++;
        return waiting;
      },
      cancelBrowserLogin: () =>
        new Promise<void>((done) => {
          finishCancel = done;
        }),
    },
    "./shortcuts": shortcuts,
    "./terminal": { openTerminalForLogin: () => undefined },
    "./types": { PassCliError, PROTON_PASS_CLI_DOCS: "https://example.com/docs" },
  });
  const login = () =>
    harness.render(NotLoggedInView, { reload: () => undefined }).props.login as {
      cancel: () => Promise<void>;
      status: { state: string };
    };

  login();
  const [checkLogin] = harness.effects;
  checkLogin();
  await new Promise(setImmediate);
  assert.equal(login().status.state, "waiting");

  const canceling = login().cancel();
  await new Promise(setImmediate);
  // The view checks on the login every second while it waits.
  checkLogin();
  await new Promise(setImmediate);
  assert.equal(checks, 1);

  finishCancel();
  await canceling;
  assert.equal(login().status.state, "none");
});

test("no pass-cli command starts while a browser login is saving its session", async () => {
  let adapters = 0;
  const api = loadView("pass-cli.ts", {
    "@raycast/api": { environment: { isDevelopment: false, supportPath: "/fixture" }, getPreferenceValues: () => ({}) },
    "node:os": { homedir: () => "/fixture" },
    "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
    "./cache": { clearCache: async () => undefined },
    "./cli": { ensureCli: async () => "/fixture-cli" },
    "./core/adapter": {
      createPassCliAdapter: () => {
        adapters++;
        return { listVaults: async () => [], checkAuth: async () => true };
      },
    },
    "./core/login": { isDetachedLoginRunning: async () => true },
    "./mock-data": {},
    "./types": { PassCliError },
  }) as unknown as { listVaults: () => Promise<unknown>; checkAuth: () => Promise<boolean> };

  // pass-cli could log out "for security" and delete the session being saved.
  await assert.rejects(api.listVaults(), (error: unknown) => {
    assert.equal((error as PassCliError).type, "not_authenticated");
    return true;
  });
  await assert.rejects(api.checkAuth());
  assert.equal(adapters, 0);
});

test("a browser login clears the previous account's cache, and is canceled when the browser can't open", async () => {
  const events: string[] = [];
  const api = loadView("pass-cli.ts", {
    "@raycast/api": {
      environment: { isDevelopment: false, supportPath: "/fixture" },
      getPreferenceValues: () => ({}),
      open: async () => {
        throw new Error("No browser");
      },
    },
    "node:os": { homedir: () => "/fixture" },
    "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
    "./cache": {
      clearCache: async () => {
        events.push("clear cache");
      },
    },
    "./cli": { ensureCli: async () => "/fixture-cli" },
    "./core/adapter": {},
    "./core/login": {
      startDetachedLogin: async () => {
        events.push("start login");
        return "https://account.proton.me/desktop/login?app=pass#payload=FAKE_PAYLOAD_TOKEN";
      },
      cancelDetachedLogin: async () => {
        events.push("cancel login");
      },
    },
    "./mock-data": {},
    "./types": { PassCliError },
  }) as unknown as { startBrowserLogin: () => Promise<string | undefined> };

  await assert.rejects(api.startBrowserLogin(), /No browser/);
  // Nobody could finish that login, and while it ran, no other pass-cli command would.
  assert.deepEqual(events, ["clear cache", "start login", "cancel login"]);
});

test("Logout forgets the login that was over when it started, and only that one", async () => {
  const events: string[] = [];
  const api = loadView("pass-cli.ts", {
    "@raycast/api": {
      environment: { isDevelopment: false, supportPath: "/fixture" },
      getPreferenceValues: () => ({}),
    },
    "node:os": { homedir: () => "/fixture" },
    "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
    "./cache": {
      clearCache: async () => {
        events.push("clear cache");
      },
    },
    "./cli": {
      ensureCli: async () => "/fixture-cli",
      preferInstalledCli: async () => {
        events.push("prefer installed pass-cli");
      },
    },
    "./core/adapter": {
      createPassCliAdapter: () => ({
        logout: async () => {
          events.push("log out");
        },
      }),
    },
    "./core/login": {
      isDetachedLoginRunning: async () => false,
      savedDetachedLogin: async () => ({ pid: 1, attempt: "ended", startedAt: 0 }),
      forgetDetachedLogin: async (_dir: string, login: { attempt: string }) => {
        events.push(`forget ${login.attempt}`);
      },
    },
    "./mock-data": {},
    "./types": { PassCliError },
  }) as unknown as { logout: () => Promise<void> };

  await api.logout();
  assert.deepEqual(events, ["log out", "clear cache", "forget ended", "prefer installed pass-cli"]);
});

const BANKING = { id: "banking", name: "Banking" };
const CARDS = { id: "cards", name: "Cards" };
const TRAVEL = { id: "travel", name: "Travel" };
const PERSONAL_FOLDERS = [
  { shareId: "vault", path: [BANKING] },
  { shareId: "vault", path: [BANKING, CARDS] },
  // Empty.
  { shareId: "vault", path: [TRAVEL] },
];
const unfiled = { ...item, itemId: "unfiled" };
const inBanking = { ...item, itemId: "bank", folderId: "banking", folderPath: [BANKING] };
const inCards = { ...item, itemId: "visa", folderId: "cards", folderPath: [BANKING, CARDS] };
const inWork = { ...item, shareId: "work", vaultName: "Work", itemId: "vpn" };
const ids = (items: unknown) => (items as Item[]).map((entry) => entry.itemId).join();
const paths = (entries: unknown) =>
  (entries as folders.FolderEntry[]).map((entry) => `${folders.folderPathLabel(entry.path)}:${entry.itemCount}`).join();

test("an opened vault shows its folders, empty ones included, then only the items in none of them", async () => {
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listItems: async () => [],
      listVaultsAndItems: () => new Promise(() => undefined),
    },
    "./cache": {
      getCachedItems: async () => ({ data: [unfiled, inBanking, inCards, inWork], isStale: false }),
      getCachedFolders: async () => ({ data: PERSONAL_FOLDERS, isStale: false }),
      getCachedVaults: async () => ({
        data: [
          { shareId: "vault", name: "Personal" },
          { shareId: "work", name: "Work" },
        ],
        isStale: false,
      }),
    },
  });
  const folderSortChoice = choiceOf("name");
  const render = () =>
    harness.render(SearchItemsView, {
      initialVault: { shareId: "vault", name: "Personal" },
      sessionConfirmed: true,
      folderSortChoice,
    });
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  const list = render();
  assert.equal(ids(list.props.items), "unfiled");
  // Each counts its items and its subfolders'.
  assert.equal(paths(list.props.folders), "Banking:2,Travel:0");
  const opened = (list.props.openFolder as (folder: unknown) => Element)((list.props.folders as unknown[])[0]);
  assert.equal(opened.props.vaultName, "Personal");
  // The folders' order chosen in the window holds here and in the folders opened from here.
  assert.equal(list.props.folderSortChoice, folderSortChoice);
  assert.equal(opened.props.folderSortChoice, folderSortChoice);

  // No vault is opened in All Vaults: every item shows, and no folder.
  const menu = list.props.searchBarAccessory as Element;
  (menu.props.onVaultChange as (value: string) => void)(vaultDropdown.ALL_VAULTS_VALUE as unknown as string);
  const all = render();
  assert.equal(ids(all.props.items), "unfiled,bank,visa,vpn");
  assert.equal(paths(all.props.folders), "");
});

test("an opened folder shows its subfolders, then the items right inside it, and follows the list underneath", () => {
  const harness = hookHarness();
  const view = loadView("folder-view.tsx", {
    react: harness.react,
    "@raycast/api": { Icon: {} },
    "./item-list": {},
    "./login-view": {},
    "./error-views": { renderErrorView: () => null },
  }) as unknown as {
    createFolderSource: () => { set(contents: unknown): void };
    FolderView: Component;
  };
  const source = view.createFolderSource();
  const known = folders.folderEntries([unfiled, inBanking, inCards], PERSONAL_FOLDERS);
  source.set({ items: [unfiled, inBanking, inCards], folders: known, isLoading: false });
  const render = () =>
    harness.render(view.FolderView, { source, vaultName: "Personal", folder: known[0], onRefresh: () => undefined });
  let list = render();
  assert.equal(list.props.navigationTitle, "Personal › Banking");
  assert.equal(ids(list.props.items), "bank");
  assert.equal(paths(list.props.folders), "Banking › Cards:1");
  // No vault menu here: Sort by takes the search bar.
  assert.equal(list.props.sortInSearchBar, true);
  const sub = (list.props.openFolder as (folder: unknown) => Element)((list.props.folders as unknown[])[0]);
  assert.equal(folders.folderPathLabel((sub.props.folder as folders.FolderEntry).path), "Banking › Cards");

  // A refresh of the item list underneath reaches the folder on top of it.
  harness.effects.forEach((effect) => effect());
  const added = { ...inBanking, itemId: "loan" };
  source.set({ items: [unfiled, inBanking, inCards, added], folders: known, isLoading: false });
  list = render();
  assert.equal(ids(list.props.items), "bank,loan");
});

test("folders come before the items, open with Enter, and load no item's details while selected", () => {
  const { render, select, state } = loadItemList();
  const banking = { shareId: "vault", path: [BANKING], itemCount: 2 };
  const list = render([unfiled], [], { folders: [banking], openFolder: () => "the folder" });
  const rows = actions(list).filter((props) => typeof props.id === "string");
  assert.deepEqual(
    rows.map((row) => row.id),
    [folders.folderEntryValue(banking), format.itemKey(unfiled)],
  );
  assert.equal(actions(rows[0].actions).find((props) => props.title === "Open Folder")?.target, "the folder");
  // The folder is the first row, so no item's secrets load until an item is selected.
  assert.equal(state.requested, undefined);
  select(list, format.itemKey(unfiled));
  render([unfiled], [], { folders: [banking] });
  assert.equal(state.requested, unfiled);
  select(list, folders.folderEntryValue(banking));
  render([unfiled], [], { folders: [banking] });
  assert.equal(state.requested, undefined);
  // A vault with folders and no item of its own isn't empty.
  const onlyFolders = render([], [], { folders: [banking] });
  assert.equal(actions(onlyFolders).filter((props) => typeof props.id === "string").length, 1);
});

test("a selected folder shows its subfolders, then its items, next to the list", () => {
  const { render } = loadItemList();
  const banking = { shareId: "vault", path: [BANKING], itemCount: 3 };
  const cards = { shareId: "vault", path: [BANKING, CARDS], itemCount: 1 };
  const travel = { shareId: "vault", path: [TRAVEL], itemCount: 0 };
  const loan = { ...inBanking, itemId: "loan", title: "Alpha", email: undefined, username: "alice" };
  const card: Item = { ...inBanking, itemId: "card", title: "Visa", type: "credit_card", email: undefined };
  const note: Item = { ...inBanking, itemId: "note", title: "Zeta", type: "note", email: undefined };
  const insideFolders = new Map([
    [
      folders.folderEntryValue(banking),
      { folders: [cards], items: [inBanking, loan, { ...card, summary: "•••• 4242" }, note] },
    ],
    [folders.folderEntryValue(travel), { folders: [], items: [] }],
  ]);
  const list = render([unfiled], [], { folders: [banking, travel], insideFolders, sortChoice: choiceOf("name") });
  const [bankingRow, travelRow] = actions(list).filter((props) => typeof props.id === "string");
  assert.deepEqual(
    actions((bankingRow.detail as Element).props.metadata)
      .filter((props) => typeof props.title === "string")
      .map((props) => `${props.title}: ${props.text}`),
    // By name, as the folder lists them once open. A card shows its last digits; a note, its icon only.
    ["Cards: 1 item", "Alpha: alice", "Example: test@example.com", "Visa: •••• 4242", "Zeta: undefined"],
  );
  assert.equal((travelRow.detail as Element).props.markdown, "Empty folder");
});

test("folders follow Sort folders by, in the list and next to a selected folder, and ⌘⇧S on a folder changes it", () => {
  const ARCHIVE = { id: "archive", name: "Archive" };
  const LOANS = { id: "loans", name: "Loans" };
  const archive = { shareId: "vault", path: [ARCHIVE], itemCount: 3 };
  const banking = { shareId: "vault", path: [BANKING], itemCount: 1 };
  const travel = { shareId: "vault", path: [TRAVEL], itemCount: 5 };
  const loans = { shareId: "vault", path: [BANKING, LOANS], itemCount: 1 };
  const cards = { shareId: "vault", path: [BANKING, CARDS], itemCount: 0 };
  const insideFolders = new Map([[folders.folderEntryValue(banking), { folders: [loans, cards], items: [] }]]);
  const folderSortChoice = choiceOf("name");
  // In neither order, as Raycast's ranking gives them here.
  const props = {
    folders: [banking, travel, archive],
    insideFolders,
    folderSortChoice,
    openFolder: () => "the folder",
  };
  const { render, state } = loadItemList();
  const rows = () => actions(render([unfiled], [], props)).filter((row) => String(row.id).startsWith("folder:"));
  const shown = () => {
    const bankingRow = rows().find((row) => row.id === folders.folderEntryValue(banking))!;
    const panel = actions((bankingRow.detail as Element).props.metadata).filter((row) => typeof row.title === "string");
    return `${rows()
      .map((row) => row.title)
      .join()} | ${panel.map((row) => row.title).join()}`;
  };
  const choose = (order: string) => {
    const menu = actions(rows()[0].actions).find((entry) => typeof entry.onChange === "function")!;
    assert.equal(menu.value, folderSortChoice.get());
    (menu.onChange as (order: string) => void)(order);
  };
  // By name, as folders always were, until the setting is changed.
  assert.equal(shown(), "Archive,Banking,Travel | Cards,Loans");
  choose("itemCount");
  assert.equal(shown(), "Travel,Archive,Banking | Loans,Cards");
  choose("mostUsed");
  assert.equal(shown(), "Banking,Travel,Archive | Loans,Cards");
  // The choice holds for the folders opened from the same window.
  assert.equal(folderSortChoice.get(), "mostUsed");
  const reopened = loadItemList();
  const opened = actions(reopened.render([], [], { ...props, folderSortChoice: choiceOf("itemCount") })).filter((row) =>
    String(row.id).startsWith("folder:"),
  );
  assert.equal(opened.map((row) => row.title).join(), "Travel,Archive,Banking");

  // Opening a folder counts as a use, for Most Used; selecting one doesn't.
  const open = actions(rows()[1].actions).find((entry) => entry.title === "Open Folder")!;
  assert.deepEqual(state.visits, []);
  (open.onPush as () => void)();
  assert.deepEqual(state.visits, [`folders:${folders.folderEntryValue(travel)}`]);
});

test("the folders' order chosen with ⌘⇧S reaches every vault and folder opened from the window", () => {
  const harness = hookHarness();
  const view = loadView("folder-view.tsx", {
    react: harness.react,
    "@raycast/api": { Icon: {} },
    "./item-list": {},
    "./login-view": {},
    "./error-views": { renderErrorView: () => null },
  }) as unknown as {
    createFolderSource: () => { set(contents: unknown): void };
    FolderView: Component;
  };
  const source = view.createFolderSource();
  const known = folders.folderEntries([inBanking, inCards], PERSONAL_FOLDERS);
  source.set({ items: [inBanking, inCards], folders: known, isLoading: false });
  const folderSortChoice = choiceOf("itemCount");
  const list = harness.render(view.FolderView, {
    source,
    vaultName: "Personal",
    folder: known[0],
    folderSortChoice,
    onRefresh: () => undefined,
  });
  assert.equal(list.props.folderSortChoice, folderSortChoice);
  const sub = (list.props.openFolder as (folder: unknown) => Element)((list.props.folders as unknown[])[0]);
  assert.equal(sub.props.folderSortChoice, folderSortChoice);
});

test("going back, the list underneath shows the orders chosen with ⌘⇧S in a folder opened on top of it", () => {
  const archive = { shareId: "vault", path: [{ id: "archive", name: "Archive" }], itemCount: 3 };
  const travel = { shareId: "vault", path: [TRAVEL], itemCount: 5 };
  const items = [
    { ...item, itemId: "a", title: "Alpha", modifiedAt: "2025-01-01T00:00:00.000Z" },
    { ...item, itemId: "b", title: "Beta", modifiedAt: "2026-01-01T00:00:00.000Z" },
  ];
  const props = {
    folders: [travel, archive],
    sortChoice: choiceOf("name"),
    folderSortChoice: choiceOf("name"),
    openFolder: () => "the folder",
  };
  const rows = (list: Element) => actions(list).filter((row) => typeof row.id === "string");
  const shown = (list: Element) => {
    const titles = (folder: boolean) =>
      rows(list)
        .filter((row) => String(row.id).startsWith("folder:") === folder)
        .map((row) => row.title)
        .join();
    return `${titles(true)} | ${titles(false)}`;
  };
  const underneath = loadItemList();
  assert.equal(shown(underneath.render(items, [], props)), "Archive,Travel | Alpha,Beta");
  underneath.effects.forEach((effect) => effect());

  // In the folder opened on top: Sort Folders by on a folder, Sort by on an item.
  const onTop = loadItemList().render(items, [], props);
  const [folderRow] = rows(onTop);
  const folderMenu = actions(folderRow.actions).find((entry) => typeof entry.onChange === "function")!;
  (folderMenu.onChange as (order: string) => void)("itemCount");
  const itemRow = rows(onTop).find((row) => !String(row.id).startsWith("folder:"))!;
  ((itemRow.actions as Element).props.onSortOrderChange as (order: string) => void)("modified");

  // Esc: the list underneath, still open, shows them in the new orders.
  assert.equal(shown(underneath.render(items, [], props)), "Travel,Archive | Beta,Alpha");
});

// As pass-cli lists them when their vault's folders couldn't be listed: in a folder, without its path.
const pathless = (entry: Item) => ({ ...entry, folderPath: undefined });

test("a vault whose folders couldn't be listed keeps its items in the folders known before", async () => {
  const personal = { shareId: "vault", name: "Personal" };
  let savedItems: Item[] = [];
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listItems: async () => [],
      listVaultsAndItems: async () => ({
        vaults: [personal],
        items: [unfiled, inBanking, inCards].map(pathless),
        failedVaults: [],
        folders: { shareIds: [], folders: [] },
      }),
    },
    "./cache": {
      getCachedItems: async () => ({ data: [unfiled, inBanking, inCards], isStale: false }),
      getCachedFolders: async () => ({ data: PERSONAL_FOLDERS, isStale: false }),
      getCachedVaults: async () => ({ data: [personal], isStale: false }),
      setCachedItems: async (items: Item[]) => {
        savedItems = items;
      },
      setCachedVaults: async () => undefined,
      setCachedFolders: async () => undefined,
    },
  });
  const render = () => harness.render(SearchItemsView, { initialVault: personal, sessionConfirmed: true });
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  const list = render();
  assert.equal(list.props.isLoading, false);
  assert.equal(ids(list.props.items), "unfiled");
  assert.equal(paths(list.props.folders), "Banking:2,Travel:0");
  assert.equal(ids(savedItems.filter((entry) => entry.folderPath)), "bank,visa");

  // The vault list saves them in their folders too, for the item list opened next.
  let savedByVaultList: Item[] = [];
  const vaultsHarness = hookHarness();
  const { VaultsView } = loadView("vaults-view.tsx", {
    react: vaultsHarness.react,
    "@raycast/api": {
      List: { Item: {}, EmptyView: {} },
      ActionPanel: {},
      Action: { Push: {}, CopyToClipboard: {}, OpenInBrowser: {} },
      Icon: {},
      Keyboard: { Shortcut: { Common: { Copy: {} } } },
      getPreferenceValues: () => ({}),
      useNavigation: () => ({ push: () => undefined }),
    },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listVaultSharing: async () => new Map(),
      listVaultsAndItems: async () => ({
        vaults: [personal],
        items: [unfiled, inBanking, inCards].map(pathless),
        failedVaults: [],
        folders: { shareIds: [], folders: [] },
      }),
    },
    "./types": { PassCliError },
    "./search-items-view": {},
    "./error-views": {},
    "./login-view": {},
    "./cache": {
      getCachedItems: async () => ({ data: [unfiled, inBanking, inCards], isStale: false }),
      getCachedFolders: async () => ({ data: PERSONAL_FOLDERS, isStale: false }),
      getCachedVaults: async () => ({ data: [personal], isStale: false }),
      getCachedSharing: async () => null,
      setCachedSharing: async () => undefined,
      setCachedItems: async (items: Item[]) => {
        savedByVaultList = items;
      },
      setCachedFolders: async () => undefined,
      setCachedVaults: async () => undefined,
    },
    "./item-counts": itemCounts,
    "./refresh": refresh,
    "./shortcuts": shortcuts,
    "./vault-sharing": vaultSharing,
  });
  vaultsHarness.render(VaultsView, { startOnItems: false });
  vaultsHarness.effects[0]();
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.equal(ids(savedByVaultList.filter((entry) => entry.folderPath)), "bank,visa");
});

test("an opened folder moved in Proton Pass meanwhile follows its new place", () => {
  const harness = hookHarness();
  const view = loadView("folder-view.tsx", {
    react: harness.react,
    "@raycast/api": { Icon: {} },
    "./item-list": {},
    "./login-view": {},
    "./error-views": { renderErrorView: () => null },
  }) as unknown as {
    createFolderSource: () => { set(contents: unknown): void };
    FolderView: Component;
  };
  const source = view.createFolderSource();
  const known = folders.folderEntries([inBanking, inCards], PERSONAL_FOLDERS);
  source.set({ items: [inBanking, inCards], folders: known, isLoading: false });
  const cards = known.find((entry) => entry.path.length === 2)!;
  const render = () =>
    harness.render(view.FolderView, { source, vaultName: "Personal", folder: cards, onRefresh: () => undefined });
  render();
  harness.effects.forEach((effect) => effect());

  // Cards moved to the vault's root, with a new subfolder, and the list underneath refreshed.
  const GOLD = { id: "gold", name: "Gold" };
  const moved = [
    { shareId: "vault", path: [BANKING] },
    { shareId: "vault", path: [CARDS] },
    { shareId: "vault", path: [CARDS, GOLD] },
  ];
  const visa = { ...inCards, folderPath: [CARDS] };
  source.set({ items: [inBanking, visa], folders: folders.folderEntries([inBanking, visa], moved), isLoading: false });
  const list = render();
  assert.equal(list.props.navigationTitle, "Personal › Cards");
  assert.equal(ids(list.props.items), "visa");
  assert.equal(paths(list.props.folders), "Cards › Gold:0");
});

test("an empty vault or folder can still be refreshed", () => {
  const { render } = loadItemList();
  let refreshes = 0;
  const empty = render([], [], { onRefresh: () => refreshes++ });
  const refreshAction = actions((empty.props.children as Element).props.actions).find(
    (props) => props.title === "Refresh Items",
  );
  (refreshAction?.onAction as () => void)();
  assert.equal(refreshes, 1);
  // A failed listing offers Retry instead.
  const failed = render([], [], { onRefresh: () => refreshes++, emptyView: { onRetry: () => undefined } });
  const titles = actions((failed.props.children as Element).props.actions).map((props) => props.title);
  assert.deepEqual(titles.filter(Boolean), ["Retry"]);
});

test("an opened folder shows the login screen once the session has ended, and its contents again after logging in", () => {
  const harness = hookHarness();
  const view = loadView("folder-view.tsx", {
    react: harness.react,
    "@raycast/api": { Icon: {} },
    "./item-list": {},
    "./login-view": {},
    "./error-views": {
      renderErrorView: (type: unknown, onRetry: unknown) => (type ? { props: { error: type, onRetry } } : null),
    },
  }) as unknown as {
    createFolderSource: () => { set(contents: unknown): void };
    FolderView: Component;
  };
  const source = view.createFolderSource();
  const known = folders.folderEntries([inBanking], PERSONAL_FOLDERS);
  source.set({ items: [inBanking], folders: known, isLoading: false });
  const onRefresh = () => undefined;
  const render = () => harness.render(view.FolderView, { source, vaultName: "Personal", folder: known[0], onRefresh });
  render();
  harness.effects.forEach((effect) => effect());

  // The list underneath lost its items with the session: the folder doesn't say it's empty.
  source.set({ items: [], folders: [], isLoading: false, error: { type: "not_authenticated" } });
  const login = render();
  assert.equal(login.props.reload, onRefresh);
  assert.equal(login.props.navigationTitle, undefined);
  source.set({ items: [], folders: [], isLoading: false, error: { type: "not_installed", message: "Not found" } });
  assert.equal(render().props.error, "not_installed");

  source.set({ items: [inBanking], folders: known, isLoading: false, error: null });
  const list = render();
  assert.equal(list.props.navigationTitle, "Personal › Banking");
  assert.equal(ids(list.props.items), "bank");
});

test("the folders opened from Browse Items learn that the session has ended", async () => {
  const personal = { shareId: "vault", name: "Personal" };
  const harness = hookHarness();
  // The effects of the latest render, which the harness otherwise runs once.
  let rendered: (() => void)[] = [];
  const react = {
    ...harness.react,
    useEffect: (effect: () => void) => {
      harness.react.useEffect(effect);
      rendered.push(effect);
    },
  };
  const sent: { items: Item[]; error?: { type: string } | null }[] = [];
  const { SearchItemsView } = loadView("search-items-view.tsx", {
    react,
    "@raycast/api": {
      List: { Dropdown: { Section: {}, Item: {} } },
      Icon: {},
      getPreferenceValues: () => ({}),
      Toast: { Style: {} },
      showToast: async () => undefined,
    },
    "@raycast/utils": { usePromise: () => ({ isLoading: false }) },
    "./types": { PassCliError },
    "./error-views": { renderErrorView: () => null },
    "./login-view": {},
    "./format": {},
    "./item-list": {},
    "./refresh": refresh,
    "./item-counts": itemCounts,
    "./folder-view": {
      createFolderSource: () => ({ set: (contents: (typeof sent)[number]) => sent.push(contents) }),
      FolderView: () => null,
    },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listItems: async () => [],
      listVaultsAndItems: async () => {
        throw new PassCliError("Not authenticated.", "not_authenticated");
      },
    },
    "./cache": {
      getCachedItems: async () => ({ data: [unfiled, inBanking], isStale: false }),
      getCachedFolders: async () => ({ data: PERSONAL_FOLDERS, isStale: false }),
      getCachedVaults: async () => ({ data: [personal], isStale: false }),
    },
  });
  const render = () => {
    rendered = [];
    return harness.render(SearchItemsView, { initialVault: personal, sessionConfirmed: true });
  };
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  // The list underneath shows the login screen, and hands its state to the folders open on top of it.
  assert.equal(typeof render().props.reload, "function");
  rendered[rendered.length - 1]();
  const last = sent[sent.length - 1];
  assert.equal(last.items.length, 0);
  assert.equal(last.error?.type, "not_authenticated");
});

test("an item list with no other search bar menu shows Sort by there, which ⌘⇧S follows", () => {
  const { render } = loadItemList();
  const sortChoice = choiceOf("mostUsed");
  let list = render([item], [], { sortInSearchBar: true, sortChoice });
  const menu = () => list.props.searchBarAccessory as Element;
  assert.equal(menu().props.value, "mostUsed");
  (menu().props.onChange as (order: string) => void)("name");
  assert.equal(sortChoice.get(), "name");
  list = render([item], [], { sortInSearchBar: true, sortChoice });
  assert.equal(menu().props.value, "name");
  // Sort by in the item's actions (⌘⇧S) shows the same order.
  const row = actions(list).find((props) => props.id === format.itemKey(item));
  assert.equal((row?.actions as Element).props.sortOrder, "name");
  // A list with its own menu, such as the vault menu, keeps it; others get none.
  assert.equal(
    render([item], [], { sortInSearchBar: true, searchBarAccessory: "vault menu" }).props.searchBarAccessory,
    "vault menu",
  );
  assert.equal(render([item]).props.searchBarAccessory, undefined);

  // The menu offers the orders of the Sort items by preference.
  let chosen = "";
  const sortModule = loadView("sort.tsx", {
    "@raycast/api": { Icon: {}, List: { Dropdown: { Item: {} } }, getPreferenceValues: () => ({}) },
    "@raycast/utils": { useFrecencySorting: (data: unknown[]) => ({ data, visitItem: () => undefined }) },
    "./shortcuts": shortcuts,
  });
  const dropdown = sortModule.SortItemsByDropdown({ value: "name", onChange: (order: string) => (chosen = order) });
  assert.deepEqual(
    actions(dropdown)
      .slice(1)
      .map((props) => props.value),
    ["mostUsed", "recentlyUsed", "name", "modified", "created"],
  );
  (dropdown.props.onChange as (order: string) => void)("created");
  assert.equal(chosen, "created");
});

/** Fake pass-cli files saying `version`, or nothing, in folders of their own, and where the extension keeps its files. */
async function cliFixtures() {
  const root = await afs.mkdtemp(join(tmpdir(), "proton-pass-cli-path-"));
  const cliIn = async (folder: string, output: string) => {
    await afs.mkdir(join(root, folder));
    const file = join(root, folder, "pass-cli");
    await afs.writeFile(file, `#!/bin/sh\necho '${output}'\n`);
    await afs.chmod(file, 0o755);
    return file;
  };
  return {
    root,
    supportPath: join(root, "support"),
    tooOld: await cliIn("too-old", "pass-cli 2.4.2 (0123abc)"),
    silent: await cliIn("silent", "a script"),
    recent: await cliIn("recent", "pass-cli 2.7.1 (4567def)"),
  };
}

/** cli.ts with the real files, and a download that writes a fake pass-cli where the real one would go. */
function loadCli(supportPath: string, platform = "darwin") {
  const downloads: string[] = [];
  const cli = loadView(
    "cli.ts",
    {
      "@raycast/api": { environment: { supportPath }, showToast: async () => ({}), Toast: { Style: {} } },
      "node:fs": fs,
      "node:fs/promises": afs,
      "node:path": path,
      "./core/artifact": artifact,
      "./core/cli-version": cliVersion,
      "./core/installer": {
        installArtifact: async (options: { artifact: artifact.Artifact; destDir: string }) => {
          downloads.push(options.destDir);
          await afs.mkdir(options.destDir, { recursive: true });
          for (const file of options.artifact.requiredFiles) await afs.writeFile(join(options.destDir, file), "");
          return join(options.destDir, options.artifact.binaryName);
        },
        removeOtherVersions: installer.removeOtherVersions,
      },
      "./core/which": which,
      "./types": { PassCliError },
    },
    { process: { platform, arch: platform === "win32" ? "x64" : "arm64", env: {} }, console: { log: () => undefined } },
  ) as unknown as {
    ensureCli: (searchPath: string) => Promise<string>;
    preferInstalledCli: (searchPath: string) => Promise<void>;
    clearCliCache: () => Promise<void>;
    checkCliVersion: (cliPath: string, env: NodeJS.ProcessEnv) => Promise<string>;
    outdatedCliVersion: () => string | undefined;
  };
  return { cli, downloads };
}

test(
  "CLI Path left as pass-cli runs the Mac's pass-cli when it's recent enough, unless the downloaded one already runs",
  { skip: process.platform === "win32" },
  async () => {
    const { root, supportPath, tooOld, silent, recent } = await cliFixtures();
    try {
      const { cli, downloads } = loadCli(supportPath);
      const searchPath = [tooOld, silent, recent].map(path.dirname).join(path.delimiter);
      const downloaded = join(supportPath, "cli", artifact.PASS_CLI_VERSION, "pass-cli");
      // The one an earlier version of the extension downloaded doesn't count: the extension changed its pass-cli.
      await afs.mkdir(join(supportPath, "cli", "2.4.0"), { recursive: true });

      // Too old, or not saying its version: passed over.
      assert.equal(await cli.ensureCli(searchPath), recent);
      assert.equal(downloads.length, 0);
      assert.equal(await cli.ensureCli([tooOld, silent].map(path.dirname).join(path.delimiter)), downloaded);
      assert.equal(downloads.length, 1);

      // Once downloaded, it keeps the session's keychain access: the Mac's pass-cli would make macOS ask again.
      assert.equal(await cli.ensureCli(searchPath), downloaded);
      await cli.clearCliCache();
      assert.equal(await cli.ensureCli(searchPath), downloaded);
      assert.equal(downloads.length, 2);

      // After a logout, the Mac's pass-cli takes over, when there's one recent enough.
      await cli.preferInstalledCli(path.dirname(tooOld));
      assert.equal(await cli.ensureCli(searchPath), downloaded);
      await cli.preferInstalledCli(searchPath);
      assert.equal(await cli.ensureCli(searchPath), recent);
      assert.equal(downloads.length, 2);
    } finally {
      await afs.rm(root, { recursive: true, force: true });
    }
  },
);

test(
  "when the extension moves to a new pass-cli version and runs the Mac's pass-cli, the previous version's copy is deleted",
  { skip: process.platform === "win32" },
  async () => {
    const { root, supportPath, recent } = await cliFixtures();
    try {
      const { cli, downloads } = loadCli(supportPath);
      const previous = join(supportPath, "cli", "2.5.1");
      await afs.mkdir(previous, { recursive: true });
      await afs.writeFile(join(previous, "pass-cli"), "");

      assert.equal(await cli.ensureCli(path.dirname(recent)), recent);
      assert.equal(downloads.length, 0);
      assert.equal(fs.existsSync(previous), false);
    } finally {
      await afs.rm(root, { recursive: true, force: true });
    }
  },
);

test(
  "only on a Mac does CLI Path left as pass-cli look for an installed pass-cli",
  { skip: process.platform === "win32" },
  async () => {
    const { root, supportPath, recent } = await cliFixtures();
    try {
      const { cli, downloads } = loadCli(supportPath, "win32");
      assert.equal(
        await cli.ensureCli(path.dirname(recent)),
        join(supportPath, "cli", artifact.PASS_CLI_VERSION, "pass-cli.exe"),
      );
      assert.equal(downloads.length, 1);
    } finally {
      await afs.rm(root, { recursive: true, force: true });
    }
  },
);

test(
  "a pass-cli at CLI Path older than 2.5.1, or that can't run, is refused; one that doesn't say its version runs",
  { skip: process.platform === "win32" },
  async () => {
    const { root, supportPath, tooOld, silent, recent } = await cliFixtures();
    try {
      const { cli } = loadCli(supportPath);
      await assert.rejects(cli.checkCliVersion(tooOld, {}), (error: unknown) => {
        assert.ok(error instanceof PassCliError);
        assert.equal(error.type, "outdated_cli");
        assert.equal(error.message, "CLI Path has pass-cli 2.4.2; 2.5.1 or later needed");
        return true;
      });
      assert.equal(cli.outdatedCliVersion(), "2.4.2");
      assert.equal(await cli.checkCliVersion(recent, {}), recent);
      assert.equal(await cli.checkCliVersion(silent, {}), silent);
      // A missing one is reported by the command itself, as before.
      assert.equal(await cli.checkCliVersion(join(root, "missing"), {}), join(root, "missing"));
      // A folder, or a file this user can't run, would fail with a system error.
      const notRunnable = join(root, "not-runnable");
      await afs.writeFile(notRunnable, "#!/bin/sh\n");
      await afs.chmod(notRunnable, 0o644);
      for (const cliPath of [root, notRunnable]) {
        await assert.rejects(cli.checkCliVersion(cliPath, {}), (error: unknown) => {
          assert.ok(error instanceof PassCliError);
          assert.equal(error.type, "unrunnable_cli");
          return true;
        });
      }
    } finally {
      await afs.rm(root, { recursive: true, force: true });
    }
  },
);

test("each CLI Path screen says what's wrong in two sentences and opens the extension preferences first", async () => {
  let opened = 0;
  const { CliPathErrorView, ErrorListView } = loadView("error-views.tsx", {
    react: {},
    "@raycast/api": {
      List: { EmptyView: {} },
      ActionPanel: {},
      Action: { OpenInBrowser: {} },
      Icon: {},
      Toast: { Style: {} },
      showToast: async () => undefined,
      openExtensionPreferences: async () => {
        opened++;
      },
    },
    "./types": { PassCliError, PROTON_PASS_CLI_DOCS: "https://example.com/docs" },
    "./cli": { clearCliCache: async () => undefined, outdatedCliVersion: () => "2.4.2" },
    "./core/cli-version": { MIN_PASS_CLI_VERSION: "2.5.1" },
    "./login-view": {},
  });

  for (const [errorType, title, description] of [
    ["not_installed", "Proton Pass CLI Not Found", "Nothing at CLI Path. Fix the path, or set it back to pass-cli."],
    [
      "outdated_cli",
      "Proton Pass CLI Out of Date",
      "pass-cli 2.4.2 is too old: Proton Pass needs 2.5.1 or later. Update it, or set CLI Path back to pass-cli.",
    ],
    [
      "unrunnable_cli",
      "Proton Pass CLI Can't Run",
      "The file at CLI Path can't run. Fix the path, or set it back to pass-cli.",
    ],
  ]) {
    // Every screen showing pass-cli errors has it.
    assert.equal(ErrorListView({ errorType }).props.errorType, errorType);
    const emptyView = actions(CliPathErrorView({ errorType })).find((props) => "description" in props);
    assert.equal(emptyView?.title, title);
    assert.equal(emptyView?.description, description);
    const [fix, guide] = actions(emptyView?.actions).filter((props) => "title" in props);
    assert.equal(fix.title, "Open Extension Preferences");
    await (fix.onAction as () => Promise<void>)();
    assert.equal(guide.title, "Open Installation Guide");
    assert.equal(guide.url, "https://example.com/docs");
  }
  assert.equal(opened, 3);
});

test("pass-cli is looked for in Raycast's PATH first, and a CLI Path set by hand stays after a logout", async () => {
  const calls: string[] = [];
  const load = (cliPath?: string) =>
    loadView(
      "pass-cli.ts",
      {
        "@raycast/api": {
          environment: { isDevelopment: false, supportPath: "/fixture" },
          getPreferenceValues: () => ({ cliPath }),
        },
        "node:os": { homedir: () => "/fixture" },
        "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
        "./cache": { clearCache: async () => undefined },
        "./cli": {
          ensureCli: async (searchPath: string) => {
            calls.push(`ensure ${searchPath}`);
            return "/fixture-cli";
          },
          checkCliVersion: async (file: string, env: NodeJS.ProcessEnv) => {
            calls.push(`check ${file} ${env.PATH}`);
            return file;
          },
          preferInstalledCli: async () => {
            calls.push("prefer installed");
          },
        },
        "./core/adapter": { createPassCliAdapter: () => ({ logout: async () => undefined }) },
        "./core/login": {
          isDetachedLoginRunning: async () => false,
          savedDetachedLogin: async () => undefined,
        },
        "./mock-data": {},
        "./types": { PassCliError },
      },
      { process: { platform: "darwin", env: { PATH: "/raycast/bin" } } },
    ) as unknown as { getCliPath: () => Promise<string>; logout: () => Promise<void> };

  const searchPath = "/raycast/bin:/opt/homebrew/bin:/usr/local/bin:/fixture/.local/bin:/fixture/bin:/usr/bin:/bin";
  await load().getCliPath();
  await load(' "/opt/example/pass-cli" ').getCliPath();
  assert.deepEqual(calls, [`ensure ${searchPath}`, `check /opt/example/pass-cli ${searchPath}`]);

  calls.length = 0;
  await load("/opt/example/pass-cli").logout();
  assert.deepEqual(calls, [`check /opt/example/pass-cli ${searchPath}`]);
});

// A locked session: `pass-cli session create-lock` makes the session lock itself after a while unused, and Proton
// then refuses every command until `pass-cli session unlock`.
const sessionLocked = () => new PassCliError("Your pass-cli session is locked.", "session_locked");
const typedJsx = {
  jsx: (type: unknown, props: Element["props"]) => ({ type, props }),
  jsxs: (type: unknown, props: Element["props"]) => ({ type, props }),
};

function passCliCountingClears(adapter: Record<string, unknown>) {
  const counts = { clears: 0 };
  const api = loadView("pass-cli.ts", {
    "@raycast/api": { environment: { isDevelopment: false, supportPath: "/fixture" }, getPreferenceValues: () => ({}) },
    "node:os": { homedir: () => "/fixture" },
    "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
    "./cache": {
      clearCache: async () => {
        counts.clears++;
      },
      setSessionHasLock: async () => undefined,
    },
    "./cli": { ensureCli: async () => "/fixture-cli" },
    "./core/adapter": { createPassCliAdapter: () => adapter },
    "./core/login": { isDetachedLoginRunning: async () => false },
    "./mock-data": {},
  }) as unknown as {
    endedSessionError: () => Promise<PassCliError | undefined>;
    listVaultsAndItems: () => Promise<unknown>;
    localTotpCode: (shareId: string, itemId: string) => string | undefined;
  };
  return { api, counts };
}

test("the session check reports a locked session, whose saved items stay for once it's unlocked", async () => {
  for (const checkSession of [
    // Found by asking whether the session with a lock code is locked.
    async () => ({ state: "locked", hasLock: true }),
    // Refused by pass-cli's info.
    async () => {
      throw sessionLocked();
    },
  ]) {
    const { api, counts } = passCliCountingClears({ checkSession });
    assert.equal((await api.endedSessionError())?.type, "session_locked");
    assert.equal(counts.clears, 0);
  }
});

test("a locked session fails the whole listing rather than each vault, and keeps the saved items", async () => {
  const vault = { shareId: "vault", name: "Personal" };
  const listing = (failing: "items" | "folders" | "shares") =>
    passCliCountingClears({
      listVaults: async () => [vault],
      listItemShares: async () => {
        if (failing === "shares") throw sessionLocked();
        return [];
      },
      listFolders: async () => {
        if (failing === "folders") throw sessionLocked();
        return [];
      },
      listItems: async (
        shareId: string,
        vaultName: string,
        { onTotpUri }: { onTotpUri: (itemId: string, uri: string) => void },
      ) => {
        if (failing === "items") throw sessionLocked();
        onTotpUri("login", "otpauth://totp/Example?secret=JBSWY3DPEHPK3PXP");
        return [{ ...item, shareId, vaultName }];
      },
    });
  for (const failing of ["items", "folders", "shares"] as const) {
    const { api, counts } = listing(failing);
    await assert.rejects(api.listVaultsAndItems(), (error: unknown) => {
      assert.equal((error as PassCliError).type, "session_locked", failing);
      return true;
    });
    assert.equal(counts.clears, 0, failing);
  }
});

test("a locked session shows its screen instead of the saved items, in Browse Items and Get TOTP Code", async () => {
  // Saved items show while pass-cli answers; the listing then finds the session locked.
  await assertCliPathScreen(sessionLocked());
});

function lockedSearchFixture(listVaultsAndItems: () => Promise<unknown>, sessionCheck: () => Promise<unknown>) {
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      SESSION_CHECK_WAIT_MS: 5,
      endedSessionError: sessionCheck,
      listItems: async () => [],
      listVaultsAndItems,
    },
    "./cache": {
      getCachedItems: async () => ({ data: [item], isStale: true }),
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: true }),
      setCachedItems: async () => undefined,
      setCachedVaults: async () => undefined,
      setCachedFolders: async () => undefined,
    },
  });
  return { harness, SearchItemsView };
}

test("once unlocked, the saved items show while the listing runs, and the screen stays until then", async () => {
  let isLocked = true;
  let finishListing: () => void = () => undefined;
  const reloads: (() => Promise<void>)[] = [];
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      endedSessionError: async () => (isLocked ? sessionLocked() : undefined),
      listItems: async () => [],
      listVaultsAndItems: () =>
        new Promise((resolve) => {
          finishListing = () =>
            resolve({ vaults: [], items: [item], failedVaults: [], folders: { shareIds: [], folders: [] } });
        }),
    },
    "./cache": {
      getCachedItems: async () => ({ data: [item], isStale: true }),
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: true }),
      setCachedItems: async () => undefined,
      setCachedVaults: async () => undefined,
      setCachedFolders: async () => undefined,
    },
    "./error-views": {
      renderErrorView: (type: unknown, onRetry: () => Promise<void>) => {
        if (!type) return null;
        reloads.push(onRetry);
        return { props: { error: type } };
      },
    },
  });
  const render = () => harness.render(SearchItemsView, {});
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  assert.equal(render().props.error, "session_locked");

  isLocked = false;
  const reload = reloads[reloads.length - 1]();
  // The screen stays until the session check answers, rather than an empty list.
  assert.equal(render().props.error, "session_locked");
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.deepEqual(render().props.items, [item]);
  finishListing();
  await reload;
  assert.deepEqual(render().props.items, [item]);
});

test("a session that locks while the items show replaces them with its screen, rather than a toast", async () => {
  const { harness, SearchItemsView } = lockedSearchFixture(
    async () => {
      throw sessionLocked();
    },
    async () => undefined,
  );
  const render = () => harness.render(SearchItemsView, {});
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.equal(render().props.error, "session_locked");
});

test("the vault list shows the Session Locked screen over saved vaults, which stay for once it's unlocked", async () => {
  const harness = hookHarness();
  const { VaultsView } = loadView("vaults-view.tsx", {
    react: harness.react,
    "react/jsx-runtime": typedJsx,
    "@raycast/api": {
      List: { Item: {}, EmptyView: {} },
      ActionPanel: {},
      Action: { Push: {}, CopyToClipboard: {}, OpenInBrowser: {} },
      Icon: {},
      Keyboard: { Shortcut: { Common: { Copy: {} } } },
      getPreferenceValues: () => ({}),
      useNavigation: () => ({ push: () => undefined }),
    },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listVaultSharing: async () => new Map(),
      listVaultsAndItems: async () => {
        throw sessionLocked();
      },
    },
    "./search-items-view": {},
    "./error-views": { CliPathErrorView: () => null },
    "./login-view": {},
    "./cache": {
      getCachedItems: async () => null,
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: true }),
      getCachedSharing: async () => null,
    },
    "./item-counts": itemCounts,
    "./refresh": refresh,
    "./shortcuts": shortcuts,
    "./vault-sharing": vaultSharing,
  });
  harness.render(VaultsView, { startOnItems: false });
  harness.effects[0]();
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  const screen = harness.render(VaultsView, { startOnItems: false }) as unknown as {
    type: unknown;
    props: Element["props"];
  };
  assert.equal(screen.type, sessionLockStub.SessionLockedView);
  assert.equal(typeof screen.props.reload, "function");
});

test("the item lists' error screens show Session Locked, which loads the list again once unlocked", () => {
  const { renderErrorView } = loadView("error-views.tsx", {
    react: {},
    "react/jsx-runtime": typedJsx,
    "@raycast/api": { Icon: {}, List: { EmptyView: {} }, Action: {}, ActionPanel: {} },
    "./cli": {},
    "./core/cli-version": {},
    "./login-view": { NotLoggedInView: function NotLoggedInView() {} },
  });
  const reload = () => undefined;
  const screen = (renderErrorView as unknown as (...args: unknown[]) => { type: unknown; props: Element["props"] })(
    "session_locked",
    reload,
  );
  assert.equal(screen.type, sessionLockStub.SessionLockedView);
  assert.equal(screen.props.reload, reload);
});

test("a copy refused by a locked session offers to unlock it, then comes back to the item", async () => {
  const locked = itemActions(undefined, item, undefined, {
    store: {
      peek: () => undefined,
      load: async () => {
        throw sessionLocked();
      },
    },
  });
  await (locked.entries.find((entry) => entry.title === "Copy Password")!.onAction as () => Promise<void>)();
  const failure = locked.toasts[locked.toasts.length - 1];
  assert.equal(failure.title, "Session Locked");
  assert.equal(failure.primaryAction?.title, "Unlock Session");
  failure.primaryAction!.onAction();
  const [screen] = locked.pushed as { type: unknown; props: Element["props"] }[];
  assert.equal(screen.type, sessionLockStub.SessionLockedView);
  (screen.props.reload as () => void)();
  // Back to the list, which loads again: the login screen shows there if Logout was chosen instead.
  assert.deepEqual(locked.events.slice(-2), ["pop", "refresh"]);
});

interface FakeFormProps {
  initialValues?: Record<string, unknown>;
  validation?: Record<string, (value: unknown) => string | undefined>;
  onSubmit: (values: Record<string, unknown>) => unknown;
}

/**
 * @raycast/utils' useForm on the harness's hooks: each field validated on submit, which stops there if one fails, and
 * a field's error cleared once its value passes.
 */
function fakeUseForm(react: ReturnType<typeof hookHarness>["react"], calls: FakeFormProps[]) {
  return (props: FakeFormProps) => {
    calls.push(props);
    const [values, setValues] = react.useState(props.initialValues ?? {}) as [
      Record<string, unknown>,
      (next: (current: Record<string, unknown>) => Record<string, unknown>) => void,
    ];
    const [errors, setErrors] = react.useState({}) as [
      Record<string, string | undefined>,
      (next: (current: Record<string, string | undefined>) => Record<string, string | undefined>) => void,
    ];
    const validate = (id: string, value: unknown) => props.validation?.[id]?.(value);
    const setValue = (id: string, value: unknown) => setValues((current) => ({ ...current, [id]: value }));
    return {
      values,
      setValue,
      handleSubmit: async (submitted: Record<string, unknown>) => {
        const failed = Object.keys(props.validation ?? {}).filter((id) => validate(id, submitted[id]));
        if (failed.length) {
          setErrors(() => Object.fromEntries(failed.map((id) => [id, validate(id, submitted[id])])));
          return false;
        }
        await props.onSubmit(submitted);
        return true;
      },
      itemProps: new Proxy(
        {},
        {
          get: (_target, id) =>
            typeof id !== "string" || id === "then"
              ? undefined
              : {
                  id,
                  value: values[id] ?? null,
                  error: errors[id],
                  onChange: (value: unknown) => {
                    if (errors[id] && !validate(id, value)) setErrors((current) => ({ ...current, [id]: undefined }));
                    setValue(id, value);
                  },
                  onBlur: () => undefined,
                },
        },
      ),
    };
  };
}

function sessionLockedScreen({
  platform = "darwin",
  unlock = async () => "unlocked",
  logout = async () => undefined,
  confirmed = true,
  navigationTitle,
}: {
  platform?: string;
  unlock?: (code: string) => Promise<string>;
  logout?: (force: boolean) => Promise<void>;
  confirmed?: boolean;
  navigationTitle?: string;
} = {}) {
  const harness = hookHarness();
  const toasts: { style: string; title: string; message?: string }[] = [];
  const events: string[] = [];
  const copied: string[] = [];
  const forms: FakeFormProps[] = [];
  const { SessionLockedView } = loadView(
    "session-lock-view.tsx",
    {
      react: harness.react,
      "@raycast/api": {
        Form: { Description: "Form.Description", PasswordField: "Form.PasswordField" },
        List: { EmptyView: "List.EmptyView" },
        Action: { SubmitForm: "Action.SubmitForm", Style: { Destructive: "destructive" } },
        ActionPanel: "ActionPanel",
        Alert: { ActionStyle: { Destructive: "destructive" } },
        Icon: {},
        Keyboard: { Shortcut: { Common: { Refresh: "refresh" } } },
        Toast: { Style: { Animated: "animated", Success: "success", Failure: "failure" } },
        showToast: async (toast: (typeof toasts)[number]) => {
          const shown = { ...toast };
          toasts.push(shown);
          return shown;
        },
        confirmAlert: async () => {
          events.push("confirm");
          return confirmed;
        },
        Clipboard: {
          copy: async (value: string) => {
            copied.push(value);
          },
        },
        showHUD: async (title: string) => {
          events.push(`hud: ${title}`);
        },
      },
      "./pass-cli": {
        unlockSession: async (code: string) => {
          events.push("unlock");
          return unlock(code);
        },
        logout: async (force: boolean) => {
          events.push(`logout${force ? " --force" : ""}`);
          return logout(force);
        },
        unlockCommand: async () => "& 'C:\\Users\\someone\\pass-cli.exe' session unlock",
      },
      "@raycast/utils": { useForm: fakeUseForm(harness.react, forms) },
    },
    { process: { platform, env: {} } },
  );
  const reload = async (options?: { isUnlocked?: boolean; isLoggedOut?: boolean }) => {
    events.push(options?.isUnlocked ? "reload (unlocked)" : options?.isLoggedOut ? "reload (logged out)" : "reload");
  };
  const render = () => harness.render(SessionLockedView, { reload, navigationTitle }) as unknown as Element;
  const menu = () => actions(render().props.actions);
  const action = (title: string) => menu().find((entry) => entry.title === title)!;
  const field = () => actions(render()).find((entry) => entry.id === "code")!;
  const type = (code: string) => (field().onChange as (value: string) => void)(code);
  // Raycast gives the form's values to its submit action.
  const submit = () =>
    (action("Unlock Session").onSubmit as (values: unknown) => Promise<void>)({ code: field().value });
  return { harness, render, menu, action, field, type, submit, toasts, events, copied, forms };
}

test("the lock code typed in the Session Locked screen unlocks the session, then the view loads again", async () => {
  const typed: string[] = [];
  const screen = sessionLockedScreen({
    unlock: async (code) => {
      typed.push(code);
      return "unlocked";
    },
  });
  // The field has the focus, and the code is hidden as it's typed.
  assert.equal(screen.field().autoFocus, true);
  assert.equal(screen.menu()[1].title, "Unlock Session");
  screen.type("example-123");
  await screen.submit();
  assert.deepEqual(typed, ["example-123"]);
  // The view knows the session is unlocked: what it already has shows at once.
  assert.deepEqual(screen.events, ["unlock", "reload (unlocked)"]);
  assert.deepEqual(
    screen.toasts.map(({ style, title }) => `${style}: ${title}`),
    ["success: Session Unlocked"],
  );
  // The code doesn't stay on screen.
  assert.equal(screen.field().value, "");
});

test("a wrong lock code says why and empties the field, and an empty one isn't sent", async () => {
  const screen = sessionLockedScreen({
    unlock: async () => {
      throw new PassCliError("Error unlocking session: Could not perform operation. Reason: InvalidValue", "unknown");
    },
  });
  await screen.submit();
  assert.deepEqual(screen.events, []);
  assert.equal(screen.field().error, "Enter your lock code");

  screen.type("example-999");
  assert.equal(screen.field().error, undefined);
  await screen.submit();
  assert.deepEqual(screen.events, ["unlock"]);
  const failure = screen.toasts[screen.toasts.length - 1];
  assert.equal(`${failure.style}: ${failure.title}`, "failure: Couldn't Unlock");
  assert.match(failure.message ?? "", /InvalidValue/);
  assert.equal(screen.field().value, "");
});

test("a session ended while unlocking, e.g. after too many wrong codes, goes to the login", async () => {
  const screen = sessionLockedScreen({
    unlock: async () => {
      throw new PassCliError("Your pass-cli session has ended.", "not_authenticated");
    },
  });
  screen.type("example-999");
  await screen.submit();
  // The view knows: one shown over another, such as an item's own view, closes too.
  assert.deepEqual(screen.events, ["unlock", "reload (logged out)"]);
  assert.equal(screen.toasts[screen.toasts.length - 1].title, "Logged Out");
});

test("a forgotten lock code can only be left by logging out on this computer, which asks first", async () => {
  const declined = sessionLockedScreen({ confirmed: false });
  await (declined.action("Logout").onAction as () => Promise<void>)();
  assert.deepEqual(declined.events, ["confirm"]);

  const screen = sessionLockedScreen();
  assert.equal(screen.action("Logout").style, "destructive");
  await (screen.action("Logout").onAction as () => Promise<void>)();
  // Proton refuses to end a locked session, which `logout --force` removes from this computer.
  assert.deepEqual(screen.events, ["confirm", "logout --force", "reload (logged out)"]);

  await (screen.action("Check Again").onAction as () => Promise<void>)();
  assert.equal(screen.events[screen.events.length - 1], "reload");
});

test("on Windows, where pass-cli can't get the code from Raycast, the screen gives the command for a terminal", async () => {
  const screen = sessionLockedScreen({ platform: "win32" });
  const view = screen.render();
  const emptyView = [view.props.children].flat()[0] as Element;
  assert.match(String(emptyView.props.description), /PowerShell/);
  const entries = actions(emptyView.props.actions);
  assert.deepEqual(
    entries.slice(1).map((entry) => entry.title),
    ["Copy Unlock Command", "Check Again", "Logout"],
  );
  await (entries[1].onAction as () => Promise<void>)();
  assert.deepEqual(screen.copied, ["& 'C:\\Users\\someone\\pass-cli.exe' session unlock"]);
  assert.deepEqual(screen.events, ["hud: Unlock Command Copied"]);
});

/** A copy refused by a locked session, then Unlock Session in its toast: the lock screen pushed over the actions' view. */
async function lockScreenFromCopy(options: Parameters<typeof itemActions>[3] = {}) {
  const locked = itemActions(undefined, item, undefined, {
    ...options,
    store: {
      peek: () => undefined,
      load: async () => {
        throw sessionLocked();
      },
    },
  });
  await (locked.entries.find((entry) => entry.title === "Copy Password")!.onAction as () => Promise<void>)();
  locked.toasts[locked.toasts.length - 1].primaryAction!.onAction();
  const screen = locked.pushed[locked.pushed.length - 1] as { type: unknown; props: Element["props"] };
  return { ...locked, screen };
}

test("logging out from an item's own view closes it too, and the list behind it shows the login", async () => {
  const fromItem = await lockScreenFromCopy({ isInList: false, onLoggedOut: () => undefined });
  await (fromItem.screen.props.reload as (options?: { isLoggedOut?: boolean }) => Promise<void>)({ isLoggedOut: true });
  assert.deepEqual(fromItem.events.slice(-3), ["pop", "close", "refresh"]);
  // Once unlocked, the item's view stays.
  const unlocked = await lockScreenFromCopy({ isInList: false, onLoggedOut: () => undefined });
  await (unlocked.screen.props.reload as (options?: { isUnlocked?: boolean }) => Promise<void>)({ isUnlocked: true });
  assert.deepEqual(unlocked.events.slice(-2), ["pop", "refresh"]);

  // View Details gives the item's view the list's reload, and the item's view closes itself.
  const viewDetails = itemActions().entries.find((entry) => entry.title === "View Details")!;
  const target = viewDetails.target as { props: { onRefresh?: () => void } };
  assert.equal(typeof target.props.onRefresh, "function");
  const popped: string[] = [];
  const { ItemView } = loadView("item-view.tsx", {
    "react/jsx-runtime": typedJsx,
    "@raycast/api": { Detail: { Metadata: {} }, useNavigation: () => ({ pop: () => popped.push("pop") }) },
    "./format": { escapeMarkdown: (text: string) => text, noteToMarkdown: (text: string) => text },
    "./item-actions": { ItemActions: function ItemActions() {} },
    "./item-detail-panel": { renderItemMetadata: () => null },
    "./item-detail-store": { useItemDetail: () => ({ detail: undefined, error: undefined, isLoading: false }) },
    "./item-panel": { getPanelRows: () => ({ main: [], details: [] }) },
    "./use-totp-code": { useTotpCode: () => ({ code: undefined, failed: false }) },
  });
  const refresh = () => undefined;
  const view = (ItemView as unknown as (props: unknown) => Element)({
    item,
    store: {},
    onUse: () => undefined,
    onRefresh: refresh,
  });
  const menu = view.props.actions as Element;
  assert.equal(menu.props.onRefresh, refresh);
  (menu.props.onLoggedOut as () => void)();
  assert.deepEqual(popped, ["pop"]);
});

test("the Session Locked screen keeps the command's title as its first screen, and has its own over a list", async () => {
  assert.equal(sessionLockedScreen().render().props.navigationTitle, undefined);
  assert.equal(
    sessionLockedScreen({ navigationTitle: "Session Locked" }).render().props.navigationTitle,
    "Session Locked",
  );
  const { screen } = await lockScreenFromCopy();
  assert.equal(screen.props.navigationTitle, "Session Locked");
});

test("the lock code field says what to type while empty", () => {
  assert.equal(sessionLockedScreen().field().placeholder, "Enter your lock code");
});

test("the Session Locked form checks the lock code with Raycast's useForm", () => {
  const screen = sessionLockedScreen();
  screen.render();
  const form = screen.forms[screen.forms.length - 1];
  assert.ok(form, "the form uses useForm");
  assert.equal(form.validation?.code?.(""), "Enter your lock code");
  assert.equal(form.validation?.code?.("example-123"), undefined);
});

test("an unlock that ends after its screen was closed changes no screen", async () => {
  let finish: (outcome: string) => void = () => undefined;
  const screen = sessionLockedScreen({ unlock: () => new Promise((resolve) => (finish = resolve)) });
  screen.render();
  const close = screen.harness.effects[0]?.() as (() => void) | undefined;
  screen.type("example-123");
  const submitted = screen.submit();
  await new Promise(setImmediate);
  // Esc while pass-cli checks the code.
  close?.();
  finish("unlocked");
  await submitted;
  assert.deepEqual(screen.events, ["unlock"]);
  assert.equal(screen.toasts[screen.toasts.length - 1].title, "Session Unlocked");
});

test("once unlocked, the items shown before the session locked come back at once, without waiting for pass-cli", async () => {
  let checks = 0;
  let listings = 0;
  const reloads: ((options?: { isUnlocked?: boolean }) => Promise<void>)[] = [];
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      endedSessionError: async () => {
        checks++;
        return undefined;
      },
      listItems: async () => [],
      listVaultsAndItems: () => {
        listings++;
        // Locked while the saved items show, then still listing once unlocked.
        return listings === 1 ? Promise.reject(sessionLocked()) : new Promise(() => undefined);
      },
    },
    "./cache": {
      getCachedItems: async () => ({ data: [item], isStale: true }),
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: true }),
    },
    "./error-views": {
      renderErrorView: (type: unknown, onRetry: (options?: { isUnlocked?: boolean }) => Promise<void>) => {
        if (!type) return null;
        reloads.push(onRetry);
        return { props: { error: type } };
      },
    },
  });
  const render = () => harness.render(SearchItemsView, {});
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.equal(render().props.error, "session_locked");

  void reloads[reloads.length - 1]({ isUnlocked: true });
  assert.deepEqual(render().props.items, [item]);
  await new Promise(setImmediate);
  assert.equal(checks, 1);
});

test("once unlocked, a lock found by the session check shows the saved items without checking again", async () => {
  let checks = 0;
  const reloads: ((options?: { isUnlocked?: boolean }) => Promise<void>)[] = [];
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      endedSessionError: async () => {
        checks++;
        return sessionLocked();
      },
      listItems: async () => [],
      listVaultsAndItems: () => new Promise(() => undefined),
    },
    "./cache": {
      getCachedItems: async () => ({ data: [item], isStale: true }),
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: true }),
    },
    "./error-views": {
      renderErrorView: (type: unknown, onRetry: (options?: { isUnlocked?: boolean }) => Promise<void>) => {
        if (!type) return null;
        reloads.push(onRetry);
        return { props: { error: type } };
      },
    },
  });
  const render = () => harness.render(SearchItemsView, {});
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  assert.equal(render().props.error, "session_locked");

  void reloads[reloads.length - 1]({ isUnlocked: true });
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.deepEqual(render().props.items, [item]);
  assert.equal(checks, 1);
});

test("once unlocked, the vault list shows its vaults at once, rather than after listing them again", async () => {
  const harness = hookHarness();
  let listings = 0;
  const { VaultsView } = loadView("vaults-view.tsx", {
    react: harness.react,
    "react/jsx-runtime": typedJsx,
    "@raycast/api": {
      List: { Item: {}, EmptyView: {} },
      ActionPanel: {},
      Action: { Push: {}, CopyToClipboard: {}, OpenInBrowser: {} },
      Icon: {},
      Keyboard: { Shortcut: { Common: { Copy: {} } } },
      getPreferenceValues: () => ({}),
      useNavigation: () => ({ push: () => undefined }),
    },
    "./pass-cli": {
      endedSessionError: async () => undefined,
      listVaultSharing: async () => new Map(),
      listVaultsAndItems: () => {
        listings++;
        return listings === 1 ? Promise.reject(sessionLocked()) : new Promise(() => undefined);
      },
    },
    "./search-items-view": {},
    "./error-views": { CliPathErrorView: () => null },
    "./login-view": {},
    "./cache": {
      getCachedItems: async () => null,
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: true }),
      getCachedSharing: async () => null,
    },
    "./item-counts": itemCounts,
    "./refresh": refresh,
    "./shortcuts": shortcuts,
    "./vault-sharing": vaultSharing,
  });
  type Screen = { type: unknown; props: Element["props"] };
  const render = () => harness.render(VaultsView, { startOnItems: false }) as unknown as Screen;
  render();
  harness.effects[0]();
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  const locked = render();
  assert.equal(locked.type, sessionLockStub.SessionLockedView);

  void (locked.props.reload as (options: { isUnlocked: boolean }) => Promise<void>)({ isUnlocked: true });
  assert.notEqual(render().type, sessionLockStub.SessionLockedView);
});

test("once unlocked, Get TOTP Code shows its items at once, their codes following with the listing", async () => {
  const totp = hookHarness();
  let listings = 0;
  const reloads: ((options?: { isUnlocked?: boolean }) => Promise<void>)[] = [];
  const { default: Command } = loadView("../get-totp.tsx", {
    react: totp.react,
    "@raycast/api": {
      List: { Section: {}, EmptyView: {} },
      Action: {},
      ActionPanel: {},
      Icon: {},
      Color: { Green: "green" },
      Keyboard: { Shortcut: { Common: { Refresh: {} } } },
      Toast: { Style: {} },
      showToast: async () => undefined,
      getPreferenceValues: () => ({}),
    },
    "./lib/pass-cli": {
      getTotp: async () => {
        throw sessionLocked();
      },
      listVaultsAndItems: () => {
        listings++;
        return listings === 1 ? Promise.reject(sessionLocked()) : new Promise(() => undefined);
      },
      localTotpCode: () => undefined,
    },
    "./lib/types": { PassCliError },
    "./lib/format": { itemKey: format.itemKey, monospace: (text: string) => text },
    "./lib/item-icon": { getListIcon: () => "" },
    "./lib/shortcuts": shortcuts,
    "@raycast/utils": {
      useFrecencySorting: (items: Item[]) => ({ data: items, visitItem: () => undefined }),
      useCachedState: (_key: string, initial: unknown) => [initial, () => undefined],
    },
    "./lib/utils": {
      getTotpRemainingSeconds: () => 30,
      totpProgressIcon: () => "",
      totpTimerColor: () => "",
      getItemIcon: () => "",
      formatTotpCode: (code: string) => code,
    },
    "./lib/cache": {
      getCachedItems: async () => ({ data: [{ ...item, hasTotp: true }] }),
      setCachedItems: async () => undefined,
      clearCache: async () => undefined,
    },
    "./lib/refresh": refresh,
    "./lib/error-views": {
      renderErrorView: (type: unknown, onRetry: (options?: { isUnlocked?: boolean }) => Promise<void>) => {
        if (!type) return null;
        reloads.push(onRetry);
        return { props: { error: type } };
      },
    },
  });
  totp.render(Command, {});
  totp.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.equal(totp.render(Command, {}).props.error, "session_locked");

  void reloads[reloads.length - 1]({ isUnlocked: true });
  assert.equal(totp.render(Command, {}).props.error, undefined);
});

/**
 * pass-cli.ts with a session check that answers when told, the saved Has Lock Code as given, and its waits done when
 * told: `elapse` ends those of up to `ms`. `lock` gives the lock's saved delay, in seconds, and how long ago the
 * extension last used the session.
 */
function passCliWithSessionWaits(savedLockCode: boolean, lock: { afterSeconds?: number; usedAgoMs?: number } = {}) {
  const now = 1_800_000_000_000;
  let answer: (state: { state: string; hasLock: boolean }) => void = () => undefined;
  let toldLockCode: () => void = () => undefined;
  const saved: boolean[] = [];
  const toasts: { style: string; title: string; hidden: boolean }[] = [];
  const timers: { run: () => void; ms: number }[] = [];
  const api = loadView(
    "pass-cli.ts",
    {
      "@raycast/api": {
        environment: { isDevelopment: false, supportPath: "/fixture" },
        getPreferenceValues: () => ({}),
        showToast: async ({ style, title }: { style: string; title: string }) => {
          const toast = { style, title, hidden: false };
          toasts.push(toast);
          return { hide: async () => void (toast.hidden = true) };
        },
        Toast: { Style: { Animated: "animated" } },
      },
      "node:os": { homedir: () => "/fixture" },
      "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
      "./cache": {
        getSessionHasLock: async () => savedLockCode,
        setSessionHasLock: async (hasLock: boolean) => {
          saved.push(hasLock);
        },
        getSessionLockAfter: async () => lock.afterSeconds,
        getSessionUsedAt: async () => (lock.usedAgoMs === undefined ? undefined : now - lock.usedAgoMs),
        setSessionUsedAt: async () => undefined,
      },
      "./cli": { ensureCli: async () => "/fixture-cli" },
      "./core/adapter": {
        createPassCliAdapter: () => ({
          checkSession: (onLockCode: () => void) => {
            toldLockCode = onLockCode;
            return new Promise((resolve) => {
              answer = resolve;
            });
          },
        }),
      },
      "./core/login": { isDetachedLoginRunning: async () => false },
      "./mock-data": {},
    },
    {
      setTimeout: (run: () => void, ms: number) => {
        timers.push({ run, ms });
        return 0;
      },
      Date: { now: () => now },
    },
  ) as unknown as {
    SESSION_CHECK_WAIT_MS: number;
    endedSessionError: () => Promise<PassCliError | undefined>;
    waitForSessionCheck: (
      check: Promise<PassCliError | undefined>,
      onLockDue?: (locked: PassCliError) => void,
    ) => Promise<PassCliError | undefined>;
    lockedSessionError: (onLockDue?: (locked: PassCliError) => void) => Promise<PassCliError | undefined>;
  };
  const elapse = async (ms: number) => {
    for (let round = 0; round < 5; round++) {
      await new Promise(setImmediate);
      timers.splice(0).forEach((timer) => (timer.ms <= ms ? timer.run() : timers.push(timer)));
    }
    await new Promise(setImmediate);
  };
  return {
    api,
    answer: (state: string, hasLock = true) => answer({ state, hasLock }),
    toldLockCode: () => toldLockCode(),
    saved,
    toasts: () => JSON.stringify(toasts),
    elapse,
  };
}

/** Whether a promise has settled, once what's pending ran. */
async function settledOf(promise: Promise<unknown>) {
  let settled = false;
  void promise.then(() => (settled = true));
  await new Promise(setImmediate);
  return settled;
}

test("the saved items of a session with a lock code wait until pass-cli says whether it's locked, past the usual wait", async () => {
  // Without a lock code, they show after the usual wait.
  const plain = passCliWithSessionWaits(false);
  const withoutLock = plain.api.waitForSessionCheck(plain.api.endedSessionError());
  await plain.elapse(plain.api.SESSION_CHECK_WAIT_MS);
  assert.equal(await settledOf(withoutLock), true);
  assert.equal(await withoutLock, undefined);

  // Found by pass-cli's info just now: the lock check that follows is waited for, and the next opening waits too.
  const found = passCliWithSessionWaits(false);
  const justFound = found.api.waitForSessionCheck(found.api.endedSessionError());
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  found.toldLockCode();
  await found.elapse(found.api.SESSION_CHECK_WAIT_MS);
  assert.equal(await settledOf(justFound), false);
  assert.deepEqual(found.saved, [true]);
  found.answer("locked");
  assert.equal((await justFound)?.type, "session_locked");

  // Saved from an earlier opening: waited for before pass-cli says so again.
  const known = passCliWithSessionWaits(true);
  const alreadyKnown = known.api.waitForSessionCheck(known.api.endedSessionError());
  await known.elapse(known.api.SESSION_CHECK_WAIT_MS);
  assert.equal(await settledOf(alreadyKnown), false);
  known.answer("open");
  assert.equal(await alreadyKnown, undefined);

  // Unless pass-cli can't tell for long, e.g. offline: they show then.
  const offline = passCliWithSessionWaits(true);
  const neverAnswered = offline.api.waitForSessionCheck(offline.api.endedSessionError());
  await offline.elapse(60_000);
  assert.equal(await settledOf(neverAnswered), true);
  assert.equal(await neverAnswered, undefined);
});

test("a session with a lock code waits for pass-cli up to 30 seconds, with Checking Session… at the bottom meanwhile", async () => {
  const checking = (hidden: boolean) => JSON.stringify([{ style: "animated", title: "Checking Session…", hidden }]);

  // E.g. after a while unused, when pass-cli took 18 seconds to answer: nothing shows meanwhile, but the toast.
  const slow = passCliWithSessionWaits(true);
  const slowCheck = slow.api.waitForSessionCheck(slow.api.endedSessionError());
  await slow.elapse(slow.api.SESSION_CHECK_WAIT_MS);
  assert.equal(slow.toasts(), checking(false));
  await slow.elapse(18_000);
  assert.equal(await settledOf(slowCheck), false);
  slow.answer("locked");
  assert.equal((await slowCheck)?.type, "session_locked");
  await new Promise(setImmediate);
  assert.equal(slow.toasts(), checking(true));

  // Offline: the saved items show after 30 seconds, and the toast goes.
  const offline = passCliWithSessionWaits(true);
  const offlineCheck = offline.api.waitForSessionCheck(offline.api.endedSessionError());
  await offline.elapse(offline.api.SESSION_CHECK_WAIT_MS);
  await offline.elapse(29_000);
  assert.equal(await settledOf(offlineCheck), true);
  assert.equal(await offlineCheck, undefined);
  await new Promise(setImmediate);
  assert.equal(offline.toasts(), checking(true));

  // No toast for an answer within the usual wait, nor for a session without a lock code.
  const quick = passCliWithSessionWaits(true);
  const quickCheck = quick.api.waitForSessionCheck(quick.api.endedSessionError());
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  quick.answer("open");
  assert.equal(await quickCheck, undefined);
  assert.equal(quick.toasts(), "[]");

  const plain = passCliWithSessionWaits(false);
  const plainCheck = plain.api.waitForSessionCheck(plain.api.endedSessionError());
  await plain.elapse(plain.api.SESSION_CHECK_WAIT_MS);
  assert.equal(await plainCheck, undefined);
  assert.equal(plain.toasts(), "[]");
});

test("a session unused for longer than its lock's delay shows Session Locked after the usual wait, while pass-cli confirms", async () => {
  // Unused for longer than its 5 minutes: Proton has most likely locked it, and pass-cli can take many seconds to say so.
  const due = passCliWithSessionWaits(true, { afterSeconds: 300, usedAgoMs: 301_000 });
  const shown: string[] = [];
  const dueCheck = due.api.waitForSessionCheck(due.api.endedSessionError(), (locked) => shown.push(locked.type));
  await due.elapse(due.api.SESSION_CHECK_WAIT_MS);
  assert.deepEqual(shown, ["session_locked"]);
  assert.equal(due.toasts(), "[]");
  // pass-cli's answer still comes: here, used meanwhile in a terminal, the session is open and its items show.
  assert.equal(await settledOf(dueCheck), false);
  due.answer("open");
  assert.equal(await dueCheck, undefined);

  // Within the delay, or with no delay or use saved yet, the check is waited for, as before.
  for (const lock of [{ afterSeconds: 300, usedAgoMs: 299_000 }, { afterSeconds: 300 }, { usedAgoMs: 301_000 }]) {
    const waiting = passCliWithSessionWaits(true, lock);
    const notShown: string[] = [];
    const check = waiting.api.waitForSessionCheck(waiting.api.endedSessionError(), (locked) =>
      notShown.push(locked.type),
    );
    await waiting.elapse(waiting.api.SESSION_CHECK_WAIT_MS);
    assert.deepEqual(notShown, []);
    assert.equal(waiting.toasts(), JSON.stringify([{ style: "animated", title: "Checking Session…", hidden: false }]));
    waiting.answer("locked");
    assert.equal((await check)?.type, "session_locked");
  }

  // Get TOTP Code shows it the same way.
  const totp = passCliWithSessionWaits(true, { afterSeconds: 30, usedAgoMs: 31_000 });
  const totpShown: string[] = [];
  const totpCheck = totp.api.lockedSessionError((locked) => totpShown.push(locked.type));
  await totp.elapse(totp.api.SESSION_CHECK_WAIT_MS);
  assert.deepEqual(totpShown, ["session_locked"]);
  totp.answer("locked");
  assert.equal((await totpCheck)?.type, "session_locked");
});

test("a session whose lock code was removed stops waiting for the lock check at its next opening", async () => {
  const removed = passCliWithSessionWaits(true);
  const check = removed.api.endedSessionError();
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  removed.answer("open", false);
  assert.equal(await check, undefined);
  assert.deepEqual(removed.saved, [false]);
});

test("Get TOTP Code checks a session with a lock code before its saved items show, and only then", async () => {
  const withLock = passCliWithSessionWaits(true);
  const locked = withLock.api.lockedSessionError();
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  withLock.answer("locked");
  assert.equal((await locked)?.type, "session_locked");

  // Without one, as before: nothing asked of pass-cli.
  const plain = passCliWithSessionWaits(false);
  assert.equal(await plain.api.lockedSessionError(), undefined);
  plain.answer("locked");
});

test("Browse Items shows nothing of a locked session while pass-cli says so, however long it takes", async () => {
  let shownSaved = false;
  let listings = 0;
  let answer: (error: PassCliError) => void = () => undefined;
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      SESSION_CHECK_WAIT_MS: 5,
      endedSessionError: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
      // As pass-cli.ts waits for a session with a lock code.
      waitForSessionCheck: (check: Promise<unknown>) => check,
      listItems: async () => [],
      listVaultsAndItems: async () => {
        listings++;
        return { vaults: [], items: [], failedVaults: [] };
      },
    },
    "./cache": {
      getCachedItems: async () => ({ data: [item], isStale: false }),
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: false }),
    },
    "./item-counts": {
      ...itemCounts,
      countItemsByVault: (...args: Parameters<typeof itemCounts.countItemsByVault>) => {
        shownSaved = true;
        return itemCounts.countItemsByVault(...args);
      },
    },
  });
  const render = () => harness.render(SearchItemsView, {});
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(shownSaved, false);

  answer(sessionLocked());
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.equal(shownSaved, false);
  assert.equal(render().props.error, "session_locked");
  assert.equal(listings, 0);
});

test("Browse Items shows Session Locked at once when the session has most likely locked itself, then its items if it hasn't", async () => {
  let shownSaved = false;
  let answer: (error: PassCliError | undefined) => void = () => undefined;
  const { harness, SearchItemsView } = searchItemsFixture({
    "./pass-cli": {
      SESSION_CHECK_WAIT_MS: 5,
      endedSessionError: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
      // As pass-cli.ts does for a session unused for longer than its lock's delay.
      waitForSessionCheck: (check: Promise<unknown>, onLockDue: (locked: PassCliError) => void) => {
        onLockDue(sessionLocked());
        return check;
      },
      listItems: async () => [],
      listVaultsAndItems: async () => ({ vaults: [], items: [], failedVaults: [] }),
    },
    "./cache": {
      getCachedItems: async () => ({ data: [item], isStale: false }),
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: false }),
      setCachedItems: async () => undefined,
      setCachedVaults: async () => undefined,
      setCachedFolders: async () => undefined,
    },
    "./item-counts": {
      ...itemCounts,
      countItemsByVault: (...args: Parameters<typeof itemCounts.countItemsByVault>) => {
        shownSaved = true;
        return itemCounts.countItemsByVault(...args);
      },
    },
  });
  const render = () => harness.render(SearchItemsView, {});
  render();
  harness.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  assert.equal(render().props.error, "session_locked");
  assert.equal(shownSaved, false);

  // E.g. used in a terminal meanwhile.
  answer(undefined);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(render().props.error, undefined);
  assert.equal(shownSaved, true);
});

test("the vault list shows nothing of a locked session while pass-cli says so, however long it takes", async () => {
  let answer: (error: PassCliError) => void = () => undefined;
  const harness = hookHarness();
  const { VaultsView } = loadView("vaults-view.tsx", {
    react: harness.react,
    "react/jsx-runtime": typedJsx,
    "@raycast/api": {
      List: { Item: {}, EmptyView: {} },
      ActionPanel: {},
      Action: { Push: {}, CopyToClipboard: {}, OpenInBrowser: {} },
      Icon: {},
      Keyboard: { Shortcut: { Common: { Copy: {} } } },
      getPreferenceValues: () => ({}),
      useNavigation: () => ({ push: () => undefined }),
    },
    "./pass-cli": {
      SESSION_CHECK_WAIT_MS: 5,
      endedSessionError: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
      waitForSessionCheck: (check: Promise<unknown>) => check,
      listVaultSharing: async () => new Map(),
      listVaultsAndItems: async () => assert.fail("a locked session lists nothing"),
    },
    "./search-items-view": {},
    "./error-views": { CliPathErrorView: () => null },
    "./login-view": {},
    "./cache": {
      getCachedItems: async () => null,
      getCachedFolders: async () => null,
      getCachedVaults: async () => ({ data: [{ shareId: "vault", name: "Personal" }], isStale: true }),
      getCachedSharing: async () => null,
    },
    "./item-counts": itemCounts,
    "./refresh": refresh,
    "./shortcuts": shortcuts,
    "./vault-sharing": vaultSharing,
  });
  const render = () =>
    harness.render(VaultsView, { startOnItems: false }) as unknown as { type: unknown; props: Element["props"] };
  render();
  harness.effects[0]();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(
    actions(render()).filter((entry) => entry.title === "Personal"),
    [],
  );

  answer(sessionLocked());
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.equal(render().type, sessionLockStub.SessionLockedView);
});

test("Get TOTP Code shows nothing of a locked session with a lock code, rather than its saved items first", async () => {
  const totp = hookHarness();
  let shownSaved = false;
  let listings = 0;
  const { default: Command } = loadView("../get-totp.tsx", {
    react: totp.react,
    "@raycast/api": {
      List: { Section: {}, EmptyView: {} },
      Action: {},
      ActionPanel: {},
      Icon: {},
      Color: { Green: "green" },
      Keyboard: { Shortcut: { Common: { Refresh: {} } } },
      Toast: { Style: {} },
      showToast: async () => undefined,
      getPreferenceValues: () => ({}),
    },
    "./lib/pass-cli": {
      lockedSessionError: async () => sessionLocked(),
      listVaultsAndItems: async () => {
        listings++;
        return { items: [], failedVaults: [] };
      },
      localTotpCode: () => undefined,
    },
    "./lib/types": { PassCliError },
    "./lib/format": { itemKey: format.itemKey, monospace: (text: string) => text },
    "./lib/item-icon": { getListIcon: () => "" },
    "./lib/shortcuts": shortcuts,
    "@raycast/utils": {
      useFrecencySorting: (items: Item[]) => ({ data: items, visitItem: () => undefined }),
      useCachedState: (_key: string, initial: unknown) => [initial, () => undefined],
    },
    "./lib/utils": {
      getTotpRemainingSeconds: () => 30,
      totpProgressIcon: () => "",
      totpTimerColor: () => "",
      getItemIcon: () => "",
      formatTotpCode: (code: string) => code,
    },
    "./lib/cache": {
      getCachedItems: async () => {
        shownSaved = true;
        return { data: [{ ...item, hasTotp: true }] };
      },
      setCachedItems: async () => undefined,
      clearCache: async () => undefined,
    },
    "./lib/refresh": refresh,
    "./lib/error-views": { renderErrorView: (type: unknown) => (type ? { props: { error: type } } : null) },
  });
  totp.render(Command, {});
  totp.effects.forEach((effect) => effect());
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.equal(totp.render(Command, {}).props.error, "session_locked");
  assert.equal(shownSaved, false);
  assert.equal(listings, 0);
});

// The lock's delay: pass-cli can't change it, so the lock is removed, then created again with the same code.
type LockNow = { hasLock: boolean; lockAfterSeconds?: number };

const MAX_LOCK_DELAY = "pass-cli allows 15 minutes at most.";
const FORGOT_LOCK_CODE = "Forgot your code? Choose Logout in the Actions, then log in again.";

function lockScreen(
  view: "ChangeLockDelayView" | "ChangeLockCodeView" | "RemoveLockView" | "CreateLockView",
  {
    platform = "darwin",
    lockAfterSeconds = 300,
    changeLockDelay = async () => ({ state: "changed" }),
    changeLockCode = async () => ({ state: "changed" }),
    removeLock = async () => undefined,
    createLock = async () => undefined,
    getSessionLock = async () => ({ hasLock: true, lockAfterSeconds: 600 }),
  }: {
    platform?: string;
    lockAfterSeconds?: number;
    changeLockDelay?: (code: string, seconds: number) => Promise<unknown>;
    changeLockCode?: (code: string, newCode: string, seconds: number) => Promise<unknown>;
    removeLock?: (code: string) => Promise<void>;
    createLock?: (code: string, seconds: number) => Promise<void>;
    getSessionLock?: () => Promise<LockNow>;
  } = {},
) {
  const harness = hookHarness();
  const events: string[] = [];
  // `helper`: shown with showFailureToast, which adds Report Error, as Raycast's review rules ask for caught errors.
  const toasts: { style: string; title: string; message?: string; shown: string[]; helper?: boolean }[] = [];
  const copied: string[] = [];
  const module = loadView(
    "lock-delay-view.tsx",
    {
      react: harness.react,
      "react/jsx-runtime": typedJsx,
      "@raycast/api": {
        Form: Object.assign(() => null, {
          Description: "Form.Description",
          PasswordField: "Form.PasswordField",
          Dropdown: Object.assign(() => null, { Item: "Form.Dropdown.Item" }),
        }),
        Action: Object.assign(() => null, { SubmitForm: "Action.SubmitForm", Style: { Destructive: "destructive" } }),
        ActionPanel: "ActionPanel",
        Icon: {},
        Toast: { Style: { Animated: "animated", Success: "success", Failure: "failure" } },
        showToast: async (toast: { style: string; title: string }) => {
          const shown = { ...toast, shown: [toast.title] };
          toasts.push(shown);
          return shown;
        },
        Keyboard: { Shortcut: { Common: { Refresh: {} } } },
        useNavigation: () => ({ pop: () => void events.push("pop") }),
        Clipboard: { copy: async (value: string) => void copied.push(value) },
        showHUD: async (title: string) => void events.push(`hud: ${title}`),
      },
      "@raycast/utils": {
        useForm: fakeUseForm(harness.react, []),
        showFailureToast: async (error: unknown, options: { title: string; message?: string }) => {
          const message = options.message ?? (error instanceof Error ? error.message : String(error));
          const shown = { style: "failure", title: options.title, message, shown: [options.title], helper: true };
          toasts.push(shown);
          return shown;
        },
      },
      "./pass-cli": {
        changeLockDelay: async (code: string, seconds: number) => {
          events.push(`change ${seconds}`);
          return changeLockDelay(code, seconds);
        },
        changeLockCode: async (code: string, newCode: string, seconds: number) => {
          events.push(`change code ${seconds}`);
          return changeLockCode(code, newCode, seconds);
        },
        removeLock: async (code: string) => {
          events.push("remove");
          return removeLock(code);
        },
        createLock: async (code: string, seconds: number) => {
          events.push(`create ${seconds}`);
          return createLock(code, seconds);
        },
        lockDelayCommand: async (seconds: number, hasLock: boolean) => `command ${seconds} ${hasLock}`,
        lockCodeCommand: async (seconds: number) => `code command ${seconds}`,
        removeLockCommand: async () => "remove command",
        getSessionLock: async () => {
          events.push("read lock");
          return getSessionLock();
        },
      },
    },
    { process: { platform, env: {} } },
  );
  const props = {
    lockAfterSeconds,
    onChanged: (lock?: LockNow) => events.push(`changed ${lock ? (lock.lockAfterSeconds ?? "none") : "?"}`),
    onLoggedOut: () => events.push("logged out"),
    // Login's own Logout, which tells the screen once it has logged out.
    logOut: async (whenDone: () => void) => {
      events.push("logout");
      whenDone();
    },
  };
  // The form shown: the view picks it, by platform.
  const form = module[view](props) as unknown as { type: Component; props: Element["props"] };
  const render = () => harness.render(form.type, form.props) as unknown as Element;
  const all = () => actions(render());
  const action = (title: string) => actions(render().props.actions).find((entry) => entry.title === title)!;
  const field = (id: string) => all().find((entry) => entry.id === id)!;
  const delays = () =>
    [field("delay").children]
      .flat(Infinity)
      .flatMap(actions)
      .map((entry) => `${entry.value} ${entry.title}`);
  const fill = (values: Record<string, string>) => {
    for (const [id, value] of Object.entries(values)) (field(id).onChange as (value: string) => void)(value);
  };
  const submit = (title: string) => {
    const ids = ["delay", "code", "newCode", "confirmation"].filter((id) => field(id));
    const values = Object.fromEntries(ids.map((id) => [id, field(id).value]));
    return (action(title).onSubmit as (values: unknown) => Promise<unknown>)(values);
  };
  const texts = () =>
    all()
      .map((entry) => entry.text)
      .filter(Boolean);
  const lastToast = () => {
    const { style, title, message } = toasts[toasts.length - 1];
    return [style, title, message].filter(Boolean).join(" | ");
  };
  return { harness, events, toasts, copied, render, action, field, delays, fill, submit, texts, lastToast };
}

test("Change Lock Delay keeps the code, shows the delay in use, and closes once it's changed", async () => {
  const sent: unknown[] = [];
  const screen = lockScreen("ChangeLockDelayView", {
    changeLockDelay: async (...args) => {
      sent.push(args);
      return { state: "changed" };
    },
  });
  assert.equal(screen.render().props.navigationTitle, "Change Lock Delay");
  assert.equal(screen.field("delay").title, "Lock After");
  assert.equal(screen.field("delay").value, "300");
  assert.deepEqual(screen.delays(), [
    "30 30 seconds",
    "60 1 minute",
    "120 2 minutes",
    "300 5 minutes",
    "600 10 minutes",
    "900 15 minutes",
  ]);
  assert.equal(screen.field("code").title, "Lock Code");
  assert.equal(screen.field("code").placeholder, "Enter your lock code");
  assert.deepEqual(screen.texts(), [MAX_LOCK_DELAY, `Your lock code stays the same. ${FORGOT_LOCK_CODE}`]);

  screen.fill({ delay: "600", code: "example-123" });
  await screen.submit("Change Lock Delay");
  assert.deepEqual(sent, [["example-123", 600]]);
  assert.deepEqual(screen.toasts[0].shown, ["Changing Lock Delay"]);
  assert.equal(screen.lastToast(), "success | Lock Delay Changed | Locks after 10 minutes unused");
  assert.deepEqual(screen.events, ["change 600", "changed 600", "pop"]);
  assert.equal(screen.field("code").value, "");
});

test("a lock delay set in a terminal is the one shown", () => {
  const screen = lockScreen("ChangeLockDelayView", { lockAfterSeconds: 420 });
  assert.equal(screen.field("delay").value, "420");
  assert.ok(screen.delays().includes("420 7 minutes"));
});

test("a lock delay that can't be changed says why, empties the code and stays open", async () => {
  const screen = lockScreen("ChangeLockDelayView", {
    changeLockDelay: async () => {
      throw new PassCliError(
        "Error removing session lock: Could not perform operation. Reason: InvalidValue",
        "unknown",
      );
    },
  });
  await screen.submit("Change Lock Delay");
  assert.equal(screen.field("code").error, "Enter your lock code");
  assert.deepEqual(screen.events, []);

  screen.fill({ delay: "900", code: "example-999" });
  await screen.submit("Change Lock Delay");
  assert.match(screen.lastToast(), /^failure \| Couldn't Change Lock Delay \| .*InvalidValue/);
  // Login asks pass-cli again: nothing is taken for granted.
  assert.deepEqual(screen.events, ["change 900", "changed ?"]);
  assert.equal(screen.field("code").value, "");
  assert.equal(screen.field("delay").value, "900");
});

test("a lock removed and not created again says so, and is restored with the same code and delay", async () => {
  const sent: unknown[] = [];
  const screen = lockScreen("ChangeLockDelayView", {
    changeLockDelay: async () => ({
      state: "lock_removed",
      reason: new PassCliError("Network error", "network_error"),
    }),
    createLock: async (...args) => {
      sent.push(args);
      if (sent.length === 1) throw new PassCliError("Network error", "network_error");
    },
  });
  screen.fill({ delay: "600", code: "example-123" });
  await screen.submit("Change Lock Delay");
  assert.equal(screen.lastToast(), "failure | Lock Removed | Network error");
  // Login offers Create Lock from then on, even once this screen is closed.
  assert.deepEqual(screen.events, ["change 600", "changed none"]);
  assert.deepEqual(screen.texts(), [
    "Your session has no lock now. Choose Create Lock Again to restore it with the same code.",
  ]);
  assert.equal(screen.field("code"), undefined);
  assert.ok(!JSON.stringify(screen.render()).includes("example-123"));

  // It fails again, and can be tried again.
  await (screen.action("Create Lock Again").onAction as () => Promise<void>)();
  assert.equal(screen.lastToast(), "failure | Couldn't Create Lock | Network error");
  await (screen.action("Create Lock Again").onAction as () => Promise<void>)();
  assert.deepEqual(sent, [
    ["example-123", 600],
    ["example-123", 600],
  ]);
  assert.equal(screen.lastToast(), "success | Lock Created | Locks after 10 minutes unused");
  assert.deepEqual(screen.events.slice(2), ["create 600", "changed ?", "create 600", "changed 600", "pop"]);
});

test("a session ended while its lock is changed or created goes to the login", async () => {
  const ended = async () => {
    throw new PassCliError("Your pass-cli session has ended.", "not_authenticated");
  };
  const change = lockScreen("ChangeLockDelayView", { changeLockDelay: ended });
  change.fill({ code: "example-999" });
  await change.submit("Change Lock Delay");
  assert.equal(change.lastToast(), "failure | Logged Out | pass-cli ended the session. Log in again.");
  assert.deepEqual(change.events, ["change 300", "logged out", "pop"]);

  const create = lockScreen("CreateLockView", { createLock: ended });
  create.fill({ code: "example-123", confirmation: "example-123" });
  await create.submit("Create Lock");
  assert.deepEqual(create.events, ["create 300", "logged out", "pop"]);
});

test("a lock delay change submitted twice runs once, and one that ends after its screen closed closes no other", async () => {
  let finish: (change: unknown) => void = () => undefined;
  const screen = lockScreen("ChangeLockDelayView", {
    changeLockDelay: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  screen.render();
  const close = screen.harness.effects.map((effect) => effect() as unknown as () => void);
  screen.fill({ code: "example-123" });
  const submitted = [screen.submit("Change Lock Delay"), screen.submit("Change Lock Delay")];
  await new Promise(setImmediate);
  close.forEach((cleanup) => cleanup());
  finish({ state: "changed" });
  await Promise.all(submitted);
  // Login still knows the new delay.
  assert.deepEqual(screen.events, ["change 300", "changed 300"]);
});

test("Create Lock asks for the new code twice, and starts at 5 minutes", async () => {
  const sent: unknown[] = [];
  const screen = lockScreen("CreateLockView", {
    createLock: async (...args) => {
      sent.push(args);
      if (sent.length === 1) throw new PassCliError("Error locking session", "unknown");
    },
  });
  assert.equal(screen.render().props.navigationTitle, "Create Lock");
  assert.equal(screen.field("delay").title, "Lock After");
  assert.equal(screen.field("delay").value, "300");
  assert.equal(screen.field("code").placeholder, "Choose a lock code");
  assert.equal(screen.field("confirmation").title, "Confirm Lock Code");
  assert.equal(screen.field("confirmation").placeholder, "Enter it again");
  assert.deepEqual(screen.texts(), [
    MAX_LOCK_DELAY,
    "If you forget this code, the only way out is Logout, then a new login.",
  ]);

  await screen.submit("Create Lock");
  assert.equal(screen.field("code").error, "Choose a lock code");
  // pass-cli leaves out the spaces around a code: this one would be empty.
  screen.fill({ code: "  ", confirmation: "  " });
  await screen.submit("Create Lock");
  assert.equal(screen.field("code").error, "Choose a lock code");
  screen.fill({ code: "example-123", confirmation: "example-132" });
  await screen.submit("Create Lock");
  assert.equal(screen.field("confirmation").error, "The codes don't match");
  assert.deepEqual(sent, []);

  screen.fill({ confirmation: "example-123" });
  await screen.submit("Create Lock");
  assert.deepEqual(screen.toasts[0].shown, ["Creating Lock"]);
  assert.equal(screen.lastToast(), "failure | Couldn't Create Lock | Error locking session");
  assert.equal(screen.field("code").value, "");
  assert.equal(screen.field("confirmation").value, "");

  screen.fill({ delay: "60", code: "example-123", confirmation: "example-123" });
  await screen.submit("Create Lock");
  assert.deepEqual(sent, [
    ["example-123", 300],
    ["example-123", 60],
  ]);
  assert.equal(screen.lastToast(), "success | Lock Created | Locks after 1 minute unused");
  assert.deepEqual(screen.events, ["create 300", "changed ?", "create 60", "changed 60", "pop"]);
});

test("on Windows, the lock screens give the commands for PowerShell, and never ask for the code", async () => {
  const change = lockScreen("ChangeLockDelayView", { platform: "win32" });
  assert.equal(change.field("code"), undefined);
  assert.deepEqual(change.texts(), [
    MAX_LOCK_DELAY,
    `Copy the commands, run them in PowerShell and enter your lock code when asked. ${FORGOT_LOCK_CODE}`,
  ]);
  change.fill({ delay: "900" });
  await change.submit("Copy Commands");
  assert.deepEqual(change.copied, ["command 900 true"]);
  assert.deepEqual(change.events, ["hud: Commands Copied"]);

  const create = lockScreen("CreateLockView", { platform: "win32" });
  assert.equal(create.field("code"), undefined);
  assert.deepEqual(create.texts(), [
    MAX_LOCK_DELAY,
    "Copy the command, run it in PowerShell and enter your lock code when asked.",
  ]);
  await create.submit("Copy Command");
  assert.deepEqual(create.copied, ["command 300 false"]);
  assert.deepEqual(create.events, ["hud: Command Copied"]);

  // Without a delay to choose, nothing to fill in.
  const code = lockScreen("ChangeLockCodeView", { platform: "win32", lockAfterSeconds: 600 });
  assert.equal(code.render().props.navigationTitle, "Change Lock Code");
  assert.equal(code.field("code"), undefined);
  assert.deepEqual(code.texts(), [
    `Copy the commands, run them in PowerShell and enter your lock code when asked, then your new code once they ask for it. ${FORGOT_LOCK_CODE}`,
  ]);
  await (code.action("Copy Commands").onAction as () => Promise<void>)();
  assert.deepEqual(code.copied, ["code command 600"]);
  assert.deepEqual(code.events, ["hud: Commands Copied"]);

  const remove = lockScreen("RemoveLockView", { platform: "win32" });
  assert.equal(remove.render().props.navigationTitle, "Remove Lock");
  assert.equal(remove.field("code"), undefined);
  assert.deepEqual(remove.texts(), [
    `Copy the commands, run them in PowerShell and enter your lock code when asked. Your session will no longer lock itself. ${FORGOT_LOCK_CODE}`,
  ]);
  await (remove.action("Copy Commands").onAction as () => Promise<void>)();
  assert.deepEqual(remove.copied, ["remove command"]);
  assert.deepEqual(remove.events, ["hud: Commands Copied"]);
});

test("on Windows, Check Again reads the lock that PowerShell's commands left, for Login, then closes the screen", async () => {
  for (const view of ["ChangeLockDelayView", "ChangeLockCodeView", "RemoveLockView", "CreateLockView"] as const) {
    const screen = lockScreen(view, { platform: "win32" });
    const titles = actions(screen.render().props.actions)
      .map((entry) => entry.title)
      .filter(Boolean);
    // Right after copying the commands.
    assert.equal(titles[1], "Check Again", view);
    await (screen.action("Check Again").onAction as () => Promise<void>)();
    // Login gets the lock pass-cli read, then the screen closes.
    assert.deepEqual(screen.events, ["read lock", "changed 600", "pop"], view);
    assert.deepEqual(screen.toasts, [], view);
  }
});

test("on Windows, a Check Again that can't read the lock says why and keeps the screen for another try", async () => {
  for (const view of ["ChangeLockDelayView", "ChangeLockCodeView", "RemoveLockView", "CreateLockView"] as const) {
    let reads = 0;
    const screen = lockScreen(view, {
      platform: "win32",
      getSessionLock: async () => {
        reads += 1;
        if (reads === 1) throw new PassCliError("Error checking session lock: connection failed", "network_error");
        return { hasLock: false };
      },
    });
    await (screen.action("Check Again").onAction as () => Promise<void>)();
    // Login keeps what it knew: nothing tells it the lock is unknown, and the screen stays.
    assert.deepEqual(screen.events, ["read lock"], view);
    assert.equal(screen.lastToast(), "failure | Couldn't Check Lock | Error checking session lock: connection failed");
    assert.equal(screen.toasts[screen.toasts.length - 1].helper, true, view);
    assert.equal(screen.render().props.isLoading, false, view);

    await (screen.action("Check Again").onAction as () => Promise<void>)();
    assert.deepEqual(screen.events, ["read lock", "read lock", "changed none", "pop"], view);
  }

  // A session pass-cli ended shows the login, as after an attempt.
  const ended = lockScreen("RemoveLockView", {
    platform: "win32",
    getSessionLock: async () => {
      throw new PassCliError("Not logged in", "not_authenticated");
    },
  });
  await (ended.action("Check Again").onAction as () => Promise<void>)();
  assert.deepEqual(ended.events, ["read lock", "logged out", "pop"]);
  assert.equal(ended.lastToast(), "failure | Logged Out | pass-cli ended the session. Log in again.");
});

test("Change Lock Code asks for the current code, then the new one twice, and keeps the delay", async () => {
  const sent: unknown[] = [];
  const screen = lockScreen("ChangeLockCodeView", {
    lockAfterSeconds: 600,
    changeLockCode: async (...args) => {
      sent.push(args);
      if (sent.length === 1) {
        throw new PassCliError(
          "Error removing session lock: Could not perform operation. Reason: InvalidValue",
          "unknown",
        );
      }
      return { state: "changed" };
    },
  });
  assert.equal(screen.render().props.navigationTitle, "Change Lock Code");
  assert.equal(screen.field("delay"), undefined);
  assert.equal(screen.field("code").title, "Lock Code");
  assert.equal(screen.field("code").placeholder, "Enter your lock code");
  assert.equal(screen.field("newCode").title, "New Lock Code");
  assert.equal(screen.field("newCode").placeholder, "Choose a new lock code");
  assert.equal(screen.field("confirmation").title, "Confirm New Lock Code");
  assert.equal(screen.field("confirmation").placeholder, "Enter it again");
  assert.deepEqual(screen.texts(), [FORGOT_LOCK_CODE]);
  const codes = ["code", "newCode", "confirmation"];

  await screen.submit("Change Lock Code");
  assert.equal(screen.field("code").error, "Enter your lock code");
  assert.equal(screen.field("newCode").error, "Choose a new lock code");
  // pass-cli leaves out the spaces around a code: this one would be empty.
  screen.fill({ code: "example-999", newCode: "  ", confirmation: "  " });
  await screen.submit("Change Lock Code");
  assert.equal(screen.field("newCode").error, "Choose a new lock code");
  screen.fill({ newCode: "example-456", confirmation: "example-465" });
  await screen.submit("Change Lock Code");
  assert.equal(screen.field("confirmation").error, "The codes don't match");
  assert.deepEqual(sent, []);

  // A wrong current code: nothing changed, and no code stays on screen.
  screen.fill({ confirmation: "example-456" });
  await screen.submit("Change Lock Code");
  assert.deepEqual(screen.toasts[0].shown, ["Changing Lock Code"]);
  assert.match(screen.lastToast(), /^failure \| Couldn't Change Lock Code \| .*InvalidValue/);
  assert.deepEqual(screen.events, ["change code 600", "changed ?"]);
  for (const id of codes) assert.equal(screen.field(id).value, "");

  screen.fill({ code: "example-123", newCode: "example-456", confirmation: "example-456" });
  await screen.submit("Change Lock Code");
  assert.deepEqual(sent[1], ["example-123", "example-456", 600]);
  assert.equal(screen.lastToast(), "success | Lock Code Changed | Locks after 10 minutes unused");
  assert.deepEqual(screen.events.slice(2), ["change code 600", "changed 600", "pop"]);
  for (const id of codes) assert.equal(screen.field(id).value, "");
});

test("a lock removed while its code is changed is created again with the new code and the same delay", async () => {
  const sent: unknown[] = [];
  const screen = lockScreen("ChangeLockCodeView", {
    changeLockCode: async () => ({
      state: "lock_removed",
      reason: new PassCliError("Network error", "network_error"),
    }),
    createLock: async (...args) => void sent.push(args),
  });
  screen.fill({ code: "example-123", newCode: "example-456", confirmation: "example-456" });
  await screen.submit("Change Lock Code");
  assert.equal(screen.lastToast(), "failure | Lock Removed | Network error");
  assert.deepEqual(screen.texts(), [
    "Your session has no lock now. Choose Create Lock Again to restore it with your new code.",
  ]);
  assert.equal(screen.field("code"), undefined);
  assert.ok(!JSON.stringify(screen.render()).includes("example-"));

  await (screen.action("Create Lock Again").onAction as () => Promise<void>)();
  assert.deepEqual(sent, [["example-456", 300]]);
  assert.equal(screen.lastToast(), "success | Lock Created | Locks after 5 minutes unused");
  assert.deepEqual(screen.events, ["change code 300", "changed none", "create 300", "changed 300", "pop"]);
});

test("Remove Lock asks for the code, says what it does, and closes once the lock is removed", async () => {
  const sent: unknown[] = [];
  const screen = lockScreen("RemoveLockView", {
    removeLock: async (code) => {
      sent.push(code);
      if (sent.length === 1) {
        throw new PassCliError(
          "Error removing session lock: Could not perform operation. Reason: InvalidValue",
          "unknown",
        );
      }
    },
  });
  assert.equal(screen.render().props.navigationTitle, "Remove Lock");
  assert.equal(screen.field("delay"), undefined);
  assert.equal(screen.field("code").title, "Lock Code");
  assert.equal(screen.field("code").placeholder, "Enter your lock code");
  assert.deepEqual(screen.texts(), [`Your session will no longer lock itself. ${FORGOT_LOCK_CODE}`]);

  await screen.submit("Remove Lock");
  assert.equal(screen.field("code").error, "Enter your lock code");
  assert.deepEqual(sent, []);

  screen.fill({ code: "example-999" });
  await screen.submit("Remove Lock");
  assert.deepEqual(screen.toasts[0].shown, ["Removing Lock"]);
  assert.match(screen.lastToast(), /^failure \| Couldn't Remove Lock \| .*InvalidValue/);
  assert.equal(screen.field("code").value, "");

  screen.fill({ code: "example-123" });
  await screen.submit("Remove Lock");
  assert.deepEqual(sent, ["example-999", "example-123"]);
  // No delay to tell anymore.
  assert.equal(screen.lastToast(), "success | Lock Removed");
  // Login offers Create Lock from then on.
  assert.deepEqual(screen.events, ["remove", "changed ?", "remove", "changed none", "pop"]);
  assert.equal(screen.field("code").value, "");
});

test("a session ended while its lock is removed or its code changed goes to the login", async () => {
  const ended = async () => {
    throw new PassCliError("Your pass-cli session has ended.", "not_authenticated");
  };
  const remove = lockScreen("RemoveLockView", { removeLock: ended });
  remove.fill({ code: "example-999" });
  await remove.submit("Remove Lock");
  assert.equal(remove.lastToast(), "failure | Logged Out | pass-cli ended the session. Log in again.");
  assert.deepEqual(remove.events, ["remove", "logged out", "pop"]);

  const code = lockScreen("ChangeLockCodeView", { changeLockCode: ended });
  code.fill({ code: "example-999", newCode: "example-456", confirmation: "example-456" });
  await code.submit("Change Lock Code");
  assert.deepEqual(code.events, ["change code 300", "logged out", "pop"]);
});

test("the screens that ask for the lock code offer Logout for a forgotten one, and close once logged out", async () => {
  for (const view of ["ChangeLockDelayView", "ChangeLockCodeView", "RemoveLockView"] as const) {
    for (const platform of ["darwin", "win32"]) {
      const screen = lockScreen(view, { platform });
      const texts = screen.texts().map(String);
      assert.ok(texts[texts.length - 1].endsWith(FORGOT_LOCK_CODE), `${view} on ${platform}: ${texts.join(" / ")}`);
      const logout = screen.action("Logout");
      assert.equal(logout?.style, "destructive", `${view} on ${platform}`);
      await (logout.onAction as () => Promise<void>)();
      assert.deepEqual(screen.events, ["logout", "pop"]);
    }
  }
  // A new lock has no code to forget yet.
  for (const platform of ["darwin", "win32"]) {
    assert.equal(lockScreen("CreateLockView", { platform }).action("Logout"), undefined);
  }
});

/** The Login command, with what pass-cli says of the session's lock. */
async function loginScreen(
  getSessionLock: () => Promise<LockNow>,
  logout: (force: boolean) => Promise<void> = async () => undefined,
) {
  const harness = hookHarness();
  const toasts: string[] = [];
  const shown: { title: string; message?: string; primaryAction?: { title: string; onAction: () => void } }[] = [];
  const views = {
    ChangeLockDelayView: () => null,
    ChangeLockCodeView: () => null,
    RemoveLockView: () => null,
    CreateLockView: () => null,
  };
  const LoginScreen = () => null;
  const { default: Command } = loadView("../login.tsx", {
    react: harness.react,
    "react/jsx-runtime": typedJsx,
    "@raycast/api": {
      List: Object.assign(() => null, { EmptyView: "List.EmptyView" }),
      ActionPanel: "ActionPanel",
      Action: Object.assign(() => null, {
        Push: "Action.Push",
        OpenInBrowser: "Action.OpenInBrowser",
        Style: { Destructive: "destructive" },
      }),
      Alert: { ActionStyle: {} },
      Icon: {},
      Toast: { Style: { Animated: "animated", Success: "success", Failure: "failure" } },
      showToast: async (toast: { title: string }) => {
        toasts.push(toast.title);
        shown.push(toast);
        return toast;
      },
      confirmAlert: async () => true,
    },
    "./lib/pass-cli": { getSessionLock, logout },
    "./lib/types": types,
    "./lib/login-view": { LoginScreen, useBrowserLogin: () => ({ status: { state: "none" }, reset: () => undefined }) },
    "./lib/lock-delay-view": views,
    "./lib/shortcuts": shortcuts,
    "./lib/error-views": { CliPathErrorView: () => null },
  });
  const render = () => harness.render(Command, {}) as unknown as Element & { type: unknown };
  render();
  harness.effects.forEach((effect) => effect());
  const settled = async () => {
    for (let i = 0; i < 4; i++) await new Promise(setImmediate);
  };
  await settled();
  const menu = () =>
    actions(actions(render()).find((entry) => entry.title === "You're Logged In")?.actions).filter(
      (entry) => entry.title,
    );
  const target = (index = 0) => menu()[index].target as { type: unknown; props: Record<string, unknown> };
  return { render, menu, target, views, LoginScreen, settled, toasts, shown };
}

const menuTitles = (entries: Element["props"][]) => entries.map((entry) => entry.title);

test("Login offers to change the lock's delay or code and to remove it, or to create a lock for a session without one", async () => {
  const screen = await loginScreen(async () => ({ hasLock: true, lockAfterSeconds: 300 }));
  assert.deepEqual(menuTitles(screen.menu()), [
    "Change Lock Delay",
    "Change Lock Code",
    "Remove Lock",
    "Logout",
    "View CLI Documentation",
  ]);
  assert.equal(screen.target().type, screen.views.ChangeLockDelayView);
  assert.equal(screen.target().props.lockAfterSeconds, 300);
  // A new code keeps the delay.
  assert.equal(screen.target(1).type, screen.views.ChangeLockCodeView);
  assert.equal(screen.target(1).props.lockAfterSeconds, 300);
  assert.equal(screen.target(2).type, screen.views.RemoveLockView);

  // Once removed, Login offers Create Lock.
  (screen.target(2).props.onChanged as (lock?: LockNow) => void)({ hasLock: false });
  assert.deepEqual(menuTitles(screen.menu()), ["Create Lock", "Logout", "View CLI Documentation"]);
  (screen.target().props.onChanged as (lock?: LockNow) => void)({ hasLock: true, lockAfterSeconds: 300 });

  // The next change starts from the new delay.
  (screen.target().props.onChanged as (lock?: LockNow) => void)({ hasLock: true, lockAfterSeconds: 900 });
  assert.equal(screen.target().props.lockAfterSeconds, 900);
  // Removed and not created again.
  (screen.target().props.onChanged as (lock?: LockNow) => void)({ hasLock: false });
  assert.deepEqual(menuTitles(screen.menu()), ["Create Lock", "Logout", "View CLI Documentation"]);
  assert.equal(screen.target().type, screen.views.CreateLockView);
});

test("Login asks pass-cli again after a lock change that failed, and shows the login when the session has ended", async () => {
  let lock: LockNow | Error = { hasLock: true, lockAfterSeconds: 300 };
  const screen = await loginScreen(async () => {
    if (lock instanceof Error) throw lock;
    return lock;
  });
  const failed = async () => {
    (screen.target().props.onChanged as (lock?: LockNow) => void)();
    await screen.settled();
  };
  lock = { hasLock: false };
  await failed();
  assert.deepEqual(menuTitles(screen.menu()), ["Create Lock", "Logout", "View CLI Documentation"]);
  // Offline, the menu stays as it was, without another message over the failure's.
  lock = new PassCliError("Network error", "network_error");
  await failed();
  assert.deepEqual(menuTitles(screen.menu()), ["Create Lock", "Logout", "View CLI Documentation"]);
  assert.deepEqual(screen.toasts, []);

  (screen.target().props.onLoggedOut as () => void)();
  assert.equal(screen.render().type, screen.LoginScreen);
});

test("Logout from a lock screen logs out as Login does, and closes that screen, also once forced", async () => {
  const lock = async () => ({ hasLock: true, lockAfterSeconds: 300 });
  type LogOut = (whenDone: () => void) => Promise<void>;
  for (const index of [0, 1, 2]) {
    const closed: string[] = [];
    const screen = await loginScreen(lock);
    await (screen.target(index).props.logOut as LogOut)(() => closed.push("closed"));
    assert.deepEqual(screen.toasts, ["Logging Out"]);
    assert.equal(screen.shown[0].title, "Logged Out");
    assert.deepEqual(closed, ["closed"]);
    assert.equal(screen.render().type, screen.LoginScreen);
  }

  // Proton refuses to end a locked session, and can't be asked offline: Force Logout then closes the screen too.
  const closed: string[] = [];
  const refused = await loginScreen(lock, async (force) => {
    if (!force) throw new PassCliError("Network error", "network_error");
  });
  await (refused.target().props.logOut as LogOut)(() => closed.push("closed"));
  assert.deepEqual(closed, []);
  assert.notEqual(refused.render().type, refused.LoginScreen);
  assert.equal(refused.shown[0].title, "Couldn't Log Out");
  assert.equal(refused.shown[0].primaryAction?.title, "Force Logout");
  refused.shown[0].primaryAction?.onAction();
  await refused.settled();
  assert.deepEqual(closed, ["closed"]);
  assert.equal(refused.render().type, refused.LoginScreen);
});

test("Login still shows its screen when pass-cli says there's no session", async () => {
  const screen = await loginScreen(async () => {
    throw new PassCliError("Not authenticated.", "not_authenticated");
  });
  assert.equal(screen.render().type, screen.LoginScreen);
  assert.deepEqual(screen.toasts, []);
});

/** pass-cli.ts over an adapter, with what it saves of the session's lock. */
function passCliWithLock(adapter: Record<string, unknown>, isDevelopment = false) {
  const saved: string[] = [];
  const api = loadView("pass-cli.ts", {
    "@raycast/api": { environment: { isDevelopment, supportPath: "/fixture" }, getPreferenceValues: () => ({}) },
    "node:os": { homedir: () => "/fixture" },
    "node:path": { delimiter: ":", join: (...parts: string[]) => parts.join("/") },
    "./cache": {
      clearCache: async () => undefined,
      setSessionHasLock: async (hasLock: boolean, seconds?: number) =>
        void saved.push(hasLock ? `lock ${seconds}` : "no lock"),
      setSessionUsedAt: async () => void saved.push("used"),
    },
    "./cli": { ensureCli: async () => "/fixture-cli" },
    "./core/adapter": {
      createPassCliAdapter: () => {
        if (isDevelopment) throw new Error("mock data runs no pass-cli");
        return adapter;
      },
    },
    "./core/login": { isDetachedLoginRunning: async () => false },
    "./mock-data": {},
  }) as unknown as {
    getSessionLock: () => Promise<LockNow>;
    changeLockDelay: (code: string, seconds: number) => Promise<{ state: string }>;
    changeLockCode: (code: string, newCode: string, seconds: number) => Promise<{ state: string }>;
    removeLock: (code: string) => Promise<void>;
    createLock: (code: string, seconds: number) => Promise<void>;
    lockDelayCommand: (seconds: number, hasLock: boolean) => Promise<string>;
  };
  return { api, saved };
}

test("a removed lock and a changed code are saved for the next opening, and the mock data's lock follows", async () => {
  const removed = passCliWithLock({ removeLock: async () => undefined });
  await removed.api.removeLock("example-123");
  // Session Locked has nothing to wait for anymore.
  assert.deepEqual(removed.saved, ["no lock"]);

  const kept = passCliWithLock({
    removeLock: async () => {
      throw new PassCliError("InvalidValue", "unknown");
    },
  });
  await assert.rejects(kept.api.removeLock("example-999"), /InvalidValue/);
  assert.deepEqual(kept.saved, []);

  const changed = passCliWithLock({ changeLockCode: async () => ({ state: "changed" }) });
  await changed.api.changeLockCode("example-123", "example-456", 120);
  assert.deepEqual(changed.saved.sort(), ["lock 120", "used"]);

  const lost = passCliWithLock({
    changeLockCode: async () => ({
      state: "lock_removed",
      reason: new PassCliError("Network error", "network_error"),
    }),
  });
  assert.equal((await lost.api.changeLockCode("example-123", "example-456", 120)).state, "lock_removed");
  assert.deepEqual(lost.saved, ["no lock"]);

  const { api } = passCliWithLock({}, true);
  assert.equal((await api.changeLockCode("example-123", "example-456", 300)).state, "changed");
  assert.equal((await api.getSessionLock()).hasLock, true);
  await api.removeLock("example-456");
  assert.equal((await api.getSessionLock()).hasLock, false);
  await api.createLock("example-123", 60);
  assert.equal((await api.getSessionLock()).lockAfterSeconds, 60);
});

test("a lock's new delay is the one saved for the next opening, and a removed lock is saved too", async () => {
  const changed = passCliWithLock({ changeLockDelay: async () => ({ state: "changed" }) });
  await changed.api.changeLockDelay("example-123", 900);
  // Changing it used the session: Session Locked mustn't show for the time before.
  assert.deepEqual(changed.saved.sort(), ["lock 900", "used"]);

  const removed = passCliWithLock({
    changeLockDelay: async () => ({
      state: "lock_removed",
      reason: new PassCliError("Network error", "network_error"),
    }),
  });
  assert.equal((await removed.api.changeLockDelay("example-123", 900)).state, "lock_removed");
  assert.deepEqual(removed.saved, ["no lock"]);

  const created = passCliWithLock({ createLock: async () => undefined });
  await created.api.createLock("example-123", 60);
  assert.deepEqual(created.saved.sort(), ["lock 60", "used"]);

  const failed = passCliWithLock({
    changeLockDelay: async () => {
      throw new PassCliError("InvalidValue", "unknown");
    },
  });
  await assert.rejects(failed.api.changeLockDelay("example-999", 900), /InvalidValue/);
  assert.deepEqual(failed.saved, []);
});

test("what pass-cli says of the lock is saved, and the mock data's lock changes without pass-cli", async () => {
  const locked = passCliWithLock({ sessionLock: async () => ({ hasLock: true, lockAfterSeconds: 120 }) });
  assert.deepEqual(await locked.api.getSessionLock(), { hasLock: true, lockAfterSeconds: 120 });
  assert.deepEqual(locked.saved, ["lock 120"]);

  const { api } = passCliWithLock({}, true);
  const before = await api.getSessionLock();
  assert.equal(before.hasLock, true);
  await api.changeLockDelay("example-123", 900);
  assert.equal((await api.getSessionLock()).lockAfterSeconds, 900);
});
