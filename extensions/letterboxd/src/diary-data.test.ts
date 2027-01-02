import assert from "node:assert/strict";
import { it } from "node:test";
import { diaryURL, parseDiary, recentWatches, username } from "./diary-data";

it("accepts Letterboxd handles and profile URLs, never arbitrary paths", () => {
  for (const value of ["film_1", "@film_1", "https://letterboxd.com/film_1/"])
    assert.equal(username(value), "film_1");
  for (const value of [
    "",
    "../other",
    "https://other.example/user/",
    "a/b",
    "film?test",
  ])
    assert.equal(username(value), undefined);
  assert.equal(
    diaryURL("film_1"),
    "https://letterboxd.com/film_1/films/diary/",
  );
});

const item = `<item>
  <link>https://letterboxd.com/sample/film/heat/2/</link>
  <letterboxd:filmTitle>Heat &amp; Light</letterboxd:filmTitle>
  <letterboxd:filmYear>1995</letterboxd:filmYear>
  <letterboxd:watchedDate>2026-02-03</letterboxd:watchedDate>
  <letterboxd:memberRating>4.5</letterboxd:memberRating>
  <letterboxd:rewatch>Yes</letterboxd:rewatch>
  <description><![CDATA[<img src="https://a.ltrbxd.com/poster.jpg">]]></description>
</item>`;
function feed(items: string) {
  return `<rss xmlns:letterboxd="https://letterboxd.com"><channel>${items}</channel></rss>`;
}

it("orders watches by date and preserves each rewatch's entry link", () => {
  const unscored = item
    .replace("/2/", "/3/")
    .replace("02-03", "03-02")
    .replace("4.5", "");
  const entries = parseDiary(feed(item + unscored));
  assert.equal(entries.length, 2);
  assert.equal(entries[0].rating, "");
  assert.deepEqual(entries[1], {
    title: "Heat & Light",
    year: "1995",
    date: "2026-02-03",
    rating: "★★★★½",
    rewatch: true,
    link: "https://letterboxd.com/sample/film/heat/2/",
    film: "https://letterboxd.com/film/heat/",
    poster: "https://a.ltrbxd.com/poster.jpg",
  });
});

it("ignores lists, undated reviews and external URLs and rejects non-feeds", () => {
  assert.deepEqual(
    parseDiary(
      feed(
        "<item><title>A list</title></item>" +
          item.replace("2026-02-03", "") +
          item.replace("letterboxd.com/", "example.org/"),
      ),
    ),
    [],
  );
  assert.throws(() => parseDiary("<html/>"));
});

it("keeps saved watches visible on refresh failure and clears the warning after recovery", () => {
  const data = parseDiary(feed(item));
  const input = { user: "sample", data, setup: "Set username" };
  const failed = recentWatches({ ...input, error: new Error("Offline") });
  assert.deepEqual(failed.entries, data);
  assert.equal(failed.showingSaved, true);
  assert.equal(recentWatches(input).showingSaved, false);
});

it("distinguishes setup, an empty feed and a failed refresh with no saved watches", () => {
  const setup = "Set username";
  const error = new Error("Offline");
  const unset = recentWatches({ setup, data: parseDiary(feed(item)), error });
  assert.deepEqual(unset.entries, []);
  assert.equal(unset.emptyState.title, setup);
  const empty = { user: "sample", setup, data: [] };
  assert.equal(recentWatches(empty).emptyState.title, "No recent watches");
  const failed = recentWatches({ ...empty, error });
  assert.equal(failed.emptyState.title, "Diary unavailable");
  assert.equal(failed.showingSaved, false);
});
