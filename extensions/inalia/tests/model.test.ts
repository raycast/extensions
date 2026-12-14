import { expect, it } from "vitest";
import {
  current,
  menuBarTalk,
  groups,
  counts,
  day,
  pollInput,
  pollLink,
  question,
  readResult,
  talk,
  escapeText,
} from "../src/model";

const today = "2026-10-12";
const t = talk.parse({
  id: 1,
  number: 4,
  title: "Hello",
  state: "disabled",
  scheduled_at: today + "T00:00:00Z",
  demo_mode: false,
  live_reactions_enabled: true,
  feedback_enabled: true,
  audience_questions_enabled: true,
  urls: {
    admin: "https://inalia.app/app/org/talks/4",
    tiny_overview: "https://example.com/o/UkLWZg",
    tiny_feedback: "https://example.com/f/UkLWZg",
  },
});
const live = { ...t, id: 3, state: "running" as const };
it("prefers the only running talk and never guesses when ambiguous", () => {
  expect(current([t, live], today)).toBe(live);
  expect(current([live, { ...live, id: 4 }], today)).toBeUndefined();
  expect(current([t, { ...t, id: 4 }], today)).toBeUndefined();
  expect(current([t], today)).toBe(t);
  expect(current([t], "2026-10-13")).toBeUndefined();
});
it("prioritizes today's talk in the menu bar even with three other talks running", () => {
  const others = [10, 11, 12].map((id) => ({ ...live, id, scheduled_at: "2026-10-10" }));
  expect(menuBarTalk([...others, t], today)).toBe(t);
  expect(menuBarTalk([...others, live], today)).toBe(live);
  expect(menuBarTalk([...others, t, live], today)).toBe(live);
  expect(menuBarTalk([others[0], t], today)).toBe(t);
});
it("falls back to a single running talk but never guesses between today's talks", () => {
  const older = { ...live, scheduled_at: "2026-10-10" };
  expect(menuBarTalk([older, { ...t, state: "finished" }], today)).toBe(older);
  expect(menuBarTalk([older, t, { ...t, id: 8 }], today)).toBeUndefined();
  expect(menuBarTalk([live, { ...live, id: 8 }], today)).toBeUndefined();
});
it("uses local calendar days and keeps finished talks out of upcoming", () => {
  expect(day(new Date(2026, 9, 12, 23))).toBe(today);
  const done = { ...t, state: "finished" as const };
  expect(groups([done, live, t], today).map((g) => g.items)).toEqual([[live], [t], [done]]);
});
it("matches Inalia short codes using database IDs rather than talk or question numbers", () => {
  const q = question.parse({ id: 23, number: 1, question: "Ready?", type: "text" });
  expect(pollLink(t, q)).toBe("https://example.com/q/5OQZnC");
  expect(() => pollLink({ ...t, id: 23 }, q)).toThrow("Short link format changed");
});
it("rejects duplicate or missing choices", () => {
  expect(() => pollInput("X", "multiple_select", " a\na ")).toThrow();
  expect(() => pollInput(" ", "yes", "")).toThrow();
  expect(pollInput("Yes?", "yes", "")).toEqual({
    question: "Yes?",
    type: "single_select",
    choices: ["Yes", "No"],
  });
  expect(pollInput("Why?", "text", "")).toEqual({ question: "Why?", type: "text" });
});
it("counts selections and Unicode words without interpreting Markdown", () => {
  expect(counts([["a", "b"], "a"])).toEqual([
    ["a", 2],
    ["b", 1],
  ]);
  expect(counts(["Café café!"], true)).toEqual([["café", 2]]);
  expect(escapeText("![x](url)")).not.toContain("![x]");
});
it("rejects unsafe URLs and handles MCP errors and text fallbacks", () => {
  expect(() => talk.parse({ ...t, urls: { ...t.urls, admin: "file:///tmp/x" } })).toThrow();
  expect(() => readResult({ result: { isError: true, content: [{ text: "Denied" }] } })).toThrow("Denied");
  expect(readResult({ result: { content: [{ text: '{"id":1}' }] } })).toEqual({ id: 1 });
});
