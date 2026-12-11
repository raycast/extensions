import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { FeedSetupNeeded, installFeed, isFeedInstalled, parseFeed, readFeed } from "./claude-feed";

const home = () => mkdtempSync(join(tmpdir(), "home-"));

it("installs beside the user's settings, backs them up, and never replaces another status line", async () => {
  const dir = home();
  mkdirSync(join(dir, ".claude"));
  const settings = join(dir, ".claude", "settings.json");
  writeFileSync(settings, JSON.stringify({ statusLine: { type: "command", command: "other" } }));
  await expect(installFeed(dir)).rejects.toThrow("already has a status line");
  await expect(readFeed(dir)).rejects.toBeInstanceOf(FeedSetupNeeded);

  writeFileSync(settings, JSON.stringify({ model: "opus" }));
  await installFeed(dir);
  const script = join(dir, ".brim", "claude-statusline.sh");
  expect(JSON.parse(readFileSync(settings, "utf8"))).toEqual({
    model: "opus",
    statusLine: { type: "command", command: script },
  });
  expect(JSON.parse(readFileSync(`${settings}.brim-backup`, "utf8"))).toEqual({ model: "opus" });
  expect(statSync(script).mode & 0o777).toBe(0o700);
  expect(await isFeedInstalled(dir)).toBe(true);
  // Installing again, as Brim or this extension may, changes nothing.
  await installFeed(dir);
  await expect(readFeed(dir)).rejects.toThrow("No limits yet");

  writeFileSync(
    join(dir, ".brim", "claude-feed.json"),
    JSON.stringify({ rate_limits: { five_hour: { used_percentage: 42, resets_at: Date.now() / 1000 + 3600 } } }),
  );
  await expect(readFeed(dir)).resolves.toMatchObject({
    id: "claude-code",
    stale: false,
    limits: [{ label: "Session", utilization: 42, windowHours: 5 }],
  });
});

it("drops windows that reset since the reading and marks old readings stale", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const feed = JSON.stringify({
    rate_limits: {
      five_hour: { used_percentage: 90, resets_at: "2026-12-09T11:00:00Z" },
      seven_day: { used_percentage: 30, resets_at: "2026-12-12T00:00:00Z" },
    },
  });
  expect(parseFeed(feed, now - 60 * 60 * 1000, now)).toMatchObject({
    stale: true,
    limits: [{ label: "Weekly", utilization: 30, resetsAt: "2026-12-12T00:00:00.000Z" }],
  });
  expect(parseFeed("{}", now, now)).toBeNull();
});
