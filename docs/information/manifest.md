# Manifest

The `package.json` manifest file is a superset of npm's `package.json` file. This way, you only need one file to configure your extension. This document covers only the Raycast specific fields. Refer to [npm's documentation](https://docs.npmjs.com/cli/v7/configuring-npm/package-json) for everything else.

Here is a typical manifest file:

```javascript
{
  "name": "my-extension",
  "title": "My Extension",
  "description": "My extension that can do a lot of things",
  "icon": "icon.png",
  "author": "thomas",
  "platforms": ["macOS", "Windows"],
  "categories": ["Fun", "Communication"],
  "license": "MIT",
  "commands": [
    {
      "name": "index",
      "title": "Send Love",
      "description": "A command to send love to each other",
      "mode": "view"
    }
  ]
}
```

## Extension properties

All Raycast related properties for an extension.

| Property | Description |
| --- | --- |
| name<mark style="color:red;">\*</mark> | A unique name for the extension. This is used in the Store link to your extension, so keep it short and URL compatible. |
| title<mark style="color:red;">\*</mark> | The title of the extension that is shown to the user in the Store as well as the preferences. Use this title to describe your extension well that users can find it in the Store. |
| description<mark style="color:red;">\*</mark> | The full description of the extension shown in the Store. |
| icon<mark style="color:red;">\*</mark> | A reference to an icon file in the assets folder. Use png format with a size of 512 x 512 pixels. To support light and dark theme, add two icons, one with `@dark` as suffix, e.g. `icon.png` and `icon@dark.png`. |
| author <mark style="color:red;">\*</mark> | Your Raycast Store handle (username) |
| platforms <mark style="color:red;">\*</mark> | An Array of platforms supported by the extension(`"macOS"` or `"Windows"`). If the extension uses some platform-specific APIs, restrict which platform can install it. |
| categories<mark style="color:red;">\*</mark> | An array of categories that your extension belongs in. |
| commands | An array of [commands](./terminology.md#command) exposed by the extension, see [Command properties](manifest.md#command-properties). |
| tools | An array of tools that the AI can use to interact with this extension, see [Tool properties](#tool-properties). |
| widgets | An array of [widgets](./terminology.md#widget) shown in Root Search, see [Widget properties](#widget-properties). |
| ai | Additional information related to the AI capabilities of the extension, see [AI properties](#ai-properties). |
| resourceProvider | The entry point that reads the extension's resources by URI, such as the items its mention searches offer in the AI Chat composer. A value of `read-item` maps to `src/read-item.ts`, like command entry points. See [Resource provider](../api-reference/tool.md#resource-provider). |
| owner | Used for extensions published under an organisation. When defined, the extension will be [private](../teams/getting-started.md) (except when specifying `access`). |
| access | Either `"public"` or `"private"`. Public extensions are downloadable by anybody, while [private](../teams/getting-started.md) extensions can only be downloaded by a member of a given organization. |
| contributors | An array of Raycast store handles (usernames) of people who have meaningfully contributed and are maintaining to this extension. |
| pastContributors | An array of Raycast store handles (usernames) of people who have meaningfully contributed to the extension's commands but do not maintain it anymore. |
| keywords | An array of keywords for which the extension can be searched for in the Store. |
| preferences | Extensions can contribute preferences that are shown in Raycast Preferences > Extensions. You can use preferences for configuration values and passwords or personal access tokens, see [Preference properties](manifest.md#preference-properties). |
| external | An Array of package or file names that should be excluded from the build. The package will not be bundled, but the import is preserved and will be evaluated at runtime. |

## Command properties

All properties for a [command](./terminology.md#command).

| Property | Description |
| --- | --- |
| name<mark style="color:red;">\*</mark> | A unique id for the command. The name directly maps to the entry point file for the command. So a command named "index" would map to `src/index.ts` (or any other supported TypeScript or JavaScript file extension such as `.tsx`, `.js`, `.jsx`). |
| title<mark style="color:red;">\*</mark> | The display name of the command, shown to the user in the Store, Preferences, and in Raycast's root search. |
| subtitle | The optional subtitle of the command in the root search. Usually, this is the service or domain that your command is associated with. You can dynamically update this property using [`updateCommandMetadata`](../api-reference/command.md#updatecommandmetadata). |
| description<mark style="color:red;">\*</mark> | It helps users understand what the command does. It will be displayed in the Store and in Preferences. |
| icon | <p>An optional reference to an icon file in the assets folder. Use png format with a size of at least 512 x 512 pixels. To support light and dark theme, add two icons, one with <code>@dark</code> as suffix, e.g. <code>icon.png</code> and <code>icon@dark.png</code>.</p><p>If no icon is specified, the extension icon will be used.</p> |
| mode<mark style="color:red;">\*</mark> | A value of `view` indicates that the command will show a main view when performed. `no-view` means that the command does not push a view to the main navigation stack in Raycast. The latter is handy for directly opening a URL or other API functionalities that don't require a user interface. `menu-bar` indicates that this command will return a [Menu Bar Extra](../api-reference/menu-bar-commands.md) |
| interval | The value specifies that a `no-view` or `menu-bar` command should be launched in the background every X seconds (s), minutes (m), hours (h) or days (d). Examples: 90s, 1m, 12h, 1d. The minimum value is 1 minute (1m). |
| keywords | An optional array of keywords for which the command can be searched in Raycast. |
| arguments | An optional array of arguments that are requested from user when the command is called, see [Argument properties](manifest.md#argument-properties). |
| preferences | Commands can optionally contribute preferences that are shown in Raycast Preferences > Extensions when selecting the command. You can use preferences for configuration values and passwords or personal access tokens, see [Preference properties](manifest.md#preference-properties). Commands automatically "inherit" extension preferences and can also override entries with the same `name`. |
| disabledByDefault | <p>Specify whether the command should be enabled by default or not. By default, all commands are enabled but there are some cases where you might want to include additional commands and let the user enable them if they need it.</p><p><em>Note that this flag is only used when installing a new extension or when there is a new command.</em></p> |

## Widget properties

All properties for a [widget](./terminology.md#widget). See [Widgets](../widgets/getting-started.md) to learn how widgets work.

```json
{
  "widgets": [
    {
      "name": "top-stories",
      "title": "Top Stories",
      "description": "The current Hacker News front page",
      "icon": "top-stories.png",
      "interval": "15m"
    }
  ]
}
```

| Property | Description |
| --- | --- |
| name<mark style="color:red;">\*</mark> | A unique id for the widget. It maps to the widget's entry point in the `src/widgets` folder, so a widget named `top-stories` maps to `src/widgets/top-stories.tsx` (or `.ts`, `.js`, `.jsx`). |
| title<mark style="color:red;">\*</mark> | The display name of the widget, shown in Manage Widgets and the extension's settings. Use Title Case. |
| description<mark style="color:red;">\*</mark> | Helps users understand what the widget shows. It's displayed in Manage Widgets and the extension's settings. |
| icon | <p>An optional reference to an icon file in the assets folder. Use png format with a size of at least 512 x 512 pixels. To support light and dark theme, add two icons, one with <code>@dark</code> as suffix, e.g. <code>icon.png</code> and <code>icon@dark.png</code>.</p><p>It's shown in Manage Widgets, in the corner of <code>Widget.Status</code> cards, and in the card's corner when it's empty or failed. If no icon is specified, the extension icon will be used.</p> |
| interval | Refreshes the widget in the background every X seconds (s), minutes (m), hours (h) or days (d) while Raycast is hidden. Examples: 5m, 1h. The shortest interval is 10 seconds. See [Refreshing](../widgets/lifecycle.md#refreshing). |
| preferences | Widgets can contribute preferences that are shown in Manage Widgets and the extension's settings, see [Preference properties](manifest.md#preference-properties). Widgets automatically "inherit" extension preferences and can also override entries with the same `name`. |

Widgets don't support `mode`, `subtitle`, `keywords`, `arguments` or `disabledByDefault`. Each widget can be added to the widget row once.

## Preference properties

All properties for extension or command-specific preferences. Use the [Preferences API](../api-reference/preferences.md) to access their values.

| Property | Description |
| --- | --- |
| name<mark style="color:red;">\*</mark> | A unique id for the preference. |
| title<mark style="color:red;">\*</mark> | <p>The display name of the preference shown in Raycast preferences.</p><p> For `"checkbox"`, `"textfield"` and `"password"`, it is shown as a section title above the respective input element.</p><p>If you want to group multiple checkboxes into a single section, set the <code>title</code> of the first checkbox and leave the <code>title</code> of the other checkboxes empty.</p> |
| description<mark style="color:red;">\*</mark> | It helps users understand what the preference does. It will be displayed as a tooltip when hovering over it. |
| type<mark style="color:red;">\*</mark> | The preference type. We currently support `"textfield"` and `"password"` (for secure entry), `"checkbox"`, `"dropdown"`, `"appPicker"`, `"file"`, and `"directory"`. |
| required<mark style="color:red;">\*</mark> | Indicates whether the value is required and must be entered by the user before the extension is usable. |
| placeholder | Text displayed in the preference's field when no value has been input. |
| default | <p>The optional default value for the field. For textfields, this is a string value; for checkboxes a boolean; for dropdowns the value of an object in the data array; for appPickers an application name, bundle ID or path.</p><p>Additionally, you can specify a different value per plaform by passing an object: <code>{ "macOS": ..., "Windows": ... }</code>.</p> |

Depending on the `type` of the Preference, some additional properties can be required:

### Additional properties for `checkbox` Preference

| Property                                | Description                                            |
| --------------------------------------- | ------------------------------------------------------ |
| label<mark style="color:red;">\*</mark> | The label of the checkbox. Shown next to the checkbox. |

### Additional properties for `dropdown` Preference

| Property | Description |
| --- | --- |
| data<mark style="color:red;">\*</mark> | An array of objects with `title` and `value` properties, e.g.: `[{"title": "Item 1", "value": "1"}]` |

## Argument properties

All properties for command arguments. Use the [Arguments API](./lifecycle/arguments.md) to access their values.

| Property | Description |
| --- | --- |
| name<mark style="color:red;">\*</mark> | A unique id for the argument. This value will be used to as the key in the object passed as [top-level prop](./lifecycle/arguments.md#arguments). |
| type<mark style="color:red;">\*</mark> | The argument type. We currently support `"text"`, `"password"` (for secure entry), and `"dropdown"`. When the type is `password`, entered text will be replaced with asterisks. Most common use case – passing passwords or secrets to commands. |
| placeholder<mark style="color:red;">\*</mark> | Placeholder for the argument's input field. |
| required | Indicates whether the value is required and must be entered by the user before the command is opened. Default value for this is `false`. |

Depending on the `type` of the Argument, some additional properties can be required:

### Additional properties for `dropdown` Argument

| Property | Description |
| --- | --- |
| data<mark style="color:red;">\*</mark> | An array of objects with `title` and `value` properties, e.g.: `[{"title": "Item 1", "value": "1"}]` |

## Tool Properties

All properties for a tool.

| Property | Description |
| --- | --- |
| name<mark style="color:red;">\*</mark> | A unique id for the tool. The name directly maps to the entry point file for the tool. So a tool named "index" would map to `src/tools/index.ts` (or any other supported TypeScript file extension such as `.tsx`). |
| title<mark style="color:red;">\*</mark> | The display name of the tool, shown to the user in the Store and Preferences. |
| description<mark style="color:red;">\*</mark> | It helps users and the AI understand what the tool does. It will be displayed in the Store and in Preferences. |
| icon | <p>An optional reference to an icon file in the assets folder. Use png format with a size of at least 512 x 512 pixels. To support light and dark theme, add two icons, one with <code>@dark</code> as suffix, e.g. <code>icon.png</code> and <code>icon@dark.png</code>.</p><p>If no icon is specified, the extension icon will be used.</p> |
| functionalities | <p>An optional list limiting where the tool is used. Without it, the tool is an <code>AI tool</code> the AI can call. <code>AI mention search</code> makes it a search in the extension's entry in the AI Chat composer's <code>@</code> menu, which is not shown to the AI as a tool; the items it returns by URI are read by the extension's <code>resourceProvider</code>. See <a href="../api-reference/tool.md#composer-mentions">Composer mentions</a>.</p> |

## AI Properties

All properties for the AI capabilities of the extension. This object should be written in a `ai.yaml` file at the root of the extension.

| Property | Description |
| --- | --- |
| skills | An array of Agent Skills bundled by the extension, see [Skill properties](#skill-properties). |
| mcp | A single MCP server configuration. Its tools are merged with declared tools. See [MCP server](#mcp-server). |
| modelProvider | The entry point that provides AI models to Raycast. A value of `models` maps to `src/models.ts`. Using models provided by extensions requires a Raycast Pro plan. [More details](../ai/provide-ai-models.md) |
| instructions | A string containing additional instructions for the AI. It will be added as a system message whenever the extension is mentioned. It can for example be used to help the AI respond with a format that makes more sense for the extension: `Always format pull requests and issues as markdown links: [pull-request-title](https://github.com/:org/:repo/pull/:number) and [issue-title](https://github.com/:org/:repo/issues/:number)` |
| evals | Evals for AI Extension. [More details](../ai/evals.md) |

### Skill properties

All properties for an [Agent Skill](https://agentskills.io/specification) declared in `ai.skills` in `package.json` or the top-level `skills` array of an AI configuration file, and bundled in `skills/<name>` at the extension root. The skill’s description is read from `SKILL.md` frontmatter.

| Property | Description |
| --- | --- |
| name<mark style="color:red;">\*</mark> | The stable lowercase, hyphenated skill identifier. It must match both the skill directory and the `name` in `SKILL.md` frontmatter. |
| title<mark style="color:red;">\*</mark> | The human-readable skill title shown in Raycast's mention menus, composer pills, and chat messages. |
| icon | <p>An optional reference to an icon file in the assets folder. Use png format with a size of at least 512 x 512 pixels. Light and dark variants use the same naming convention as command icons.</p><p>If no icon is specified, the extension icon will be used.</p> |

### MCP Server

Set `ai.mcp` in `package.json` (or `mcp` in `ai.yaml`) to an [MCP server](https://modelcontextprotocol.io) configuration:

```json
{
  "ai": {
    "mcp": { "url": "https://example.com/mcp" }
  }
}
```

HTTP servers support `url`, optional `type` (`http` or `sse`), and `headers`. Stdio servers support `command`, optional `type` (`stdio`), `args`, and `env`. Raycast also supports `oauth: { "type": "dynamic" }` or `oauth: { "type": "static", "clientId": "…", "clientSecret": "…", "scopes": ["read"] }` for HTTP servers; `clientSecret` and `scopes` are optional. HTTP servers can request OAuth sign-in without an explicit `oauth` setting.

An MCP configuration adds **Ask Extension**, even when the extension has no declared tools or commands. MCP tools and declared tools share the extension's AI identity. If names match, the declared tool takes precedence, including its schema, execution, and confirmation behavior.
