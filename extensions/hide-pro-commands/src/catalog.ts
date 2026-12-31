// Raycast's built-in commands that need Raycast Pro, as of Raycast 2.18 on macOS.
// Kept by hand: compare with the Pro badges in Raycast after an update.

export type Item = { id: string; title: string; kind: "extension" | "command"; note?: string };
export type Group = { extensionId: string; title: string; items: Item[] };

export const CATALOG_VERSION = "2.18";

type Commands = Record<string, string>;

function group(key: string, title: string, commands: Commands, whole?: { note: string }): Group {
  const extensionId = `e:r:${key}`;
  const items: Item[] = Object.entries(commands).map(([command, name]) => ({
    id: `c:r:${key}::-::${command}`,
    title: name,
    kind: "command",
  }));
  // Extensions that are Pro as a whole also create commands on the fly, which only this switch covers.
  if (whole)
    items.unshift({ id: extensionId, title: `Entire ${title} Extension`, kind: "extension", note: whole.note });
  return { extensionId, title, items };
}

const ask = (key: string, title: string, command = `Ask ${title}`) => group(key, title, { aiExtension: command });

export const CATALOG: Group[] = [
  group(
    "ai",
    "AI",
    {
      openAiChat: "AI Chat",
      openQuickAi: "Quick AI",
      openAiMemory: "Show Memory",
      openAiMemoryImport: "Import Memory",
      createAiCommand: "Create AI Command",
      searchAiCommands: "Search AI Commands",
      importAiCommands: "Import AI Commands",
      createAutomation: "Create Automation",
      manageAutomations: "Manage Automations",
      createAiMode: "Create Preset",
      searchAiModes: "Search Presets",
      importAiModes: "Import Presets",
      sendSelectedText: "Send Selected Text to AI",
      sendFocusedWindow: "Send Focused Window to AI",
      sendScreen: "Send Screen to AI",
      sendScreenArea: "Send Screen Area to AI",
      quickFixSpellingGrammar: "Quick Fix",
      memoryAiExtension: "Ask Memory",
      terminalAiExtension: "Ask Terminal",
      locationAiExtension: "Ask Location",
      selectedTextAiExtension: "Ask Selected Text",
      weatherAiExtension: "Ask Weather",
      automationsAiExtension: "Ask Automations",
      aiCommandsAiExtension: "Ask AI Commands",
    },
    { note: "Also hides AI commands, presets and free usage commands" },
  ),
  group(
    "screen-awareness",
    "Screen Awareness",
    {
      sendSelectedText: "Send Selected Text to AI",
      sendScreen: "Send Screen to AI",
      sendScreenArea: "Send Screen Area to AI",
      sendWindow: "Send Window to AI",
      sendElement: "Send Element to AI",
      sendFocusedWindow: "Send Focused Window to AI",
      aiExtension: "Ask Screen Awareness",
    },
    { note: "All commands need Pro" },
  ),
  group(
    "dictation",
    "Dictation",
    {
      dictateText: "Dictate",
      dictateToAi: "Dictate to AI",
      dictateToNote: "Dictate to Note",
      copyLastTranscription: "Get Last Transcription",
      addWordToVocabulary: "Add Word to Vocabulary",
      searchTranscriptions: "Dictation History",
      openDictationCustomInstructions: "Custom Instructions",
      openDictationVocabulary: "Vocabulary",
      createTranscriptionStyle: "Create Style",
      searchTranscriptionStyles: "Search Styles",
      aiExtension: "Ask Dictation",
    },
    { note: "Also hides styles and the setup command" },
  ),
  group(
    "translator",
    "Translator",
    { translate: "Translate", quickTranslate: "Translate to …" },
    { note: "Also hides custom translate commands" },
  ),
  group("window-management", "Window Management", {
    createWindowManagementCommand: "Create Command",
    createWindowManagementLayout: "Create Layout",
    captureWindowManagementLayout: "Save Current Layout",
    importWindowManagementCommands: "Import Commands & Layouts",
  }),
  group("raycast-core", "Raycast", {
    showThemeStudio: "Show Theme Studio",
    askManual: "Ask Manual",
    askFeedback: "Ask Feedback",
    askChangelog: "Ask Changelog",
    askStore: "Ask Store",
  }),
  group("file-search", "File Search", { aiExtension: "Ask Finder", fileSearchAiExtension: "Ask File Search" }),
  ask("applications", "Applications"),
  ask("browser", "Browser"),
  ask("calculator", "Calculator"),
  ask("calendar", "Calendar"),
  ask("clipboard-history", "Clipboard History", "Ask Clipboard"),
  ask("contacts", "Contacts"),
  ask("developer", "Developer"),
  ask("raycast-focus", "Raycast Focus"),
  ask("mcp", "MCP"),
  ask("notes", "Raycast Notes"),
  ask("organizations", "Raycast for Teams", "Ask Organizations"),
  ask("quicklinks", "Quicklinks"),
  ask("raycast-settings", "Raycast Settings"),
  ask("snippets", "Snippets"),
];
