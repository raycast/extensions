import { useEffect, useState } from "react";
import { Action, Color, Icon, List } from "@raycast/api";
import { fetchMovieDetails } from "../letterboxd-api";
import type { Movie, MovieDetails } from "../types";
import { convertHtmlToCommonMark, humanizeInteger } from "../utils";
import { STRINGS } from "../strings";

export function TrailerAction({ url }: { url?: string }) {
  return url ? (
    <Action.OpenInBrowser
      title="Watch Trailer"
      icon={Icon.Play}
      url={url}
      shortcut={{
        macOS: { modifiers: ["cmd"], key: "t" },
        Windows: { modifiers: ["ctrl"], key: "t" },
      }}
    />
  ) : null;
}

export function usePreview(path: string, selected: boolean) {
  const [details, setDetails] = useState<MovieDetails>();
  useEffect(() => {
    if (!selected || details) return;
    let active = true;
    // Skip transient selections and use the same cache as Show Details.
    const timer = setTimeout(() => {
      fetchMovieDetails(path)
        .then((movie) => {
          if (active) setDetails(movie);
        })
        .catch(() => {
          // The search result still supplies the poster, rating and credits.
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [path, selected, details]);
  return details;
}

export function moviePreview(movie: Movie, details?: MovieDetails) {
  const poster = details?.posterUrl || movie.thumbnail;
  const rating = details?.ratingHistogram?.rating;
  const average = rating?.average ?? movie.rating;
  const cast = details?.cast
    ?.slice(0, 4)
    .map(({ name }) => name)
    .join(", ");
  const genres = movie.genres ?? details?.genres;
  const heading = [
    movie.title,
    movie.released,
    movie.runtime && `${movie.runtime}m`,
  ]
    .filter(Boolean)
    .join(" · ");
  const markdown = [
    `### ${heading.replace(/[\\[\]*_`<>#!|]/g, "\\$&")}`,
    poster &&
      `![Poster](${poster}${poster.includes("?") ? "&" : "?"}raycast-height=96&raycast-width=64)`,
    details?.description && convertHtmlToCommonMark(details.description),
  ]
    .filter(Boolean)
    .join("\n\n");
  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          {average !== undefined && (
            <List.Item.Detail.Metadata.Label
              title="Letterboxd"
              text={{
                color: Color.Green,
                value: `★ ${average.toFixed(2)}${rating ? " · " + humanizeInteger(rating.count) + " ratings" : ""}`,
              }}
            />
          )}
          {movie.director && (
            <List.Item.Detail.Metadata.Label
              title={STRINGS.directorLabel}
              text={movie.director}
            />
          )}
          {genres?.length ? (
            <List.Item.Detail.Metadata.TagList title={STRINGS.genresLabel}>
              {genres.map((genre) => (
                <List.Item.Detail.Metadata.TagList.Item
                  key={genre}
                  color={Color.Blue}
                  text={genre}
                />
              ))}
            </List.Item.Detail.Metadata.TagList>
          ) : null}
          {cast && (
            <List.Item.Detail.Metadata.Label
              title={STRINGS.castLabel}
              text={cast}
            />
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
