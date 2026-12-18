import { describe, expect, it } from "vitest";
import type { Step } from "./model";
import { describeStep, parseDataByte, parseWholeNumber, replaceStep, resolveDeviceId, stepItem } from "./forms";

const first = { id: "dev-1" };
const second = { id: "dev-2" };

describe("resolveDeviceId", () => {
  it("keeps the selected id when it is one of the devices", () => {
    expect(resolveDeviceId("dev-2", [first, second])).toBe("dev-2");
  });

  it("falls back to the first device when nothing is selected yet", () => {
    expect(resolveDeviceId("", [first, second])).toBe("dev-1");
  });

  it("falls back to the first device when the selected id is not in the list", () => {
    expect(resolveDeviceId("deleted-device", [first, second])).toBe("dev-1");
  });

  it("returns an empty id when there are no devices", () => {
    expect(resolveDeviceId("", [])).toBe("");
    expect(resolveDeviceId("dev-1", [])).toBe("");
  });
});

const locate: Step = { type: "raw", deviceId: "daw", hex: "F0 7F 7F 06 44 06 01 01 00 00 00 00 F7" };
const pause: Step = { type: "wait", ms: 50 };
const play: Step = { type: "transport", deviceId: "daw", action: "play" };

describe("describeStep", () => {
  it("summarises each kind of step on one line", () => {
    expect(describeStep(locate)).toBe("Raw F0 7F 7F 06 44 06 01 01 00 00 00 00 F7");
    expect(describeStep(pause)).toBe("Wait 50 ms");
    expect(describeStep(play)).toBe("Transport Play");
    expect(describeStep({ type: "message", deviceId: "d", message: { type: "cc", controller: 7, value: 100 } })).toBe(
      "CC 7 = 100",
    );
    expect(
      describeStep({
        type: "message",
        deviceId: "d",
        message: { type: "note", note: 60, velocity: 90, durationMs: 250 },
      }),
    ).toBe("Note 60 vel 90 for 250 ms");
    expect(describeStep({ type: "message", deviceId: "d", message: { type: "program", program: 5, bank: 2 } })).toBe(
      "Program 5 bank 2",
    );
  });
});

describe("stepItem", () => {
  const devices = [{ id: "daw", name: "Logic Pro" }];

  it("names the step's device so the row can show it as a pill", () => {
    expect(stepItem(locate, devices)).toEqual({
      kind: "raw",
      title: "Raw F0 7F 7F 06 44 06 01 01 00 00 00 00 F7",
      device: "Logic Pro",
    });
    expect(stepItem(play, devices)).toEqual({ kind: "transport", title: "Transport Play", device: "Logic Pro" });
  });

  it("gives a wait no device", () => {
    expect(stepItem(pause, devices)).toEqual({ kind: "wait", title: "Wait 50 ms" });
  });

  it("flags a step whose device has been deleted", () => {
    expect(stepItem(play, [])).toEqual({ kind: "transport", title: "Transport Play", device: "Missing device" });
  });
});

describe("replaceStep", () => {
  it("swaps the step at the index and keeps the rest in order", () => {
    const stop: Step = { type: "transport", deviceId: "daw", action: "stop" };
    expect(replaceStep([locate, pause, play], 2, stop)).toEqual([locate, pause, stop]);
  });

  it("leaves the input array untouched", () => {
    const steps = [locate, pause];
    replaceStep(steps, 0, play);
    expect(steps).toEqual([locate, pause]);
  });
});

describe("parseWholeNumber", () => {
  it("reads a plain whole number, ignoring surrounding spaces", () => {
    expect(parseWholeNumber(" 250 ", "Wait", 0)).toBe(250);
  });

  it.each(["", "  ", "1.5", "-1", "0x10", "1e2", "12ms"])("rejects %j", (raw) => {
    expect(() => parseWholeNumber(raw, "Wait", 0)).toThrow(`Wait must be a whole number 0 or more, got "${raw}"`);
  });

  it("enforces the minimum", () => {
    expect(() => parseWholeNumber("0", "Program", 1)).toThrow("Program must be a whole number 1 or more");
  });
});

describe("parseDataByte", () => {
  it("reads 0-127", () => {
    expect(parseDataByte("0", "Note")).toBe(0);
    expect(parseDataByte("127", "Note")).toBe(127);
  });

  it.each(["", "128", "0x10", "1e2", "-1"])("rejects %j", (raw) => {
    expect(() => parseDataByte(raw, "Note")).toThrow(`Note must be 0-127, got "${raw}"`);
  });
});
