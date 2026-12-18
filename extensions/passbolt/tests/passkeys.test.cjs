const assert = require("node:assert/strict");
const { test, before } = require("node:test");
const pgp = require("openpgp");
const load = require("./load-typescript.cjs");
const base = "https://vault.example.org/subpath";
const { PassboltClient } = load("src/lib/passbolt.ts", {
  "@raycast/api": { getPreferenceValues: () => ({ passboltUrl: base }) },
});
const { filterResources } = load("src/utils/resources.ts");
const { partitionResourcesByWebsite } = load("src/utils/website.ts");
const { isPasskeyType, passkeyInfo } = load("src/utils/passkeys.ts");
const { resourceTypeSupportsTotp, parseTotpConfiguration } = load("src/utils/totp.ts");
const type = { id: "abc", slug: "v5-passkey" };
const metadata = {
  object_type: "PASSBOLT_RESOURCE_METADATA",
  resource_type_id: type.id,
  name: "",
  username: "Ada",
  description: "Team",
  uris: ["https://login.example.com/", "https://unrelated.test/"],
  passkey: { rp_id: "example.com", prf_support: true, credential_id: "a".repeat(22), user_handle: "YWJj" },
  icon: { type: "keepass-icon-set", value: 1 },
};
let user, shared, personal, sharedRow, envelope;
async function encrypt(obj, key) {
  return pgp.encrypt({
    message: await pgp.createMessage({ text: JSON.stringify(obj) }),
    encryptionKeys: key.toPublic(),
    signingKeys: user,
  });
}
before(async () => {
  const generate = async () =>
    (await pgp.generateKey({ type: "ecc", curve: "curve25519", userIDs: [{ name: "Test" }], format: "object" }))
      .privateKey;
  user = await generate();
  shared = await generate();
  personal = {
    id: "one",
    modified: "2026-10-01",
    resource_type_id: type.id,
    permission: { type: 15 },
    metadata_key_type: "user_key",
    metadata_key_id: null,
    metadata: await encrypt(metadata, user),
  };
  sharedRow = {
    ...personal,
    id: "two",
    metadata_key_type: "shared_key",
    metadata_key_id: "team",
    metadata: await encrypt(metadata, shared),
  };
  envelope = await encrypt(
    {
      object_type: "PASSBOLT_METADATA_PRIVATE_KEY",
      domain: base,
      armored_key: shared.armor(),
      fingerprint: shared.getFingerprint(),
    },
    user,
  );
});

function fixture(rows) {
  const client = new PassboltClient();
  client.getPrivateKey = async () => user;
  client.authenticate = async () => {};
  const requests = [];
  client.request = async (path, options = {}) => {
    requests.push({ path, ...options });
    let body;
    if (path === "/resource-types.json") body = [type, { id: "literal", slug: "password-string" }];
    else if (path.startsWith("/resources.json?")) body = rows;
    else if (path === "/users/me.json") body = { id: "me" };
    else if (path.startsWith("/metadata/keys.json"))
      body = [
        {
          id: "team",
          fingerprint: shared.getFingerprint(),
          metadata_private_keys: [{ user_id: "me", data: envelope }],
        },
      ];
    else if (options.method === "PUT") body = { id: rows[0].id };
    else if (path.startsWith("/favorites/")) body = {};
    else throw new Error("Unexpected request");
    return Response.json({ body });
  };
  return { client, requests };
}

test("search projects display fields only, including unnamed and shared passkeys, before the first snapshot", async () => {
  const { client, requests } = fixture([
    { ...personal, secrets: [{ data: "do-not-return" }] },
    sharedRow,
    { id: "other", name: "Password" },
  ]);
  const snapshots = [];
  const { body } = await client.searchResources("ada example.com", {
    onProgress: ({ items }) => snapshots.push(items),
  });
  assert.equal(body.length, 2);
  assert.ok(snapshots.length);
  for (const items of [...snapshots, body])
    for (const row of items.filter((r) => r.id !== "other")) {
      assert.deepEqual(row.passkey, { domain: "example.com", prfSupport: true });
      assert.equal(row.name, "");
      assert.doesNotMatch(JSON.stringify(row), /user_handle|credential_id|PGP MESSAGE|do-not-return/);
      await assert.rejects(client.readPassword(row), /No password/);
    }
  assert.equal(filterResources(body, "passkey team unrelated.test").length, 2);
  assert.equal(filterResources(body, metadata.passkey.credential_id).length, 0);
  assert.ok(requests.every((r) => !r.path.includes("secret")));
});

test("bad metadata stays a passkey, including mixed-case UUIDs, and never enables password access", async () => {
  const { client, requests } = fixture([{ ...personal, resource_type_id: "ABC", metadata: "bad" }]);
  const {
    body: [row],
  } = await client.searchResources("");
  assert.ok(row.passkey && row.metadata_error);
  await assert.rejects(client.readPassword(row));
  await assert.rejects(client.decryptPasswordData("bad", "ABC"), /Passkeys/);
  assert.ok(requests.every((r) => !r.path.includes("secret")));
});

test("website hints require HTTPS and RP boundaries even when the URI, alias or tab title matches", () => {
  function matches(domain, site) {
    const row = { passkey: { domain }, name: "Oracle", uri: site };
    return partitionResourcesByWebsite([row], site, "Oracle").matching.length === 1;
  }
  for (const url of ["https://example.com", "https://login.example.com:8443/path"])
    assert.ok(matches("example.com", url));
  for (const url of [
    "https://fakeexample.com",
    "https://example.com.evil.test",
    "http://example.com",
    "https://a@example.com",
    "https://example.com.",
    "javascript:alert(1)",
    "https://example.com\\@other.test",
  ])
    assert.ok(!matches("example.com", url), url);
  assert.ok(!matches("login.example.com", "https://mail.example.com"));
  assert.ok(!matches("github.io", "https://someone.github.io"));
  assert.ok(!matches("oracle.com", "https://oraclecloud.com"));
  assert.ok(!matches(undefined, "https://oracle.com"));
  assert.ok(matches("localhost", "http://localhost:3000"));
  assert.equal(passkeyInfo({ rp_id: "127.0.0.1" }).domain, undefined);
  assert.equal(passkeyInfo({ rp_id: "example.com", prf_support: false }).prfSupport, false);
  assert.equal(
    partitionResourcesByWebsite([{ uri: "https://mail.example.com" }], "https://login.example.com").matching.length,
    1,
  );
});

test("Authenticator skips passkey slugs and schemas before requesting any secrets", async () => {
  const custom = { slug: "custom", definition: JSON.stringify({ secret: { properties: { passkey: {}, totp: {} } } }) };
  assert.ok(isPasskeyType(custom));
  assert.equal(resourceTypeSupportsTotp(custom), false);
  assert.equal(parseTotpConfiguration(JSON.stringify({ passkey: {}, totp: "JBSWY3DPEHPK3PXP" })), undefined);
  const { client, requests } = fixture([personal, { ...sharedRow, resource_type_id: "ABC" }]);
  const result = await client.getTotpResources();
  assert.equal(result.candidates, 0);
  assert.ok(requests.every((r) => !r.path.includes("secret")));
});

test("password-string retains literal JSON but rejects a passkey payload", async () => {
  const { client } = fixture([]);
  const literal = '{"password":"literal"}';
  client.decryptSecretData = async () => literal;
  assert.equal((await client.decryptPasswordData("", "literal")).password, literal);
  client.decryptSecretData = async () =>
    JSON.stringify({ resource_type_slug: "v5-passkey", passkey: { private_key: "hidden" }, password: "unexpected" });
  for (const id of ["literal", undefined]) await assert.rejects(client.decryptPasswordData("", id), /Passkeys/);
});

const edit = { name: "New name", description: "Updated", uris: ["https://example.com/signin"] };
test("an edit preserves immutable metadata and key recipient, signs the result and omits secrets", async () => {
  for (const [row, key] of [
    [personal, user],
    [sharedRow, shared],
  ]) {
    const { client, requests } = fixture([row]);
    const {
      body: [item],
    } = await client.searchResources("");
    await client.updatePasskey(item, { ...edit, username: "tamper", passkey: null });
    const write = requests.at(-1);
    assert.equal(write.method, "PUT");
    assert.equal(write.path, `/resources/${row.id}.json`);
    const data = JSON.parse(write.body);
    assert.deepEqual(Object.keys(data).sort(), [
      "metadata",
      "metadata_key_id",
      "metadata_key_type",
      "resource_type_id",
    ]);
    assert.equal(data.metadata_key_id, row.metadata_key_id);
    const { data: decoded } = await pgp.decrypt({
      message: await pgp.readMessage({ armoredMessage: data.metadata }),
      decryptionKeys: key,
      verificationKeys: user.toPublic(),
      expectSigned: true,
    });
    assert.deepEqual(JSON.parse(decoded), { ...metadata, ...edit });
    assert.ok(requests.every((r) => !r.path.includes("secret")));
  }
});

test("no write on stale, read-only or unsafe edits", async () => {
  const rows = [personal];
  const { client, requests } = fixture(rows);
  const {
    body: [item],
  } = await client.searchResources("");
  await assert.rejects(client.updatePasskey(item, { ...edit, uris: ["https://evil.example.org"] }));
  for (const change of [
    { metadata: await encrypt({ ...metadata, name: "Another edit" }, user) },
    { metadata_key_id: "another-recipient" },
    { modified: "changed" },
    { permission: { type: 1 } },
    { deleted: true },
    { resource_type_id: "literal" },
  ]) {
    rows[0] = { ...personal, ...change };
    await assert.rejects(client.updatePasskey(item, edit));
  }
  assert.ok(requests.every((r) => !r.method));
});

test("favorites use resource ID to add and favorite ID to remove", async () => {
  const { client, requests } = fixture([]);
  await client.toggleFavorite(personal);
  await client.toggleFavorite({ ...personal, favorite: { id: "star" } });
  assert.deepEqual(requests, [
    { path: "/favorites/resource/one.json", method: "POST" },
    { path: "/favorites/star.json", method: "DELETE" },
  ]);
});

test("unknown encrypted types are checked for passkey metadata before TOTP lookups", async () => {
  const { client, requests } = fixture([{ ...personal, resource_type_id: "unlisted" }]);
  assert.equal((await client.getTotpResources()).candidates, 0);
  const {
    body: [row],
  } = await client.searchResources("");
  assert.equal(row.passkey.domain, "example.com");
  await assert.rejects(client.readPassword(row));
  assert.ok(requests.every((r) => !r.path.includes("secret")));
});

test("schema outage still allows metadata search but blocks speculative TOTP reads", async () => {
  const { client, requests } = fixture([personal]);
  client.getResourceTypes = async () => {
    throw new Error("offline");
  };
  const {
    body: [row],
  } = await client.searchResources("");
  assert.equal(row.passkey.domain, "example.com");
  await assert.rejects(client.getTotpResources(), /offline/);
  assert.ok(requests.every((r) => !r.path.includes("secret")));
});

test("a passkey-only vault MFA challenge never submits a TOTP", async () => {
  const { client, requests } = fixture([]);
  client.totpSecret = "JBSWY3DPEHPK3PXP";
  await assert.rejects(client.verifyMfa(["webauthn"]), /Passkey MFA/);
  assert.equal(requests.length, 0);
});

test("nullable passkey fields do not reclassify passwords or unlock malformed passkeys", async () => {
  const encrypted = await encrypt({ ...metadata, name: "Login", passkey: null }, user);
  const { client } = fixture([
    { ...personal, metadata: encrypted, resource_type_id: "literal" },
    { ...personal, id: "two", metadata: encrypted },
  ]);
  const {
    body: [password, broken],
  } = await client.searchResources("");
  assert.equal(password.passkey, undefined);
  assert.equal(password.name, "Login");
  assert.ok(broken.passkey && broken.metadata_error);
  await assert.rejects(client.readPassword(broken));
});

test("incomplete or custom passkeys stay readable but cannot be edited", async () => {
  for (const username of [null, undefined, 123]) {
    const { client } = fixture([{ ...personal, metadata: await encrypt({ ...metadata, username }, user) }]);
    const {
      body: [row],
    } = await client.searchResources("");
    assert.equal(row.passkey.domain, "example.com");
    assert.ok(!row.canEditPasskey);
    await assert.rejects(client.updatePasskey(row, edit));
  }
  const { client } = fixture([personal]);
  client.getResourceTypes = async () => [
    { id: type.id, slug: "custom", definition: { secret: { properties: { passkey: {} } } } },
  ];
  const {
    body: [row],
  } = await client.searchResources("");
  assert.ok(row.passkey && !row.canEditPasskey);
  await assert.rejects(client.updatePasskey(row, edit));
});

test("edits handle UUID case changes and revalidate the shared key before writing", async () => {
  const rows = [sharedRow];
  const { client, requests } = fixture(rows);
  const {
    body: [item],
  } = await client.searchResources("");
  rows[0] = { ...sharedRow, id: "TWO", resource_type_id: "ABC", metadata_key_id: "TEAM" };
  await client.updatePasskey(item, { ...edit, name: "" });
  assert.equal(requests.filter((r) => r.path.startsWith("/metadata/keys.json")).length, 2);
  assert.equal(requests.at(-1).method, "PUT");
});

test("Passbolt's own site and HTTP localhost subdomains are excluded from suggestions and edits", () => {
  const { validatePasskeyEdit, vaultUrl } = load("src/utils/passkeys.ts");
  const vault = vaultUrl("https://vault.example.com/team");
  assert.equal(passkeyInfo({ rp_id: "Example.COM" }).domain, "example.com");
  for (const [site, domain] of [
    ["https://vault.example.com/login", "example.com"],
    ["http://app.localhost:3000", "app.localhost"],
  ]) {
    const row = { passkey: { domain }, uri: site };
    assert.equal(partitionResourcesByWebsite([row], site, undefined, vault).matching.length, 0);
    assert.throws(() => validatePasskeyEdit({ ...edit, uris: [site] }, domain, vault));
  }
});

test("Manage Passkeys skips unrelated known types and filters unknown rows before displaying partial results", async () => {
  const { client } = fixture([
    personal,
    { ...personal, id: "password", resource_type_id: "literal" },
    { id: "legacy", name: "Legacy" },
    { ...personal, id: "unknown", resource_type_id: "unknown" },
  ]);
  const decrypted = [];
  const decrypt = client.metadataDecryptor.decryptResource.bind(client.metadataDecryptor);
  client.metadataDecryptor.decryptResource = (row, signal) => {
    decrypted.push(row.id);
    return decrypt(row, signal);
  };
  const snapshots = [];
  const { body } = await client.searchResources("", {
    passkeysOnly: true,
    onProgress: ({ items }) => snapshots.push(items),
  });
  assert.ok(!decrypted.includes("password"));
  assert.deepEqual(
    body.map((r) => r.id),
    ["one", "unknown"],
  );
  assert.ok(snapshots.length && snapshots.every((items) => items.every((row) => row.passkey)));
});
