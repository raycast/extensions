const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

function transpile(relativePath) {
  const filePath = path.join(__dirname, "..", relativePath);
  return ts.transpileModule(fs.readFileSync(filePath, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
}

function loadIpMappings() {
  const validIpExports = {};
  vm.runInNewContext(transpile("src/lib/valid-ip.ts"), { exports: validIpExports, require });

  const exports = {};
  vm.runInNewContext(transpile("src/lib/ip-mappings.ts"), {
    exports,
    require: (id) => {
      if (id === "./valid-ip") return validIpExports;
      return require(id);
    },
  });
  return exports;
}

function loadMenubar({ preferences, data }) {
  const { parseIpMappings, findIpMapping } = loadIpMappings();
  const captured = [];

  function jsx(type, props) {
    return { type, props };
  }

  function MenuBarExtra(props) {
    captured.push(props);
    return { type: MenuBarExtra, props };
  }
  MenuBarExtra.Section = function Section(props) {
    return { type: MenuBarExtra.Section, props };
  };
  MenuBarExtra.Item = function Item(props) {
    return { type: MenuBarExtra.Item, props };
  };

  const mocks = {
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "@raycast/api": {
      Cache: class {
        get() {
          return undefined;
        }
        set() {}
        remove() {}
      },
      Clipboard: { copy: async () => {} },
      Icon: {
        Globe: "globe-icon",
        WifiDisabled: "wifi-disabled-icon",
        Warning: "warning-icon",
        Clock: "clock-icon",
        ArrowClockwise: "refresh-icon",
        List: "list-icon",
        MagnifyingGlass: "search-icon",
        Link: "link-icon",
        Gear: "gear-icon",
      },
      Keyboard: { Shortcut: { Common: { Refresh: { modifiers: ["cmd"], key: "r" } } } },
      LaunchType: { Background: "background", UserInitiated: "userInitiated" },
      MenuBarExtra,
      environment: { launchType: "userInitiated" },
      getPreferenceValues: () => preferences,
      launchCommand: async () => {},
      open: async () => {},
      openCommandPreferences: async () => {},
      showHUD: async () => {},
    },
    "@raycast/utils": {
      useCachedPromise: () => ({ data, isLoading: false, revalidate: async () => {} }),
    },
    "./lib/constants": { IPCHECK_URL: "https://ipcheck.ing" },
    "./lib/geo": {
      countryCodeToFlagEmoji: (code) => (code === "CH" ? "🇨🇭" : code === "US" ? "🇺🇸" : ""),
      countryName: (code) => (code === "CH" ? "Switzerland" : code === "US" ? "United States" : undefined),
    },
    "./lib/ip-mappings": { parseIpMappings, findIpMapping },
    "./lib/sources": { findSource: () => undefined, fetchFromSource: async () => ({}) },
  };

  const exports = {};
  vm.runInNewContext(transpile("src/menubar.tsx"), {
    exports,
    require: (id) => (Object.hasOwn(mocks, id) ? mocks[id] : require(id)),
    console,
  });

  const tree = exports.default();
  return { tree, Item: MenuBarExtra.Item };
}

function findItems(node, Item, acc = []) {
  if (!node || typeof node !== "object") return acc;
  if (Array.isArray(node)) {
    for (const item of node) findItems(item, Item, acc);
    return acc;
  }
  if (node.type === Item) acc.push(node.props);
  if (node.props?.children) findItems(node.props.children, Item, acc);
  if (node.children) findItems(node.children, Item, acc);
  return acc;
}

test("parseIpMappings parses exact IPv4, IPv6, and CIDR entries while ignoring invalid ones", () => {
  const { parseIpMappings, findIpMapping } = loadIpMappings();
  const rules = parseIpMappings(
    "2.2.2.2= 🇨🇭 🏠 , 1.1.1.1 = 🇨🇭 🏢, bad-entry, =missing-ip, 3.3.3.3=, 4.4.4.4=a=b\n2001:0db8::1=🧪 Lab, 203.0.113.0/24=🏢 Office, 203.0.113.99=⭐ Desk",
  );

  assert.equal(findIpMapping("2.2.2.2", rules), "🇨🇭 🏠");
  assert.equal(findIpMapping("1.1.1.1", rules), "🇨🇭 🏢");
  assert.equal(findIpMapping("4.4.4.4", rules), "a=b");
  assert.equal(findIpMapping("2001:DB8:0:0:0:0:0:1", rules), "🧪 Lab");
  assert.equal(findIpMapping("203.0.113.42", rules), "🏢 Office");
  assert.equal(findIpMapping("203.0.113.99", rules), "⭐ Desk");
  assert.equal(findIpMapping("8.8.8.8", rules), undefined);
});

test("findIpMapping prefers more specific CIDR prefixes and later duplicate entries", () => {
  const { parseIpMappings, findIpMapping } = loadIpMappings();
  const rules = parseIpMappings("10.0.0.0/8=A, 10.1.0.0/16=B, 10.1.2.3=First, 10.1.2.3=Second, 10.0.0.0/8=C");

  assert.equal(findIpMapping("10.2.0.1", rules), "C");
  assert.equal(findIpMapping("10.1.9.9", rules), "B");
  assert.equal(findIpMapping("10.1.2.3", rules), "Second");
});

test("parseIpMappings handles IPv6 CIDR, embedded IPv4, zone IDs, and rejects out-of-range prefixes", () => {
  const { parseIpMappings, findIpMapping } = loadIpMappings();
  const rules = parseIpMappings(
    "2001:db8:abcd::/48=🏢 v6 Office, ::ffff:192.0.2.1=🌉 Mapped, 1.2.3.4/33=bad4, 2001:db8::/129=bad6, 1.2.3.4/abc=badstr",
  );

  assert.equal(rules.length, 2);
  assert.equal(findIpMapping("2001:db8:abcd:0012::5%en0", rules), "🏢 v6 Office");
  assert.equal(findIpMapping("::ffff:192.0.2.1", rules), "🌉 Mapped");
  assert.equal(findIpMapping("1.2.3.4", rules), undefined);
});

test("menubar uses mapped label in bar while preserving real IP in menu and tooltip", () => {
  const { tree, Item } = loadMenubar({
    preferences: {
      preferredSource: "getIPFromIPCheck4",
      labelStyle: "flagAndIp",
      compactIPv6: false,
      refreshEvery: "10",
      ipMappings: "2.2.2.2=🇨🇭 🏠, 1.1.1.1=🇨🇭 🏢",
    },
    data: {
      sourceId: "getIPFromIPCheck4",
      sourceLabel: "IPCheck.ing IPv4",
      checkedAt: 1_700_000_000_000,
      ip: "2.2.2.2",
      countryCode: "CH",
    },
  });

  assert.equal(tree.props.icon, undefined);
  assert.equal(tree.props.title, "🇨🇭 🏠");
  assert.equal(tree.props.tooltip, "🇨🇭 🏠 · 2.2.2.2");

  const items = findItems(tree, Item);
  assert.equal(items[0].title, "2.2.2.2");
  assert.equal(items[0].subtitle, "🇨🇭 🏠 · 🇨🇭 Switzerland");
});

test("menubar keeps default icon and label format when IP has no mapping", () => {
  const { tree, Item } = loadMenubar({
    preferences: {
      preferredSource: "getIPFromIPCheck4",
      labelStyle: "flagAndIp",
      compactIPv6: false,
      refreshEvery: "10",
      ipMappings: "2.2.2.2=🇨🇭 🏠",
    },
    data: {
      sourceId: "getIPFromIPCheck4",
      sourceLabel: "IPCheck.ing IPv4",
      checkedAt: 1_700_000_000_000,
      ip: "1.1.1.1",
      countryCode: "US",
    },
  });

  assert.equal(tree.props.icon, "globe-icon");
  assert.equal(tree.props.title, "🇺🇸 1.1.1.1");
  assert.equal(tree.props.tooltip, "Your external IP");

  const items = findItems(tree, Item);
  assert.equal(items[0].title, "1.1.1.1");
  assert.equal(items[0].subtitle, "🇺🇸 United States");
});

test("menubar still shows WifiDisabled icon on error without IP", () => {
  const { tree, Item } = loadMenubar({
    preferences: {
      preferredSource: "getIPFromIPCheck4",
      labelStyle: "flagAndIp",
      compactIPv6: false,
      refreshEvery: "10",
      ipMappings: "2.2.2.2=🇨🇭 🏠",
    },
    data: {
      sourceId: "getIPFromIPCheck4",
      sourceLabel: "IPCheck.ing IPv4",
      checkedAt: 0,
      error: "Network error",
    },
  });

  assert.equal(tree.props.icon, "wifi-disabled-icon");
  assert.equal(tree.props.title, undefined);
});
