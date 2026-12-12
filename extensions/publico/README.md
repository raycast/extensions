# Público for Raycast

![Raycast](https://img.shields.io/badge/Raycast-black?logo=raycast&style=flat)
![React](https://img.shields.io/badge/React-black?logo=react&style=flat)
![TypeScript](https://img.shields.io/badge/TypeScript-black?logo=typescript&style=flat)

Read the headlines from [Público](https://www.publico.pt/), the Portuguese daily newspaper, in Raycast. Keep the latest ones in a widget at the top of the window, open any section with its own command, or browse by topic.

![Browse Popular News: the article list on the left, the selected article's summary, author, date, and topics on the right](./media/publico-hero.png)

Each article's summary, author, date, and topics appear inside Raycast, and `Enter` opens the full article on publico.pt. You don't need an account or an API key.

## Install

Get it from the [Raycast Store](https://www.raycast.com/caasols/publico). To run it from source, see [Development](#development).

## Features

- A widget with up to 12 headlines from the latest news, the popular articles, or any section
- Lists of the latest articles and the ones Público is currently featuring
- A separate command for each of 33 Público sections
- Browsing by topic, person, place, or team
- Each article's summary, author, publication date, and topic tags beside the list
- Actions to open an article in your browser or copy its URL or title
- A setting for how many articles lists load: 10, 25, or 50
- Commands you can find in English or Portuguese: `desporto` finds Sports and `saúde` finds Health

## Commands

| Command               | Description                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `Browse Latest News`  | The latest articles from Público, newest first                                                     |
| `Browse Popular News` | The articles Público is currently featuring                                                        |
| `Browse Topic`        | Browse by topic, person, place, or team, for example `Benfica`, `Trump`, `inteligência artificial`  |
| `Browse <Section>`    | 33 commands, one for each Público section, listed below                                            |

Select an article in any list to see its details, then use one of these actions:

| Action            | Shortcut       | What it does                                     |
| ----------------- | -------------- | ------------------------------------------------ |
| `Open in Browser` | `Enter`        | Opens the article on publico.pt                  |
| `Copy URL`        | `Cmd C`        | Copies the article link                          |
| `Copy Title`      | `Cmd Shift C`  | Copies the article title                         |
| `Refresh`         | `Cmd R`        | Refetches the current feed                       |

### Sections

Each section has its own command, named `Browse <Section>`, so you can give Politics or Sports an alias or a hotkey and open it directly.

| Group                | Sections                                                                |
| -------------------- | ----------------------------------------------------------------------- |
| News and politics    | Politics, Parliament, World, Europe, Brazil, Economy, Society, Local, Lisbon, Porto |
| Knowledge and health | Science, Technology, Education, Health, Media                           |
| Environment          | Environment, Azul                                                       |
| Culture and life     | Culture, Ípsilon, Opinion, Sports, People, Ímpar, P3                    |
| Travel and living    | Fugas, Travel, Food, Home, Cars                                         |
| Multimedia           | Multimedia, Videos, Podcasts, Photo Gallery                             |

Five sections keep their Portuguese names because those are the names of Público supplements and brands. You can also find each one by what it covers:

| Section   | Covers    | Also found by typing |
| --------- | --------- | -------------------- |
| `P3`      | Youth     | `youth`              |
| `Ípsilon` | Culture   | `cinema`             |
| `Fugas`   | Travel    | `travel`             |
| `Azul`    | Oceans    | `oceans`             |
| `Ímpar`   | Lifestyle | `lifestyle`          |

## Widget

![The Público widget at the top of Raycast: nine headlines in three columns, each with its picture and how long ago it was published](./media/publico-widget.png)

The widget shows up to 12 headlines, each with its picture and how long ago it was published (`12m`, `5h`, `3d`, then the date). It refreshes every 15 minutes and needs Raycast 2.16 or later.

1. Open `Manage Widgets` in Raycast and add `Público`.
2. The widget starts on `Latest`. To change that, open its menu, choose `Configure Widget`, and pick `Popular` or any of the 33 sections.

Click a headline to open it in your browser, or hover over its picture to see what the story is about. The widget and each headline also have a menu:

| Action                   | Where                | What it does                                          |
| ------------------------ | -------------------- | ----------------------------------------------------- |
| `Retry`                  | Widget               | Loads the headlines again, after a failed load        |
| `Open Browse <Feed>`     | Widget and headlines | Opens the matching `Browse` command inside Raycast    |
| `Open <Feed> in Browser` | Widget               | Opens that feed's page on publico.pt                  |
| `Open in Browser`        | Headlines            | Opens the article on publico.pt                       |
| `Copy URL`, `Copy Title` | Headlines            | Copies the article link or title                      |

If you have turned off the matching `Browse` command in Raycast, `Open Browse <Feed>` opens the feed's page on publico.pt and tells you why.

## Preferences

Both preferences are optional.

| Preference     | Value                                                                  |
| -------------- | ---------------------------------------------------------------------- |
| `Max Articles` | How many articles a list requests: `10` (default), `25`, or `50`. Browse Latest News always shows 10. |
| `Feed`         | What the widget shows: `Latest` (default), `Popular`, or a section. Set it under `Configure Widget`. |

## How search works

`Browse Topic` looks for a Público topic that matches what you type. It does not search the text of articles.

Your query becomes a topic address: lowercase, without accents, and with hyphens for spaces, so `Donald Trump` becomes `donald-trump`. If no topic matches, the extension tries again without common Portuguese words, so `guerra na Ucrânia` also tries `guerra-ucrania`.

In a sample of 12 queries, 9 returned results. Names of people, places, and teams work well. Descriptive phrases such as `preço da habitação` have no matching topic. When nothing matches, the command offers to run the same query in Público's own full-text search in your browser.

The extension cannot run that full-text search itself. Público protects its search pages with an AWS WAF challenge that only a browser can solve, and its open JSON endpoints ignore search terms.

## Privacy and limits

The extension is read-only and anonymous. It reads Público's public JSON API (`https://www.publico.pt/api`), sends no credentials, has no telemetry, and contacts no host other than `publico.pt`.

- A list can load at most 50 articles, because Público's API returns no more and has no working paging. `Browse Latest News` always returns 10.
- The widget shows at most 12 headlines, whatever `Max Articles` is set to. Without a connection, it keeps showing the last headlines it loaded.
- The full text of an article is only on publico.pt. The API returns a summary of about 150 characters, and Público blocks article pages for anything but a browser.

## Development

```bash
git clone https://github.com/caasols/raycast-publico.git
cd raycast-publico
npm install && npm run dev
```

Other scripts:

```bash
npm test                     # unit tests
npm run test:coverage        # the same, with a coverage report
npm run test:watch           # the same, in watch mode
npm run test:mutation        # mutation testing with Stryker
npm run lint
npm run build
npm run discover             # probe the API and write a local endpoint report under docs/
npm run generate:sections    # regenerate the section commands from src/sections.json
```

To add or remove a section:

1. Run `npm run discover` to see which section addresses work and how many articles each returns. Check the article dates too, because Público can stop updating a feed that still responds.
2. Edit `src/sections.json`.
3. Run `npm run generate:sections`. It rewrites the section commands, the `commands` block in `package.json`, and the widget's feed list.

## Contributing

Report bugs and suggest improvements in [GitHub issues](https://github.com/caasols/raycast-publico/issues). Pull requests are welcome. For a larger change, please open an issue first so we can agree on the approach.

If you find the extension useful, star the [GitHub repository](https://github.com/caasols/raycast-publico) or share it with a colleague who uses Raycast.

## License

Released under the [MIT License](./LICENSE).
