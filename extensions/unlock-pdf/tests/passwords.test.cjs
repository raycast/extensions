const assert = require("node:assert/strict");
const { test } = require("node:test");
const { loadTypescript } = require("./load-typescript.cjs");
const Icon = { Key: "key-16", Building: "building-16", Heart: "heart-16" };

function setup() {
  const items = { "unrelated-setting": "keep me" };
  const LocalStorage = {
    allItems: async () => ({ ...items }),
    setItem: async (key, value) => {
      items[key] = value;
    },
    removeItem: async (key) => {
      delete items[key];
    },
  };
  return { items, ...loadTypescript("src/lib/passwords.ts", { "@raycast/api": { Icon, LocalStorage } }) };
}

test("passwords persist, list, and remove without changing other extension storage", async () => {
  const store = setup();
  assert.deepEqual(await store.getPasswords(), []);
  const secret = "  Pä$$|||word 🗝  ";
  await store.addPassword("  Bank statements  ", secret);
  await store.addPassword("Invoices", "another secret");
  const entries = await store.getPasswords();
  assert.equal(entries.length, 2);
  const entry = entries.find((item) => item.name === "Bank statements");
  assert.equal(entry.password, secret);
  await store.removePassword(entry.id);
  assert.deepEqual(
    (await store.getPasswords()).map((item) => item.name),
    ["Invoices"],
  );
  assert.equal(store.items["unrelated-setting"], "keep me");
});

test("duplicate passwords and names do not replace existing entries", async () => {
  const store = setup();
  await store.addPassword("Bank", "secret");
  await assert.rejects(store.addPassword("Other", "secret"), /already saved/);
  await assert.rejects(store.addPassword(" bank ", "different"), /name is already saved/);
  assert.equal((await store.getPasswords()).length, 1);
});

test("editing changes the name, password, and icon without creating a new entry", async () => {
  const store = setup();
  await store.addPassword("Bank", "old password", Icon.Building);
  const [original] = await store.getPasswords();
  await store.updatePassword(original.id, " Bank statements ", " new password ", "🦊");
  assert.deepEqual(await store.getPasswords(), [
    { ...original, name: "Bank statements", password: " new password ", icon: "🦊" },
  ]);
});

test("edits can keep their existing values and reject duplicates from other entries", async () => {
  const store = setup();
  await store.addPassword("Bank", "one");
  await store.addPassword("Work", "two");
  const initial = await store.getPasswords();
  const bank = initial.find((entry) => entry.name === "Bank");
  await store.updatePassword(bank.id, bank.name, bank.password, bank.icon);
  await assert.rejects(store.updatePassword(bank.id, "work", bank.password, bank.icon), /name is already saved/);
  await assert.rejects(store.updatePassword(bank.id, bank.name, "two", bank.icon), /already saved/);
  assert.deepEqual(await store.getPasswords(), initial);
});

test("editing a removed entry does not recreate it", async () => {
  const store = setup();
  await store.addPassword("Bank", "one");
  const [bank] = await store.getPasswords();
  await store.removePassword(bank.id);
  await assert.rejects(store.updatePassword(bank.id, "New name", "one", Icon.Key), /already been removed/);
  assert.deepEqual(await store.getPasswords(), []);
});

test("invalid input is rejected while significant spaces are preserved", async () => {
  const store = setup();
  await assert.rejects(store.addPassword(" ", "secret"), /name/);
  for (const password of ["", "first\nsecond", "first\rsecond", "null\0byte"]) {
    await assert.rejects(store.addPassword("Bank", password));
  }
  await store.addPassword("Spaces", "   ");
  assert.equal((await store.getPasswords())[0].password, "   ");
});

test("corrupt storage reports a safe error and is not overwritten", async () => {
  const store = setup();
  store.items["pdf-password:broken"] = '{"password":"private value"';
  await assert.rejects(store.getPasswords(), { message: "Could not read a saved password from storage" });
  await assert.rejects(store.addPassword("Bank", "new value"));
  assert.equal(Object.keys(store.items).length, 2);
});

test("storage write failures propagate without claiming to save", async () => {
  const library = loadTypescript("src/lib/passwords.ts", {
    "@raycast/api": {
      Icon,
      LocalStorage: {
        allItems: async () => ({}),
        setItem: async () => {
          throw new Error("Storage unavailable");
        },
      },
    },
  });
  await assert.rejects(library.addPassword("Bank", "secret"), /Storage unavailable/);
});

test("chosen icons and custom emojis persist alongside passwords", async () => {
  const store = setup();
  await store.addPassword("Bank", "one", Icon.Building);
  await store.addPassword("Family", "two", "  👨‍👩‍👧‍👦  ");
  const entries = await store.getPasswords();
  assert.equal(entries.find((entry) => entry.name === "Bank").icon, Icon.Building);
  assert.equal(entries.find((entry) => entry.name === "Family").icon, "👨‍👩‍👧‍👦");
});

test("existing passwords without icons use the default key", async () => {
  const store = setup();
  store.items["pdf-password:legacy"] = JSON.stringify({
    id: "legacy",
    name: "Bank",
    password: "secret",
    createdAt: "2026-11-25T00:00:00.000Z",
  });
  const [entry] = await store.getPasswords();
  assert.equal(entry.password, "secret");
  assert.equal(store.getPasswordIcon(entry.icon), Icon.Key);
  assert.equal(store.getPasswordIcon("invalid-icon"), Icon.Key);
});

test("emoji choices accept compound emojis and reject text, multiple emojis, and image URLs", async () => {
  const store = setup();
  for (const emoji of ["🦊", "👨‍👩‍👧‍👦", "👩🏽‍💻", "🇦🇪", "1️⃣", "❤️"]) {
    assert.equal(store.validateEmoji(emoji), undefined);
    assert.equal(store.getPasswordIcon(emoji), emoji);
  }
  for (const invalid of ["", "bank", "🏦🔑", "https://example.com/icon.png", "/tmp/icon.png"]) {
    assert.equal(store.validateEmoji(invalid), "Choose a single emoji");
    await assert.rejects(store.addPassword("Bank", "secret", invalid), /Choose an icon or a single emoji/);
  }
  assert.deepEqual(await store.getPasswords(), []);
});
