import { prepareItemsForCache } from "~/components/searchVault/utils/caching";
import { hasPasskey, hasTotp } from "~/components/searchVault/utils/itemIndicators";
import { Item, ItemType } from "~/types/vault";
import { getMockItem } from "~/utils/testing/mocks";

const SECRET = "PASSKEY-PRIVATE-MATERIAL";

const passkey = {
  credentialId: SECRET,
  keyType: "public-key",
  keyAlgorithm: "ECDSA",
  keyCurve: "P-256",
  keyValue: SECRET,
  rpId: "github.com",
  userHandle: SECRET,
  userName: "octocat",
  counter: "0",
  rpName: "GitHub",
  userDisplayName: "Octocat",
  discoverable: "true",
  creationDate: "2026-01-01T00:00:00.000Z",
};

function loginWith(login: Partial<NonNullable<Item["login"]>>): Item {
  const item = getMockItem({ itemType: ItemType.LOGIN });
  return { ...item, login: { ...item.login!, totp: null, fido2Credentials: undefined, ...login } };
}

describe("item indicators", () => {
  it("detects TOTP and passkeys on login items", () => {
    expect(hasTotp(loginWith({ totp: "JBSWY3DPEHPK3PXP" }))).toBe(true);
    expect(hasTotp(loginWith({}))).toBe(false);
    expect(hasPasskey(loginWith({ fido2Credentials: [passkey] }))).toBe(true);
    expect(hasPasskey(loginWith({ fido2Credentials: [] }))).toBe(false);
  });

  it("keeps both indicators after caching without leaking passkey key material", () => {
    const cached = prepareItemsForCache([loginWith({ totp: "JBSWY3DPEHPK3PXP", fido2Credentials: [passkey] })])[0]!;

    expect(hasTotp(cached)).toBe(true);
    expect(hasPasskey(cached)).toBe(true);
    const serialized = JSON.stringify(cached);
    expect(serialized).not.toContain(SECRET);
    expect(serialized).not.toContain(passkey.userName);
    expect(serialized).not.toContain(passkey.rpName);
  });
});
