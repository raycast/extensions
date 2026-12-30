import { describe, expect, it } from "vitest";

import { createEntry } from "../../test/support/factories";
import type { Entry } from "../keepassxc/xml-entries-parser";
import { type Filter, filterEntries, parseSearchQuery, searchEntries } from "./search-query";

describe("parseSearchQuery", () => {
  // the examples of the README: a query, an entry it matches and one it doesn't
  it.each<[string, Partial<Entry>, Partial<Entry>]>([
    ["github u:alice", { username: "Alice.Smith" }, { username: "bob" }],
    ["user:john|smith", { username: "smith" }, { username: "bob" }],
    ["u:adm?n", { username: "admin" }, { username: "admn" }],
    ["+u:johnsmith -t:test", { username: "johnsmith" }, { username: "johnsmith", title: "Test" }],
    ['g:"Shared Drive"', { group: "Team/Shared Drive" }, { group: "Shared" }],
    ["-url:google.com", { url: "https://github.com" }, { url: "https://google.com" }],
  ])("filters %j as the README says", (searchText, matching, notMatching) => {
    const { matches } = parseSearchQuery(searchText);
    expect(matches(createEntry(matching))).toBe(true);
    expect(matches(createEntry(notMatching))).toBe(false);
  });

  it("returns the text without the field terms", () => {
    expect(parseSearchQuery("u:alice github").text).toBe("github");
  });

  it("searches an invalid regular expression as text", () => {
    const { matches } = parseSearchQuery("*t:a(");
    expect(matches(createEntry({ title: "a(b" }))).toBe(true);
    expect(matches(createEntry({ title: "ab" }))).toBe(false);
  });
});

describe("searchEntries", () => {
  const entries = ["GitHub", "Gmail", "Client ACME - Firewall Fortigate", "Fortinet VPN"].map((title) =>
    createEntry({ title }),
  );
  const search = (term: string) => searchEntries(entries, term).map(({ title }) => title);

  it("finds abbreviations", () => {
    expect(search("gh")[0]).toBe("GitHub");
  });

  it("tolerates typos", () => {
    expect(search("guthub")).toContain("GitHub");
  });

  it("ranks the titles starting with the term first", () => {
    expect(search("forti")).toEqual(["Fortinet VPN", "Client ACME - Firewall Fortigate"]);
  });
});

describe("filterEntries", () => {
  const entries = [
    { ...createEntry({ title: "GitHub", username: "jane", group: "Work" }), databasePath: "/a.kdbx" },
    { ...createEntry({ title: "Gmail", username: "jane", group: "Personal/Mail" }), databasePath: "/a.kdbx" },
    { ...createEntry({ title: "GitLab", username: "bob", group: "Work" }), databasePath: "/b.kdbx" },
    { ...createEntry({ title: "", username: "bob", group: "Work" }), databasePath: "/b.kdbx" },
    { ...createEntry({ title: "Notion", username: "alice", group: "Workshop" }), databasePath: "/a.kdbx" },
  ];
  const titles = (filter: Partial<Filter>, searchText = "") =>
    filterEntries(entries, { path: "", group: "", ...filter }, searchText).map(({ title }) => title);

  it("leaves out the entries without title", () => {
    expect(titles({})).toEqual(["GitHub", "Gmail", "GitLab", "Notion"]);
  });

  it("filters by database", () => {
    expect(titles({ path: "/b.kdbx" })).toEqual(["GitLab"]);
  });

  it("filters by group, with its subgroups", () => {
    expect(titles({ group: "Personal" })).toEqual(["Gmail"]);
  });

  it("leaves out the groups only starting with the same name", () => {
    expect(titles({ group: "Work" })).toEqual(["GitHub", "GitLab"]);
  });

  it("narrows down the results with each word", () => {
    expect(titles({}, "git")).toEqual(expect.arrayContaining(["GitHub", "GitLab"]));
    expect(titles({}, "git bob")).toEqual(["GitLab"]);
  });

  it("applies the field terms", () => {
    expect(titles({}, "u:jane")).toEqual(["GitHub", "Gmail"]);
  });
});
