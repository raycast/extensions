# Raycast Extension: MCP Install Links

Generate MCP server install links and setup commands from a server command or HTTP URL. Review each result, then copy it or open supported install links directly.

## Supported outputs

* VS Code and GitHub Copilot in VS Code install link
* Kiro install link
* Kiro Markdown badge snippet
* Claude Code setup command
* OpenAI Codex CLI setup command

Both local `stdio` servers and remote HTTP/HTTPS servers are supported. Environment variables can be provided for local servers. For remote HTTP servers, environment variables are not used.

## Use the extension

1. Open Raycast and search for **Generate MCP Install Links**.
2. Enter a local server launch command, such as `npx -y @modelcontextprotocol/server-postgres`, or enter an HTTP/HTTPS server URL.
3. Optionally provide a server name. If omitted, the extension infers one from the command or URL.
4. For local servers, optionally add environment variables as `KEY=value`, one per line. You can also include environment assignments at the beginning of the launch command.
5. Choose the Claude Code scope: **User**, **Project**, or **Local**.
6. Press <kbd>⌘</kbd><kbd>↵</kbd> to open **Review Generated Outputs**.
7. Select an output and press **Return** to copy it. Use the action panel to copy the selected output or, for install links, open it in your browser.

## Choose the default output

Set **Default Output** in the command’s preferences to choose which result is selected when the review screen opens. The available choices are:

* VS Code/GitHub Copilot install link
* Kiro install link
* Kiro Markdown badge
* Claude Code command
* Codex command

The initial default is the VS Code/GitHub Copilot install link, however this can be changed by configuring the extension.

## Screenshots

![Remote HTTP MCP Server](metadata/01-remote-http-mcp-server.png)

![Copy Links](metadata/02-copy-links.png)

![Local Process MCP Server](metadata/03-local-process-mcp-server.png)

## License

MIT
