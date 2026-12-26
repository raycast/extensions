import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractMovieDetails,
  getSearchCursor,
  letterboxdIdFromPath,
  normalizeSearchResponse,
  previewMetadata,
} from "./movie-data";
import {
  movieDetailsFixture,
  searchResponseFixture,
} from "./__fixtures__/letterboxd";

describe("Letterboxd search data", () => {
  it("normalizes rich film fields and ignores unrelated or malformed items", () => {
    const movies = normalizeSearchResponse(searchResponseFixture);

    assert.equal(movies.length, 1);
    assert.deepEqual(movies[0], {
      id: "1skk",
      letterboxdId: "inception",
      thumbnail: "https://images.example/300.jpg",
      title: "Inception",
      released: "2010",
      director: "Christopher Nolan",
      detailsPage: "/film/inception/",
      rating: 4.239,
      runtime: 148,
      genres: ["Action", "Science Fiction"],
      top250Position: 249,
      links: {
        letterboxd: "https://letterboxd.com/film/inception/",
        imdb: "https://www.imdb.com/title/tt1375666/",
        tmdb: "https://www.themoviedb.org/movie/27205",
      },
    });
  });

  it("decodes cursor links and film identifiers", () => {
    assert.equal(getSearchCursor(searchResponseFixture.next), "next==");
    assert.equal(letterboxdIdFromPath("/film/inception/"), "inception");
    assert.throws(() => letterboxdIdFromPath("/actor/christopher-nolan/"));
  });
});

describe("Letterboxd movie details", () => {
  it("extracts HTML and structured movie metadata", () => {
    const details = extractMovieDetails(
      movieDetailsFixture,
      "https://letterboxd.com/film/inception/",
      "/film/inception/",
    );

    assert.equal(details.title, "Inception");
    assert.equal(details.posterUrl, "https://images.example/poster.jpg");
    assert.equal(details.director, "Christopher Nolan");
    assert.equal(details.runtime, 148);
    assert.equal(details.releaseDate, "2010-07-08");
    assert.deepEqual(details.genres, ["Action", "Science Fiction"]);
    assert.deepEqual(details.languages, ["en", "fr"]);
    assert.deepEqual(details.countries, ["UK", "USA"]);
    assert.deepEqual(details.cast, [
      {
        name: "Leonardo DiCaprio",
        url: "https://letterboxd.com/actor/leonardo-dicaprio/",
      },
      { name: "Joseph Gordon-Levitt", url: undefined },
    ]);
    assert.deepEqual(details.productionCompanies, [
      { name: "Syncopy", url: "https://letterboxd.com/studio/syncopy/" },
    ]);
    assert.deepEqual(details.ratingHistogram?.rating, {
      average: 4.24,
      count: 2500000,
    });
    assert.equal(details.reviews?.[0]?.reviewerName, "Reviewer");
    assert.equal(details.reviews?.[0]?.commentCount, 12);
    assert.equal(details.releases[0]?.type, "Theatrical");
    assert.equal(
      details.releases[0]?.releases?.[0]?.countries?.[0]?.name,
      "USA",
    );
  });
});

describe("Movie trailers", () => {
  function trailer(href: string) {
    return extractMovieDetails(
      `<a href="https://youtube.com/embed/AAAAAAAAAAA">Review</a><p class="trailer-link js-watch-panel-trailer"><a href="${href}">Trailer</a></p>`,
      "https://letterboxd.com/film/dune-2021/",
      "/film/dune-2021/",
    ).trailerUrl;
  }
  it("opens the film's embedded trailer without tracking parameters", () => {
    assert.equal(
      trailer(
        "//www.youtube-nocookie.com/embed/Cltyas8Lt2A?rel=0&amp;wmode=transparent",
      ),
      "https://www.youtube.com/watch?v=Cltyas8Lt2A",
    );
    assert.equal(
      trailer("https://youtube.com/embed/a_b-C123456"),
      "https://www.youtube.com/watch?v=a_b-C123456",
    );
  });
  it("omits untrusted hosts and invalid IDs", () => {
    for (const href of [
      "https://youtube.com.example.org/embed/Cltyas8Lt2A",
      "//youtube.com/embed/short",
      "javascript:alert(1)",
    ])
      assert.equal(trailer(href), undefined);
  });
});

describe("Preview metadata", () => {
  const [movie] = normalizeSearchResponse(searchResponseFixture);
  const fallback = {
    poster: movie.thumbnail,
    average: movie.rating,
    count: undefined,
  };

  it("falls back to the search result for an object poster and string score", () => {
    const html = `<script type="application/ld+json">{
      "@type": "Movie", "image": {"url": "https://images.example/image.jpg"},
      "aggregateRating": {"ratingValue": "4.24", "ratingCount": 35}
    }</script>`;
    const details = extractMovieDetails(
      html,
      movie.links.letterboxd,
      movie.detailsPage,
    );
    assert.equal(details.posterUrl, undefined);
    assert.equal(details.ratingHistogram, undefined);
    assert.deepEqual(previewMetadata(movie, details), fallback);
  });

  it("guards old cache entries and omits invalid search fallbacks", () => {
    const stale = JSON.parse(
      '{"posterUrl":{},"ratingHistogram":{"rating":{"average":"4.24","count":35}}}',
    );
    assert.deepEqual(previewMetadata(movie, stale), fallback);
    assert.deepEqual(
      previewMetadata({ thumbnail: "invalid", rating: NaN }, stale),
      { poster: undefined, average: undefined, count: undefined },
    );
  });

  it("keeps a valid score but omits a corrupt cached count", () => {
    const details = {
      ratingHistogram: { histogram: [], rating: { average: 3.8, count: -1 } },
    };
    assert.deepEqual(previewMetadata(movie, details), {
      poster: movie.thumbnail,
      average: 3.8,
      count: undefined,
    });
  });
});
