# OpenTodo Read for Raycast

An unofficial Raycast extension for [OpenTodo Read](https://read.open-todo.app), the self-hosted reader for feeds, sites, and podcasts. It is not affiliated with the OpenTodo project.

## Setup

Set these in the extension preferences.

| Preference  | Needed | Value                                                                      |
| ----------- | ------ | -------------------------------------------------------------------------- |
| Server URL  | yes    | for example `https://read.example.com`; `http://` only for local addresses |
| API Token   | yes    | `otr_…`, from OpenTodo Read: **Settings → Connected apps**                 |
| AI Language | no     | language of summaries and translations                                     |

For tasks, projects, and habits of the task manager OpenTodo, use a dedicated OpenTodo extension. **Send to OpenTodo** on an article uses the link you set up in OpenTodo Read.

## Commands

| Command                           | What it does                                                                       |
| --------------------------------- | ---------------------------------------------------------------------------------- |
| Show Today's Five                 | the five of today with the reasons, more or less like this, choose again           |
| Browse Articles                   | lists, folders, labels, watchers, sources, and full search                         |
| Search Memory                     | kept articles with highlights and notes                                            |
| Manage Sources                    | refresh, rename, move, weigh, and unfollow                                         |
| Follow Source                     | preview a site or feed, then follow it                                             |
| Save Page                         | saves a page to Later or the memory, with the address filled in from the clipboard |
| Ask Your Articles                 | an answer with sources, from the articles or the memory                            |
| Manage Rules, Mutes, and Watchers | pause and remove rules, mute subjects, watch for words                             |
| Show Reading Statistics           | 7 days, 30 days, 1 year, or all                                                    |
| Today's Five in Menu Bar          | what is left of the five (macOS only)                                              |
| Explore API                       | every operation of the REST API, read from your server's OpenAPI description       |

When AI reads an article, OpenTodo Read counts it as opened, as if you had opened it yourself.

**Explore API** asks before it sends anything but a `GET`. Operations with a lock work only in the web app, because the server refuses API tokens for them.

AI features need an AI set up in OpenTodo Read. The extension is tested with OpenTodo Read 0.11.0.

## Privacy

Requests go only to the server you enter, over HTTPS unless it is on your computer or local network. Redirects are not followed. There are no analytics. Pictures in articles are not loaded, so sources do not see that you read them.

## License

MIT. The extension icon belongs to OpenTodo Read and is licensed under AGPL-3.0, see [NOTICE](NOTICE).
