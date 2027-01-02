<div align="center">
    <br/>
    <br/>
    <img src="./assets/icon.png" alt="letterboxd" width="100"/>
    <h3>Letterboxd</h3>
    <p>Search movies and browse public Letterboxd details</p>
    <br/>
    <br/>
</div>

Letterboxd is a Raycast extension that searches Letterboxd's public movie catalog and shows ratings, runtime, genres, cast, and popular reviews so you can quickly open a film on Letterboxd, IMDb, or TMDB.

## Features

- Search movies by title, with paginated results and recent searches
- See posters, release year, director, runtime, genres, Letterboxd rating, and Top 250 rank in the results list
- Open a movie details view with synopsis, rating histogram, fans, cast, production companies, languages, countries, release dates, and popular review excerpts
- Open the film on Letterboxd, IMDb, or TMDB, or copy the title, URL, or Markdown link
- Mention `@letterboxd` in Raycast AI to search or fetch public movie details

Search works without an account. The extension reads public data only. To log a watch, choose **Open in Letterboxd** and then **Review or log** in your signed-in browser.

## Commands

### Search Movies

Search Letterboxd by title. You can type in the search bar or pass an optional `title` argument when you launch the command.

An empty search shows your last 8 queries so you can run them again. Opening a result or Letterboxd page records the current query.

| Action                           | What it does                                               |
| -------------------------------- | ---------------------------------------------------------- |
| Show Details                     | Opens the movie details view                               |
| Open in Letterboxd / IMDb / TMDB | Opens the film on that site                                |
| Copy Title / URL / Markdown Link | Copies the title, Letterboxd URL, or `[Title (Year)](url)` |

Choose **Show Preview** in the actions menu to browse posters, ratings, cast and synopses alongside search results. **Hide Preview** returns to the compact list. Raycast remembers your choice. **Watch Trailer** opens YouTube when the selected preview or details page includes a supported trailer.

### View Diary and Recent Watches

1. Run **View Diary** and choose **Set Letterboxd Username**. Enter a public username or profile URL.
2. Filter recent watches by title or year. Open an entry to read the review, or choose **Open Full Diary** for older watches.
3. In **Manage Widgets**, add **Recent Watches** to Root Search. The widget shows up to ten watches and refreshes every 30 minutes in the background.

The command and widget use the profile’s public RSS feed. It may lag behind the website and only includes recent activity. Ratings here are the member’s own. Anyone who sees your Root Search can see the displayed watches. Clear the username to stop loading the feed.

## Raycast AI

Mention `@letterboxd` in Raycast AI to search for movies or retrieve public details. The tools are read-only.

| Tool                         | What it returns                                                                                                                   |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Search Letterboxd Movies     | Public search results, including ratings, runtimes, genres, rankings, and Letterboxd, IMDb, and TMDB links                        |
| Get Letterboxd Movie Details | Synopsis, cast, production companies, release information, rating, and popular review excerpts for a film path returned by search |

## Disclaimer

This extension is not affiliated with Letterboxd and is not compliant with the Letterboxd Terms of Service. Use it at your own risk.

## Development

```sh
npm install
npm run dev
```

`npm run dev` starts the extension in Raycast with hot reload. Run `npm test` and `npm run lint` before publishing.

## License

MIT
