import { FOLDER_OPTIONS } from "~/constants/general";
import { FieldType, Item, ItemType, Reprompt, UriMatch } from "~/types/vault";
import { DisplayableError } from "~/utils/errors";
import { applyEditItemValues, assertUnchangedSince, toEditItemValues, withCurrentOption } from "./editItemValues";

const baseItem: Item = {
  object: "item",
  id: "item-1",
  organizationId: null,
  folderId: null,
  type: ItemType.NOTE,
  reprompt: Reprompt.NO,
  name: "Item",
  notes: null,
  favorite: false,
  collectionIds: [],
  revisionDate: "2026-01-01T00:00:00.000Z",
  creationDate: "2026-01-01T00:00:00.000Z",
  deletedDate: null,
};

const loginItem: Item = {
  ...baseItem,
  type: ItemType.LOGIN,
  name: "GitHub",
  login: {
    username: "octocat",
    password: "old-password",
    totp: "JBSWY3DPEHPK3PXP",
    passwordRevisionDate: null,
    uris: [{ match: UriMatch.EXACT, uri: "https://github.com" }],
    fido2Credentials: [{ credentialId: "passkey-1" } as never],
  },
  passwordHistory: [{ lastUsedDate: "2025-01-01", password: "older" }],
  fields: [
    { name: "Recovery", value: "abc", type: FieldType.HIDDEN, linkedId: null },
    { name: "Enabled", value: "true", type: FieldType.BOOLEAN, linkedId: null },
    { name: "Linked", value: "", type: FieldType.LINKED, linkedId: 100 },
  ],
};

describe("toEditItemValues", () => {
  it("flattens common, login and custom field values", () => {
    const values = toEditItemValues(loginItem);

    expect(values).toMatchObject({
      name: "GitHub",
      folderId: FOLDER_OPTIONS.NO_FOLDER,
      favorite: false,
      reprompt: false,
      "login.username": "octocat",
      "login.password": "old-password",
      "login.totp": "JBSWY3DPEHPK3PXP",
      "login.uris": "https://github.com",
      "field.0": "abc",
      "field.1": true,
    });
  });
});

describe("applyEditItemValues", () => {
  it("updates edited login fields and keeps everything the form does not show", () => {
    const values = {
      ...toEditItemValues(loginItem),
      name: "  GitHub Work ",
      "login.password": "new-password",
      "login.uris": "https://github.com\n\nhttps://gist.github.com ",
      "field.0": "xyz",
      "field.1": false,
      favorite: true,
      reprompt: true,
    };

    const updated = applyEditItemValues(loginItem, values);

    expect(updated.name).toBe("GitHub Work");
    expect(updated.login?.password).toBe("new-password");
    expect(updated.login?.uris).toEqual([
      { match: UriMatch.EXACT, uri: "https://github.com" },
      { match: null, uri: "https://gist.github.com" },
    ]);
    expect(updated.login?.fido2Credentials).toEqual(loginItem.login?.fido2Credentials);
    expect(updated.passwordHistory).toEqual(loginItem.passwordHistory);
    expect(updated.fields?.map((field) => field.value)).toEqual(["xyz", "false", ""]);
    expect(updated.fields?.[2]).toBe(loginItem.fields?.[2]);
    expect(updated.favorite).toBe(true);
    expect(updated.reprompt).toBe(Reprompt.REQUIRED);
  });

  it("stores cleared fields as null", () => {
    const values = { ...toEditItemValues(loginItem), "login.username": "", "login.totp": "", notes: "" };

    const updated = applyEditItemValues(loginItem, values);

    expect(updated.login?.username).toBeNull();
    expect(updated.login?.totp).toBeNull();
    expect(updated.notes).toBeNull();
  });

  it("edits card fields", () => {
    const card: Item = {
      ...baseItem,
      type: ItemType.CARD,
      card: { cardholderName: "Jane", brand: "Visa", number: "4111", expMonth: "1", expYear: "2027", code: "123" },
    };
    const values = { ...toEditItemValues(card), "card.expMonth": "12", "card.code": "999" };

    const updated = applyEditItemValues(card, values);

    expect(updated.card).toEqual({ ...card.card, expMonth: "12", code: "999" });
  });

  it("edits identity fields and moves the item to a folder", () => {
    const identity: Item = {
      ...baseItem,
      type: ItemType.IDENTITY,
      identity: { firstName: "Jane" } as Item["identity"],
    };
    const values = { ...toEditItemValues(identity), "identity.lastName": "Doe", folderId: "folder-1" };

    const updated = applyEditItemValues(identity, values);

    expect(updated.identity).toMatchObject({ firstName: "Jane", lastName: "Doe" });
    expect(updated.folderId).toBe("folder-1");
  });

  it("only touches common fields for secure notes and SSH keys", () => {
    const sshKey: Item = {
      ...baseItem,
      type: ItemType.SSH_KEY,
      sshKey: { privateKey: "private", publicKey: "public", keyFingerprint: "fp" },
    };
    const values = { ...toEditItemValues(sshKey), notes: "server key" };

    const updated = applyEditItemValues(sshKey, values);

    expect(updated.sshKey).toBe(sshKey.sshKey);
    expect(updated.notes).toBe("server key");
    expect(updated.login).toBeUndefined();
  });

  it("keeps empty custom fields and URI entries without a value untouched", () => {
    const item: Item = {
      ...loginItem,
      login: { ...loginItem.login!, uris: [...loginItem.login!.uris!, { match: null, uri: null }] },
      fields: [{ name: "Empty", value: null as unknown as string, type: FieldType.TEXT, linkedId: null }],
    };

    const updated = applyEditItemValues(item, toEditItemValues(item));

    expect(updated.fields?.[0]?.value).toBeNull();
    expect(updated.login?.uris).toEqual(item.login?.uris);
  });

  it("keeps the match setting of each repeated URI", () => {
    const uris = [
      { match: UriMatch.EXACT, uri: "https://example.com" },
      { match: UriMatch.HOST, uri: "https://example.com" },
    ];
    const item: Item = { ...loginItem, login: { ...loginItem.login!, uris } };

    const updated = applyEditItemValues(item, { ...toEditItemValues(item), notes: "unrelated change" });

    expect(updated.login?.uris).toEqual(uris);
  });
});

describe("withCurrentOption", () => {
  it("adds a stored value that is not a preset option", () => {
    expect(withCurrentOption(["1", "2"], "06")).toEqual(["06", "1", "2"]);
    expect(withCurrentOption(["1", "2"], "2")).toEqual(["1", "2"]);
    expect(withCurrentOption(["1", "2"], "")).toEqual(["1", "2"]);
  });
});

describe("assertUnchangedSince", () => {
  it("rejects an item that was changed after the form was opened", () => {
    expect(() => assertUnchangedSince(loginItem, loginItem)).not.toThrow();
    expect(() => assertUnchangedSince(loginItem, { ...loginItem, revisionDate: "2026-02-01T00:00:00.000Z" })).toThrow(
      DisplayableError
    );
  });
});
