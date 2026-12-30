// Default starter shortcuts data for the interactive keyboard viewer
const starterHotkeys = {
  "groups": {
    "core": {
      "name": "Core Raycast",
      "color": "#ff6363"
    },
    "window": {
      "name": "Window Management",
      "color": "#3b82f6"
    },
    "productivity": {
      "name": "Productivity",
      "color": "#10b981"
    },
    "system": {
      "name": "System Actions",
      "color": "#f59e0b"
    },
    "apps": {
      "name": "Apps",
      "color": "#a855f7"
    }
  },
  "hotkeys": [
    {
      "title": "Raycast",
      "sub": "Global Hotkey",
      "group": "core",
      "combo": "⌥Space",
      "key": "Space",
      "mods": [
        "opt"
      ]
    },
    {
      "title": "Clipboard History",
      "sub": "Clipboard History",
      "group": "core",
      "combo": "⇧⌘V",
      "key": "V",
      "mods": [
        "shift",
        "cmd"
      ]
    },
    {
      "title": "Search Snippets",
      "sub": "Snippets",
      "group": "core",
      "combo": "⌃⌥S",
      "key": "S",
      "mods": [
        "ctrl",
        "opt"
      ]
    },
    {
      "title": "Search Emoji & Symbols",
      "sub": "Emoji",
      "group": "core",
      "combo": "⌃⌥E",
      "key": "E",
      "mods": [
        "ctrl",
        "opt"
      ]
    },
    {
      "title": "Floating Notes",
      "sub": "Raycast Notes",
      "group": "core",
      "combo": "⌃⌥N",
      "key": "N",
      "mods": [
        "ctrl",
        "opt"
      ]
    },
    {
      "title": "Left Half",
      "sub": "Window Management",
      "group": "window",
      "combo": "⌃⌥ArrowLeft",
      "key": "ArrowLeft",
      "mods": [
        "ctrl",
        "opt"
      ]
    },
    {
      "title": "Right Half",
      "sub": "Window Management",
      "group": "window",
      "combo": "⌃⌥ArrowRight",
      "key": "ArrowRight",
      "mods": [
        "ctrl",
        "opt"
      ]
    },
    {
      "title": "Maximize",
      "sub": "Window Management",
      "group": "window",
      "combo": "⌃⌥Enter",
      "key": "Enter",
      "mods": [
        "ctrl",
        "opt"
      ]
    },
    {
      "title": "Center",
      "sub": "Window Management",
      "group": "window",
      "combo": "⌃⌥C",
      "key": "C",
      "mods": [
        "ctrl",
        "opt"
      ]
    },
    {
      "title": "Next Display",
      "sub": "Window Management",
      "group": "window",
      "combo": "⌃⌥⌘ArrowRight",
      "key": "ArrowRight",
      "mods": [
        "ctrl",
        "opt",
        "cmd"
      ]
    },
    {
      "title": "Quicklinks",
      "sub": "Quicklinks",
      "group": "productivity",
      "combo": "⌃⌥⌘K",
      "key": "K",
      "mods": [
        "ctrl",
        "opt",
        "cmd"
      ]
    },
    {
      "title": "File Search",
      "sub": "File Search",
      "group": "productivity",
      "combo": "⌃⌥⌘F",
      "key": "F",
      "mods": [
        "ctrl",
        "opt",
        "cmd"
      ]
    },
    {
      "title": "Toggle System Appearance",
      "sub": "System",
      "group": "system",
      "combo": "⌃⌥⌘D",
      "key": "D",
      "mods": [
        "ctrl",
        "opt",
        "cmd"
      ]
    },
    {
      "title": "Lock Screen",
      "sub": "System",
      "group": "system",
      "combo": "⌃⌥⌘L",
      "key": "L",
      "mods": [
        "ctrl",
        "opt",
        "cmd"
      ]
    },
    {
      "title": "Terminal",
      "sub": "Applications",
      "group": "apps",
      "combo": "⌃⌥⌘T",
      "key": "T",
      "mods": [
        "ctrl",
        "opt",
        "cmd"
      ]
    },
    {
      "title": "Browser",
      "sub": "Applications",
      "group": "apps",
      "combo": "⌃⌥⌘B",
      "key": "B",
      "mods": [
        "ctrl",
        "opt",
        "cmd"
      ]
    }
  ],
  "aliases": [
    {
      "alias": "cb",
      "title": "Clipboard History",
      "group": "Clipboard History"
    },
    {
      "alias": "sn",
      "title": "Search Snippets",
      "group": "Snippets"
    },
    {
      "alias": "em",
      "title": "Search Emoji & Symbols",
      "group": "Emoji"
    },
    {
      "alias": "wl",
      "title": "Left Half",
      "group": "Window Management"
    }
  ]
};

if (typeof module !== "undefined") module.exports = starterHotkeys;
else window.HOTKEYS_DATA = starterHotkeys;
