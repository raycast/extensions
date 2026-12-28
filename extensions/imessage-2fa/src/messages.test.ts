import { showFailureToast } from "@raycast/utils";
import { FullDiskAccessView } from "./components/FullDiskAccessView";
import { createMessagePoller, messageResults } from "./messages";

jest.mock("@raycast/api", () => ({}), { virtual: true });
jest.mock("@raycast/utils", () => ({ showFailureToast: jest.fn() }));
jest.mock("./components/FullDiskAccessView", () => ({ FullDiskAccessView: () => null }));

const row = {
  guid: "a",
  message_date: "2026-01-01 10:00:00",
  sender: "Example",
  text: "Code: 123456",
  attributed_body: null,
};

test("idle checks do not publish, but new, edited and expired messages do", async () => {
  let rows: (typeof row)[] = [];
  const publish = jest.fn();
  const reader = createMessagePoller(async () => rows.map((r) => ({ ...r })), publish, "code");
  await reader.refresh();
  rows = [{ ...row, text: "no code here" }];
  await reader.refresh();
  expect(publish).not.toHaveBeenCalled();
  rows = [row];
  await reader.refresh();
  for (let i = 0; i < 12; i++) await reader.refresh();
  expect(publish).toHaveBeenCalledTimes(1);
  rows = [{ ...row, text: "Code: 234567" }];
  await reader.refresh();
  expect(publish).toHaveBeenLastCalledWith({ denied: false, data: [expect.objectContaining({ text: rows[0].text })] });
  rows = [];
  await reader.refresh();
  expect(publish).toHaveBeenCalledTimes(3);
  expect(publish).toHaveBeenLastCalledWith({ denied: false, data: [] });
});

test("ticks never overlap a pending query, and a stopped command ignores late results", async () => {
  let finish!: (value: (typeof row)[]) => void;
  const read = jest.fn(
    (signal: AbortSignal) =>
      new Promise<(typeof row)[]>((resolve) => {
        expect(signal.aborted).toBe(false);
        finish = resolve;
      })
  );
  const publish = jest.fn();
  const reader = createMessagePoller(read, publish, "code");
  const first = reader.refresh();
  await reader.refresh();
  await reader.refresh();
  expect(read).toHaveBeenCalledTimes(1);
  finish([row]);
  await first;
  const second = reader.refresh();
  reader.stop();
  expect(read.mock.calls[1][0].aborted).toBe(true);
  finish([]);
  await second;
  await reader.refresh();
  expect(read).toHaveBeenCalledTimes(2);
  expect(publish).toHaveBeenCalledTimes(1);
});

test("busy databases retry quietly and permission changes only publish once", async () => {
  const read = jest
    .fn()
    .mockResolvedValueOnce([row])
    .mockRejectedValueOnce(new Error("database is locked (5)"))
    .mockRejectedValueOnce(new Error("authorization denied"))
    .mockRejectedValueOnce(new Error("unable to open database file"))
    .mockResolvedValue([]);
  const publish = jest.fn();
  const reader = createMessagePoller(read, publish, "code");
  await reader.refresh();
  await reader.refresh();
  expect(publish).toHaveBeenCalledTimes(1);
  await reader.refresh();
  await reader.refresh();
  expect(publish).toHaveBeenCalledTimes(2);
  expect(publish).toHaveBeenLastCalledWith({ data: [], denied: true });
  await reader.refresh();
  expect(publish).toHaveBeenLastCalledWith({ data: [], denied: false });
  expect(showFailureToast).not.toHaveBeenCalled();
});

test.each(["EPERM", "EACCES"])("shows Full Disk Access on %s and clears it after recovery", async (code) => {
  const read = jest.fn().mockRejectedValueOnce(Object.assign(new Error(), { code })).mockResolvedValue([row]);
  const publish = jest.fn();
  const reader = createMessagePoller(read, publish, "code");
  await reader.refresh();
  const denied = messageResults(publish.mock.calls[0][0]);
  expect(denied.permissionView?.type).toBe(FullDiskAccessView);
  expect(denied.data).toEqual([]);

  await reader.refresh();
  const recovered = messageResults(publish.mock.calls[1][0]);
  expect(recovered.permissionView).toBeUndefined();
  expect(recovered.data).toHaveLength(1);
});

test("unexpected failures do not repeat toasts or expose message contents", async () => {
  const publish = jest.fn();
  const read = jest.fn().mockRejectedValue(new Error(row.text));
  const reader = createMessagePoller(read, publish, "code");
  await reader.refresh();
  await reader.refresh();
  expect(showFailureToast).toHaveBeenCalledTimes(1);
  expect(String((showFailureToast as jest.Mock).mock.calls[0][0])).not.toContain(row.text);
  expect(publish).not.toHaveBeenCalled();
});
