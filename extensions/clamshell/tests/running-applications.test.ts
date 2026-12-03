import { expect, it } from "vitest";
import {
  getRunningClamshellApplications,
  CLAMSHELL_BUNDLE_IDS,
} from "../src/running-applications";

it("reads actual macOS workspace state without launching or controlling applications", async () => {
  const applications = await getRunningClamshellApplications();
  expect(Array.isArray(applications)).toBe(true);
  for (const app of applications) {
    expect(CLAMSHELL_BUNDLE_IDS).toContain(app.bundleId);
    expect(app.path).toMatch(/^\//);
  }
  console.info(
    "Observed Clamshell editions:",
    applications.map((app) => app.bundleId),
  );
});
