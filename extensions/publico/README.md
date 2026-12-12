# Público for Raycast

![Raycast](https://img.shields.io/badge/Raycast-black?logo=raycast&style=flat)
![React](https://img.shields.io/badge/React-black?logo=react&style=flat)
![TypeScript](https://img.shields.io/badge/TypeScript-black?logo=typescript&style=flat)

Follow the news from [Público](https://www.publico.pt/) without leaving your command bar: keep the latest headlines at the top of Raycast with a widget, jump straight to a section, or browse by topic.

![Browse Popular News: the article list on the left, the selected article's summary, author, date, and topics on the right](./media/publico-hero.png)

Público is a Portuguese daily newspaper. This extension talks to Público's public JSON API (`https://www.publico.pt/api`) and needs no account, key, or binary installed: the widget, the two feed commands, the 33 section commands, and search all read the same set of open list endpoints. Each article's summary, author, date, and topics are shown inside Raycast, and Enter opens the full article on publico.pt.

## Features

- Keep up to 12 headlines at the top of Raycast with a widget, from the latest news, the popular articles, or any section
- Browse the latest articles and the ones Público is currently featuring
- Jump straight to any of 33 Público sections, each as its own root command
- Choose whether lists load 10, 25, or 50 articles
- Search by topic, person, place, or team, and get the articles filed under it
- See each article's summary, author, publication date, and topic tags without leaving the list
- Copy an article's URL or title, or open it in your browser, without leaving the list
- Search in either language: section names are English, and typing `desporto` or `saúde` still finds Sports and Health

## Commands

| Command               | Description                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `Browse Latest News`  | The latest articles from Público, newest first                                                     |
| `Browse Popular News` | The articles Público is currently featuring                                                        |
| `Browse Topic`        | Browse by topic, person, place, or team, for example `Benfica`, `Trump`, `inteligência artificial`  |
| `Browse <Section>`    | 33 commands, one for each Público section, listed below                                            |

Every list behaves the same way. Select an article to see its summary, author, publication date, and topics in the detail pane, then use one of these actions:

| Action            | Shortcut       | What it does                                     |
| ----------------- | -------------- | ------------------------------------------------ |
| `Open in Browser` | `Enter`        | Opens the article on publico.pt                  |
| `Copy URL`        | `Cmd C`        | Copies the article link                          |
| `Copy Title`      | `Cmd Shift C`  | Copies the article title                         |
| `Refresh`         | `Cmd R`        | Refetches the current feed                       |

### Sections

Each section is its own root command, named `Browse <Section>`, so you can bind Politics or Sports to an alias or a hotkey and skip the extension menu entirely.

| Group                | Sections                                                                |
| -------------------- | ----------------------------------------------------------------------- |
| News and politics    | Politics, Parliament, World, Europe, Brazil, Economy, Society, Local, Lisbon, Porto |
| Knowledge and health | Science, Technology, Education, Health, Media                           |
| Environment          | Environment, Azul                                                       |
| Culture and life     | Culture, Ípsilon, Opinion, Sports, People, Ímpar, P3                    |
| Travel and living    | Fugas, Travel, Food, Home, Cars                                         |
| Multimedia           | Multimedia, Videos, Podcasts, Photo Gallery                             |

Five keep their Portuguese names because they are Público mastheads rather than generic sections: `P3` (youth), `Ípsilon` (culture), `Fugas` (travel), `Azul` (oceans), and `Ímpar` (lifestyle). Each can also be found by what it covers: typing `youth`, `cinema`, `travel`, `oceans`, or `lifestyle` surfaces them in that order.

The list lives in `src/sections.json`. To add or remove one, edit that file and run `npm run generate:sections`, which rewrites the command components, the `commands` block in `package.json`, and the widget's feed list.

## Widget

![The Público widget at the top of Raycast: nine headlines in three columns, each with its picture and how long ago it was published](./media/publico-widget.png)

The Público widget puts up to 12 headlines at the top of Raycast, each with its picture and how long ago it was published (`12m`, `5h`, `3d`, then the date). It refreshes every 15 minutes and needs Raycast 2.16 or later.

1. Open `Manage Widgets` in Raycast and add `Público`.
2. It shows `Latest` by default. To follow something else, open the card's menu, choose `Configure Widget`, and pick `Popular` or any of the 33 sections.

Click a headline to open it in your browser. Hover over its picture to see what the story is about. The menus offer more:

| Action                   | Where               | What it does                                          |
| ------------------------ | ------------------- | ----------------------------------------------------- |
| `Open Browse <Feed>`     | Card and headlines  | Opens the matching `Browse` command inside Raycast    |
| `Open <Feed> in Browser` | Card                | Opens that feed's page on publico.pt                  |
| `Open in Browser`        | Headlines           | Opens the article on publico.pt                       |
| `Copy URL`, `Copy Title` | Headlines           | Copies the article link or title                      |

If you have turned the matching `Browse` command off in Raycast, the card opens the feed's page on publico.pt instead and tells you why.

## Preferences

Nothing is required to start using the extension. Both preferences are optional.

| Preference     | Value                                                                  |
| -------------- | ---------------------------------------------------------------------- |
| `Max Articles` | How many articles a list requests: `10` (default), `25`, or `50`. Browse Latest News always shows 10. |
| `Feed`         | What the widget shows: `Latest` (default), `Popular`, or a section. Set it under `Configure Widget`. |

## How search works

`Browse Topic` matches Público's own topics rather than doing free-text search. Your query is slugified (lowercase, accents stripped, spaces turned into hyphens, so `Donald Trump` becomes `donald-trump`) and requested as a Público topic feed. If nothing matches, the query is retried with Portuguese stopwords removed, so `guerra na Ucrânia` also tries `guerra-ucrania`.

That covers most of what people search for: in a 12-query sample, 9 returned results. Named entities work well; descriptive phrases such as `preço da habitação` have no matching topic. When nothing matches, the command offers to run the same query against Público's own full-text search in your browser.

The extension cannot perform that full-text search itself. Público's search pages are protected by an AWS WAF challenge that requires a browser to solve, and every open JSON endpoint ignores its query parameter.

## Requirements and limits

The extension is read-only and anonymous. It sends no credentials, has no telemetry, and contacts no host other than `publico.pt`.

- Público's list endpoints accept a `size` parameter and return up to 50 articles on request, except `Browse Latest News`, which ignores it and always returns 10. There is still no working paging, so 50 is the ceiling either way.
- The widget shows at most 12 headlines, whatever `Max Articles` is set to.
- Without a connection, the widget keeps showing the last headlines it loaded.
- `Browse Topic` matches Público topics, not arbitrary text. See the section above.
- Full article text is not available. Público's API returns only a summary of about 150 characters, and the public article page is protected against non-browser requests, so the extension shows the summary and opens the browser for the rest.

## Getting Started

### Raycast Store

Install directly from the [Raycast Store](https://www.raycast.com/caasols/publico).

### Manual

```bash
git clone https://github.com/caasols/raycast-publico.git
cd raycast-publico
npm install && npm run dev
```

### Development

Other useful scripts:

```bash
npm test                     # unit tests
npm run test:coverage        # the same, with a coverage report
npm run test:watch           # the same, in watch mode
npm run test:mutation        # mutation testing with Stryker
npm run lint
npm run build
```

Two maintainer scripts keep the extension in sync with Público's API:

```bash
npm run discover             # probe the API and write a local endpoint report under docs/
npm run generate:sections    # regenerate the section commands from src/sections.json
```

Run `npm run discover` first when a section stops returning articles or you want to add a new one: it reports which slugs work and how many items each returns, so you can confirm a slug before wiring a command to it. Check the article dates too: Público can stop updating a feed that still responds.

## Contributing

Issues and pull requests are welcome. Please open a discussion if you plan to work on a larger change so we can align on the approach.

## Support

If this extension saves you time:

- Star the [GitHub repository](https://github.com/caasols/raycast-publico)
- Share it with coworkers who live in their command bar
- Report bugs or enhancements via GitHub issues

## License

Released under the [MIT License](./LICENSE).
