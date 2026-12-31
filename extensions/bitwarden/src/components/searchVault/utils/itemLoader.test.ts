import { ItemType, Reprompt } from "~/types/vault";
import { getMockItem } from "~/utils/testing/mocks";
import { prepareItemsForCache } from "./caching";
import { createItemLoader } from "./itemLoader";
import { availableInPreview, buildFieldSections, resolvePendingField } from "./buildFieldSections";

function fixture() {
  const item = getMockItem({
    itemType: ItemType.LOGIN,
    sensitiveValue: "true",
    overrideProps: { reprompt: Reprompt.NO },
  });
  const cached = prepareItemsForCache([item])[0]!;
  const cli = {
    listItems: jest.fn().mockResolvedValue({ result: [item] }),
    getItem: jest.fn().mockResolvedValue({ result: item }),
  };
  const loader = createItemLoader(cli, [cached]);
  return { cli, item, cached, loader };
}

describe("Opening a vault entry", () => {
  it("shares the in-flight vault request and its result with pushed screens and early copy actions", async () => {
    const { cli, item, cached, loader } = fixture();
    const batch = loader.loadAll();
    const detail = loader.resolve(cached);
    const copy = loader.resolve(cached);
    await batch;
    expect(await detail).toBe(item);
    expect(await copy).toBe(item);
    expect(await loader.resolve(cached)).toBe(item);
    expect(cli.listItems).toHaveBeenCalledTimes(1);
    expect(cli.getItem).not.toHaveBeenCalled();
  });

  it("uses a live item immediately without a CLI call", async () => {
    const { cli, item, loader } = fixture();
    expect(loader.isCached(item)).toBe(false);
    expect(await loader.resolve(item)).toBe(item);
    expect(cli.listItems).not.toHaveBeenCalled();
    expect(cli.getItem).not.toHaveBeenCalled();
  });

  it("deduplicates fallback requests when a vault refresh failed", async () => {
    const { cli, item, cached, loader } = fixture();
    cli.listItems.mockResolvedValueOnce({ error: new Error("Offline") });
    await expect(loader.loadAll()).rejects.toThrow("Offline");
    const results = await Promise.all([loader.resolve(cached), loader.resolve(cached)]);
    expect(results).toEqual([item, item]);
    expect(cli.getItem).toHaveBeenCalledTimes(1);
  });

  it("rejects a different item returned by the fallback during sync", async () => {
    const { cli, item, cached, loader } = fixture();
    cli.getItem.mockResolvedValueOnce({ result: { ...item, id: "another" } });
    await expect(loader.resolve(cached)).rejects.toThrow("unavailable");
    expect(cli.getItem).toHaveBeenCalledWith(cached.id);
  });

  it("allows retry after a failed single request", async () => {
    const { cli, item, cached, loader } = fixture();
    cli.getItem.mockResolvedValueOnce({ error: new Error("Unavailable") });
    await expect(loader.resolve(cached)).rejects.toThrow("Unavailable");
    expect(await loader.resolve(cached)).toBe(item);
  });

  it.each([{ deletedDate: "2026-01-01" }, { id: "different" }, { reprompt: Reprompt.REQUIRED }])(
    "rejects unavailable or newly protected items (%o)",
    async (change) => {
      const { cli, item, cached, loader } = fixture();
      cli.listItems.mockResolvedValueOnce({ result: [{ ...item, ...change }] });
      await loader.loadAll();
      await expect(loader.resolve(cached)).rejects.toThrow();
      expect(cli.getItem).not.toHaveBeenCalled();
    }
  );

  it("does not reuse a removed item after a refresh", async () => {
    const { cli, cached, loader } = fixture();
    await loader.loadAll();
    cli.listItems.mockResolvedValueOnce({ result: [] });
    await loader.loadAll();
    await expect(loader.resolve(cached)).rejects.toThrow("unavailable");
  });
});

describe("Pending fields", () => {
  it("shows only retained login fields and resolves password and boolean copies from live data", () => {
    const { item, cached } = fixture();
    const fields = buildFieldSections(cached).flatMap((section) => section.fields);
    expect(fields.filter(availableInPreview).map((field) => field.id)).toEqual(["login.username", "login.uri.0"]);
    const password = fields.find((field) => field.id === "login.password")!;
    expect(resolvePendingField(cached, item, password)).toBe(item.login!.password);
    const boolean = fields.find((field) => field.id.startsWith("custom.2."))!;
    expect(resolvePendingField(cached, item, boolean)).toBe("Yes");
    expect(() => resolvePendingField(cached, { ...item, revisionDate: "new" }, password)).toThrow("changed");
    expect(() => resolvePendingField(cached, { ...item, login: undefined }, password)).toThrow("unavailable");
  });

  it.each([ItemType.IDENTITY, ItemType.NOTE, ItemType.CARD, ItemType.SSH_KEY])(
    "never displays transformed or hidden values from a cached item of type %i",
    (itemType) => {
      const item = getMockItem({ itemType });
      if (itemType === ItemType.SSH_KEY) {
        item.sshKey = { publicKey: "public", privateKey: "private", keyFingerprint: "fingerprint" };
      }
      const fields = buildFieldSections(prepareItemsForCache([item])[0]!).flatMap((section) => section.fields);
      const ids = fields.filter(availableInPreview).map((f) => f.id);
      if (itemType === ItemType.CARD) expect(ids).toEqual(["card.brand"]);
      else if (itemType === ItemType.SSH_KEY) expect(ids).toEqual(["ssh.publicKey", "ssh.fingerprint"]);
      else expect(ids).toEqual([]);
    }
  );
});
