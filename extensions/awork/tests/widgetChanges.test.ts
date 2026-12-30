import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { environment } from "@raycast/api";
import { notifyWidgets, watchWidgetChanges } from "../src/composables/WidgetChanges";

jest.mock("@raycast/api", () => ({ environment: {} }), { virtual: true });

it("routes and coalesces filesystem notifications and stops after unmount", async () => {
  const supportPath = await mkdtemp(join(tmpdir(), "awork-changes-"));
  Object.assign(environment, { supportPath });
  const time = jest.fn(),
    tasks = jest.fn(),
    recent = jest.fn();
  const stops = [
    watchWidgetChanges("today", time),
    watchWidgetChanges("counts:all", tasks),
    watchWidgetChanges("recent:{}", recent),
  ];
  try {
    await notifyWidgets("time");
    await notifyWidgets("time");
    await delay(500);
    expect(time).toHaveBeenCalledTimes(1);
    expect(tasks).not.toHaveBeenCalled();
    expect(recent).toHaveBeenCalledTimes(1);
    await notifyWidgets("tasks");
    await delay(500);
    expect(tasks).toHaveBeenCalledTimes(1);
    expect(recent).toHaveBeenCalledTimes(2);
    expect(time).toHaveBeenCalledTimes(1);
    stops.forEach((stop) => stop());
    await notifyWidgets("tasks");
    await delay(350);
    expect(tasks).toHaveBeenCalledTimes(1);
    expect(recent).toHaveBeenCalledTimes(2);
  } finally {
    stops.forEach((stop) => stop());
    await rm(supportPath, { recursive: true, force: true });
  }
});
