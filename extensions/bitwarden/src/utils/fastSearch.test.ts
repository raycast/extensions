import { Searcher } from "fast-fuzzy";
import createVaultSearch from "./fastSearch";
import { itemKeys } from "./search";
import { Item, ItemType } from "~/types/vault";

test("searches the entire vault, preserves ranking and tolerates edits", () => {
  const values = Array.from({ length: 1000 }, (_, i) => ["account " + i, "shared", "https://example.org/" + i]);
  values.push(["GitHub", "büro"], ["Github test", "Café"], ["銀行", "👩‍💻 team"], ["account 73", "test"]);
  const keys = (row: string[]) => row;
  const search = createVaultSearch(values, keys);
  const reference = new Searcher(values, { ignoreSymbols: false, threshold: 0.7, keySelector: keys });
  expect(search("")).toBe(values);
  for (const q of [
    "a",
    "gi",
    "git",
    "gith",
    "github",
    "githbu",
    "gitub",
    "acocunt 73",
    "BÜRO",
    "cafe\u0301",
    "銀行",
    "👩‍💻",
    "account 999",
    "example.org/55",
    "not present",
    "  ",
  ]) {
    expect(search(q)).toEqual(reference.search(q));
  }
  expect(search("github")[0]?.[0]).toBe("GitHub");
});

test("indexes only the original search fields and refreshes on vault replacement", () => {
  const entry = {
    name: "Sample",
    type: ItemType.LOGIN,
    login: {
      username: "test-user",
      password: "ignored-password",
      uris: [{ uri: "first" }, { uri: "second" }],
      totp: "ignored-totp",
    },
    notes: "ignored-note",
  } as Item;
  const keys = jest.fn(itemKeys);
  const search = createVaultSearch([entry], keys);
  search("");
  expect(keys).not.toHaveBeenCalled();
  expect(search("second")).toEqual([entry]);
  expect(search("test-user")).toEqual([entry]);
  expect(keys).toHaveBeenCalledTimes(1);
  expect(itemKeys(entry)).toEqual(["Sample", "Login", "test-user", "first", "second"]);
  expect(createVaultSearch([], itemKeys)("second")).toEqual([]);
});

test("keeps hits across index blocks and edits at chunk boundaries", () => {
  const values = Array.from({ length: 130 }, (_, i) => ["example" + i, "shared"]);
  values.push(["abcd"], ["abcdefg"], ["abdcfeg"], ["a-b.c/d"], ["👩‍💻 team"], ["abcde"]);
  const keys = (row: string[]) => row;
  const search = createVaultSearch(values, keys);
  const reference = new Searcher(values, { ignoreSymbols: false, threshold: 0.7, keySelector: keys });
  for (const query of ["example129", "shared", "acbd", "abcdfeg", "abdcfeg", "a-b.", "👩‍💻  team"]) {
    expect(search(query)).toEqual(reference.search(query));
  }
});

test("keeps late substring matches with transpositions when pruning distant fields", () => {
  const values = ["unrelated words", "prefix bitwarden", "prefix bitwadr en", "prefix bitwadren", "bitwardne"];
  const search = createVaultSearch(values, (value) => [value]);
  const reference = new Searcher(values, { ignoreSymbols: false, threshold: 0.7 });
  for (const query of ["bitwarden", "bitwadren", "completely different"]) {
    expect(search(query)).toEqual(reference.search(query));
  }
});
