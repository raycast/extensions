# MIND

Use [MIND](https://m-i-n-d.ai), your persistent memory and knowledge graph, straight from Raycast.

## Commands

- **Ask MIND**: type a question and get an answer written from your own knowledge graph, rendered as markdown with its sources. Copy or paste the answer with one keystroke.
- **Remember in MIND**: save a title, content and optional tags as a private entry in your knowledge graph. Entries are private; this extension never posts anything publicly.
- **MIND To-Dos**: see your open and in-progress to-dos grouped by project and sorted by priority and due date. Start or complete a to-do without leaving Raycast.

## Setup

1. Sign in at [m-i-n-d.ai](https://m-i-n-d.ai).
2. Open **Settings → Developer → API Keys** and create a key. It starts with `mind_`.
3. Run any MIND command in Raycast and paste the key into the **API Key** preference.

The **Base URL** preference defaults to `https://m-i-n-d.ai`. Change it only if you run your own MIND server.

## Notes

- Ask MIND uses your MIND account's credits, the same as asking in the MIND app.
- The extension talks only to the MIND server set in Base URL, using the public developer API (`/developer/v1`).
