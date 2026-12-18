# Público for Raycast

![Raycast](https://img.shields.io/badge/Raycast-black?logo=raycast&style=flat)
![React](https://img.shields.io/badge/React-black?logo=react&style=flat)
![TypeScript](https://img.shields.io/badge/TypeScript-black?logo=typescript&style=flat)

Read the headlines from [Público](https://www.publico.pt/), the Portuguese daily newspaper, in Raycast. Keep the latest ones in a widget at the top of the window, open any section with its own command, or search by topic. Free articles open in full without leaving Raycast.

![Search News with cinema typed in: the matching articles on the left, the selected one's summary, photo, author, date, and topics on the right](./media/publico-hero.png)

You don't need an account or an API key.

## Install

Get it from the [Raycast Store](https://www.raycast.com/caasols/publico). To run it from source, see [Development](#development).

## Features

- A widget with up to 12 headlines from the latest news, the popular articles, or any section
- A second widget that follows one topic, such as `Cinema`
- Lists of the latest articles and the ones Público is currently featuring
- A separate command for each of 33 Público sections
- Search by topic, person, place, or team
- Each article's photo, summary, author, publication date, and topic tags beside the list
- Articles you can read inside Raycast: the full text of free ones, and the opening of those for subscribers
- Actions to open an article in your browser or copy its URL or title
- A setting for how many articles lists load: 10, 25, or 50
- Commands you can find in English or Portuguese: `desporto` finds Sports and `saúde` finds Health

## Commands

| Command               | Description                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `Browse Latest News`  | The latest articles from Público, newest first                                                     |
| `Browse Popular News` | The articles Público is currently featuring                                                        |
| `Search News`         | Articles on a topic, person, place, or team. See [How search works](#how-search-works)             |
| `Browse <Section>`    | 33 commands, one for each Público section, listed below                                            |

Select an article in any list to see its details, then use one of these actions:

| Action            | Shortcut       | What it does                                     |
| ----------------- | -------------- | ------------------------------------------------ |
| `Read Article`    | `Enter`        | Shows the article inside Raycast                 |
| `Open in Browser` | `Cmd Enter`    | Opens the article on publico.pt                  |
| `Copy URL`        | `Cmd C`        | Copies the article link                          |
| `Copy Title`      | `Cmd Shift C`  | Copies the article title                         |
| `Refresh`         | `Cmd R`        | Refetches the current feed                       |

If you'd rather go straight to publico.pt, set `Open Articles In` to `Browser` in the extension's preferences. `Enter` and `Cmd Enter` then swap.

On Windows, press `Ctrl` instead of `Cmd`.

### Reading an article

`Read Article` shows what Público shows a visitor who isn't signed in. A free article appears in full. One for subscribers stops where Público stops it, with a link to continue on publico.pt. Press `Enter` in either one to open it in your browser.

![Read Article: an article's title, author, date, and text inside Raycast, with its photo on the right](./media/publico-article.png)

The extension can't sign in, so a Público subscription doesn't unlock more here.

Videos, tables, and interactive boxes don't appear in Raycast. When an article has them, a line at the end says so. A photo gallery shows its main photo, with a link to see them all on publico.pt. If Raycast can't load the page, you see the summary and a link instead.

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

## Widgets

Both widgets need Raycast 2.16 or later. They show up to 12 headlines, each with its picture and how long ago it was published (`12m`, `5h`, `3d`, then the date), and refresh every 15 minutes.

Click a headline to open it in your browser. Hover over its picture to see what the story is about, or over its age to see the full date and time.

![Both widgets side by side at the top of Raycast: the latest news on the left, and stories about cinema on the right](./media/publico-widget.png)

### Público

Shows the latest news, the popular articles, or one section.

1. Open `Manage Widgets` in Raycast and add `Público`.
2. The widget starts on `Latest`. To change that, right-click it, choose `Configure Widget`, and pick `Popular` or any of the 33 sections.

Right-click the widget to open its menu:

| Action                   | What it does                                       |
| ------------------------ | -------------------------------------------------- |
| `Open Browse <Feed>`     | Opens the matching `Browse` command inside Raycast |
| `Open <Feed> in Browser` | Opens that feed's page on publico.pt               |
| `Retry`                  | Loads the headlines again, after a failed load     |

To copy an article's link or title, use `Open Browse <Feed>` and copy it from the list.

If you have turned off the matching `Browse` command in Raycast, `Open Browse <Feed>` opens the feed's page on publico.pt and tells you why.

### Público Topic

Shows the latest headlines on one person, place, team, or subject.

1. Open `Manage Widgets` in Raycast and add `Público Topic`.
2. Right-click it, choose `Configure Widget`, and type a topic, such as `Cinema`.

It finds topics the same way [`Search News`](#how-search-works) does, so a topic that works there works here. If Público has no topic by that name, click the widget to search for it on publico.pt. Raycast always shows `Público Topic` as the widget's name, whatever topic you choose.

Right-click the widget to open its menu:

| Action                 | What it does                                       |
| ---------------------- | -------------------------------------------------- |
| `Open Search News`     | Opens `Search News` with your topic filled in      |
| `Search on Público.pt` | Searches for your topic on publico.pt              |
| `Retry`                | Loads the headlines again, after a failed load     |

## Preferences

Only `Topic` is required, and only if you add the `Público Topic` widget.

| Preference     | Value                                                                  |
| -------------- | ---------------------------------------------------------------------- |
| `Open Articles In` | What `Enter` does on an article in a list: `Raycast` (default) or `Browser`. The widgets always open the browser. |
| `Max Articles` | How many articles a list requests: `10` (default), `25`, or `50`. |
| `Feed`         | What the `Público` widget shows: `Latest` (default), `Popular`, or a section. Set it under `Configure Widget`. |
| `Topic`        | The topic the `Público Topic` widget follows. Set it under `Configure Widget`. |

## How search works

`Search News` shows the articles Público has filed under a topic. Type a person, place, team, or subject, such as `Cinema`, `Donald Trump`, or `inteligência artificial`. It doesn't look inside the text of articles, so a phrase such as `preço da habitação` finds nothing.

Use the name Público uses, because a similar one can be a different topic. The `Keywords` beside each article are topic names, and most of them work here.

If Público has no topic for what you typed, press `Enter` to run the same search on publico.pt in your browser.

Capitals and accents don't matter. If a whole phrase has no topic, the extension tries again without small words such as `na` and `de`, so `guerra na Ucrânia` also tries `guerra Ucrânia`.

Público's API has a text search too, but the extension doesn't use it because it also matches words that only look similar: `ramalho` returned articles about `trabalho`.

This command used to be called `Browse Topic`, and typing that in Raycast still finds it.

## Privacy and limits

The extension is read-only and anonymous. It reads Público's public JSON API (`https://www.publico.pt/api`) and, when you choose `Read Article`, that article's public page. It sends no credentials and has no telemetry. All its requests go to `publico.pt`, and photos load from wherever Público hosts them.

- A list can load at most 50 articles.
- Each widget shows at most 12 headlines, whatever `Max Articles` is set to. Without a connection, it keeps showing the last headlines it loaded.
- The extension doesn't save the text of articles you read.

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
3. Run `npm run generate:sections`. It rewrites the section commands, the `commands` block in `package.json`, and the `Público` widget's feed list.

## Contributing

Report bugs and suggest improvements in [GitHub issues](https://github.com/caasols/raycast-publico/issues). Pull requests are welcome. For a larger change, please open an issue first so we can agree on the approach.

If you find the extension useful, star the [GitHub repository](https://github.com/caasols/raycast-publico) or share it with a colleague who uses Raycast.

## License

Released under the [MIT License](./LICENSE).
