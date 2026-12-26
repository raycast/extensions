import assert from "node:assert/strict";
import { it } from "node:test";
import { shareMovieRequests } from "./movie-requests";

it("shares pending work by movie path and releases completed requests", async () => {
  const paths: string[] = [];
  const fetchMovie = shareMovieRequests(async (_, path) => {
    paths.push(path);
    return path;
  });
  const first = fetchMovie("/film/dune/");
  const other = fetchMovie("/film/parasite/");
  const again = fetchMovie("https://letterboxd.com/film/dune/?ref=search");
  assert.equal(again, first);
  assert.deepEqual(await Promise.all([first, other]), [
    "/film/dune/",
    "/film/parasite/",
  ]);
  assert.deepEqual(paths, ["/film/dune/", "/film/parasite/"]);
  await fetchMovie("/film/dune/");
  assert.equal(paths.length, 3);
});

it("lets every caller see a failure and allows a fresh retry", async () => {
  let attempts = 0;
  const fetchMovie = shareMovieRequests(async () => {
    if (++attempts === 1) throw new Error("Offline");
    return "Dune";
  });
  const requests = [fetchMovie("/film/dune/"), fetchMovie("/film/dune/")];
  await Promise.all(
    requests.map((request) => assert.rejects(request, /Offline/)),
  );
  assert.equal(await fetchMovie("/film/dune/"), "Dune");
  assert.equal(attempts, 2);
});
