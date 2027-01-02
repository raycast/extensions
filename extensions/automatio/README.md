# Automatio

[Automatio](https://automatio.ai) is an AI agent for automation, coding and research. You describe a job in plain words; the agent opens a browser, does research, writes and runs code, and brings back the finished result. This extension lets you give it jobs and read its results in Raycast.

It needs an Automatio account. An account is free and starts with 1,000 credits, with no card. Tasks, searches and page reading use credits; paid plans start at $18 a month ([pricing](https://automatio.ai/pricing)).

## Setup

1. Sign in at [automatio.ai](https://automatio.ai).
2. Open [Integrations, API Keys](https://automatio.ai/integrations?tab=api-keys) and press **Generate Key**.
3. Tick **Agent runs** for Run Task and My Tasks, and **Data tools** for Search Web and Read Web Page.
4. Paste the key, which starts with `aut_`, into the **API Key** preference.

To limit what the extension can spend, set **Max credits per job** and a **Spend budget** on the key.

## Commands

| Command       | What it does                                                                                                |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| Run Task      | Describe a job and follow it live. The agent works in the cloud, so you can close Raycast while it works.   |
| My Tasks      | See your tasks, newest first. Read a result, copy or paste it, or continue the conversation with the agent. |
| Search Web    | Search the web, then open a result, copy its link, or read the page in Raycast.                             |
| Read Web Page | Read the main text of a page as Markdown. Without an address, it offers the link on your clipboard.         |

Run Task, Search Web and Read Web Page also work as fallback commands.

## AI

With Raycast AI you can mention `@automatio` in a chat, for example:

- `@automatio search the web for the opening hours of the Tallinn TV Tower`
- `@automatio run a task that compares the prices of five standing desks and makes a table`

Raycast asks you before a task starts, because a task uses credits.

## Good to Know

- A task takes from ten seconds to many minutes. Closing the window does not stop it.
- If the connection drops while a task starts, press Return again. The same task is not started, or paid for, twice.
- My Tasks shows the tasks of your account that were started with an API key.

## Help

Questions: [support@automatio.ai](mailto:support@automatio.ai). [Privacy](https://automatio.ai/privacy), [terms](https://automatio.ai/terms-of-service).
