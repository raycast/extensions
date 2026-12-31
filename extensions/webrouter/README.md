# WebRouter

Search the web and read any page as clean Markdown with [WebRouter](https://github.com/Nimbleway/webrouter), an open-source router that puts one interface in front of many search and page-reading services and falls back to the next one when a service fails or rate-limits.

No account or API key is needed: the extension runs WebRouter's keyless backends only.

## Setup

The extension needs [uv](https://docs.astral.sh/uv/getting-started/installation/) and Python 3.11 or newer. Install both once:

```bash
brew install uv python
```

or

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

with Python 3.11 or newer from [python.org](https://www.python.org/downloads/macos/).

The extension looks for `uv` in `~/.local/bin`, `/opt/homebrew/bin` and `/usr/local/bin`. If yours is somewhere else, set its full path in the **uv Path** preference.

On first use, the extension installs WebRouter 0.18.0 into its own support folder with uv. The exact versions of WebRouter and its dependencies are pinned in `src/requirements.ts` with SHA-256 hashes. uv installs them only from PyPI, only as prebuilt wheels, and refuses any file whose hash does not match. It ignores uv config files and never downloads a Python interpreter, so Python 3.11 or newer must already be installed. This takes a few seconds once; later calls reuse the installed copy.

## Commands

### Search Web

Search the web from Raycast, optionally filtered to one or more domains via the **Domain** argument. Each result shows its title, site and snippet. From a result you can read the page in Raycast, open it in the browser, copy its URL or copy it as a Markdown link. The section header shows which backend served the results.

### Read Page

Read any web page as clean Markdown, without ads or navigation. Copy the Markdown with one action, for notes or an AI chat. The metadata shows the title, source and the backend that read the page.

## Privacy and cost

The extension runs WebRouter with a minimal environment: only `PATH`, `HOME`, `TMPDIR`, `LANG` and proxy settings. API keys in your shell or in a `.env` file are never passed to it, so every call uses the free keyless backends and nothing is billed. Your query, or the URL you read, is sent to the backend that serves the call. See the [WebRouter documentation](https://docs.webrouter.net/) for the list of backends.
