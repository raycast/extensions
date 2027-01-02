# Obsidian Clippings

Obsidian Clippings is an **opinionated** extension for Raycast, on macOS and Windows, that saves things from the web directly to your Obsidian vault. It saves and formats the page metadata you supply (title, sub-folder, tags, and comments). It can also extract the article and summarize it with the AI provider of your choice. If the sub-folder doesn't exist yet, it's created.

The _format_ of the clipping is fixed, but it's a Markdown file, so you can change it afterwards. Extracting the page content uses [Mozilla Readability](https://github.com/mozilla/readability), the engine behind Firefox Reader View. It keeps the article's headings, lists, links, images, and code blocks as Markdown and drops navigation, ads, and other clutter. Links and images point back to the original site. If no article is found, only the metadata is saved.

### Configuration

The first time you use Obsidian Clippings, select the root "Clippings" folder where sub-folders will be created. The other preferences set up summaries:

| Preference | Purpose |
| --- | --- |
| **AI Prompt** | Instructions for the summary. The article text is sent after them. |
| **Summary Provider** | **Raycast AI** (needs Raycast Pro), **Anthropic API**, **Codex CLI** (uses your ChatGPT sign-in), or **OpenAI-Compatible**: Ollama, LM Studio, llama.cpp, vLLM, OpenAI, OpenRouter, and anything else that serves `/v1/chat/completions`. |
| **API Key** | Your Anthropic key, or the endpoint's key. Not used by Raycast AI or Codex. Leave it empty for local servers. |
| **API Base URL** | For OpenAI-compatible endpoints, the URL ending in `/v1`. Default: `http://localhost:11434/v1` (Ollama). LM Studio: `http://localhost:1234/v1`. |
| **Default Model** | Used when the form's model picker is on *Default*. Anthropic defaults to `claude-opus-5-5`; Raycast AI and Codex use their own default. OpenAI-compatible endpoints need a model name, e.g. `llama3.1`. |
| **Codex Path** | Only needed if the Codex CLI isn't found automatically. On Windows, point it at `codex.exe` or at npm's `codex.cmd`; the extension starts the `codex.exe` behind it. |
| **Max Input Tokens** | The largest request to send. Defaults: Raycast 32,000; Anthropic 200,000; Codex 100,000; OpenAI-compatible 6,000. For a local model, set it to the model's context window minus room for the answer. A value too small to fit the instructions is refused, with the smallest value that works. |

### Choosing a model

When **Summarize with AI** is checked, a **Model** picker lists the models the selected provider offers: Raycast AI's models, your Anthropic account's models, the models in your Codex account, or whatever your OpenAI-compatible server (such as Ollama or LM Studio) has installed. The picker remembers your last choice for each provider.

### Using Codex

Install the [Codex CLI](https://github.com/openai/codex) and sign in once with `codex login`. Summaries then use your ChatGPT plan, with no API key. Each summary runs `codex exec` in an empty temporary folder with a read-only sandbox, all tools switched off, and no saved session. Your `config.toml` isn't loaded, so your MCP servers and rules aren't available to it: the article comes from the web, and it shouldn't be able to steer an agent that has tools.

### Usage

Submit the form and the clipping is saved as `<Clipping Location>/<Sub-Folder>/<Title>.md`. Sub-folders can be nested (`Reading/Articles`). Titles can't use characters or names that Windows reserves (`< > : " / \ | ? *`, `CON`, `NUL`, `COM1`…), and can be up to 200 characters or 246 bytes, whichever is reached first (accented and non-Latin characters take 2 to 4 bytes each). These rules apply on every platform so the vault stays readable when synced between macOS and Windows.

If a clipping with the same title already exists, the existing file is never overwritten. The new one is saved as `<Title> (1).md`, `<Title> (2).md`, and so on, and the confirmation toast shows the name used.

Articles longer than **Max Input Tokens** (estimated at 4 characters per token) are summarized in parts, and the part summaries are combined into one. This takes longer and costs more requests than a single summary, but long articles are no longer skipped. Raycast AI allows an extension 10 requests a minute and 100 an hour, so with Raycast AI a very long article pauses between parts to stay within that.

### Actions

The extension includes the following actions:
   * **Create Clipping:** Submits the form and creates a new clipping in Obsidian.
   * **Open Extension Preferences:** Opens the extension preferences.
   * **Adjust AI Prompt:** Allows you to adjust the AI prompt and summary provider.

### Screenshots

![Clipping Form](./metadata/obs-clippings-form.png)
![Formatted Clipping in Obsidian](./assets/obs-clippings-output.png)
