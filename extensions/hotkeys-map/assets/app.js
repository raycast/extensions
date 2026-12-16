const {
  escHtml,
  safeColor,
  getCanonicalCombo,
  getExactModKey,
  EASY_REACH_KEYS,
  HOME_ROW_KEYS,
  SUGGESTION_KEYS,
  FINGER_DEFS,
  KEY_TO_FINGER,
  getKeyFinger,
  KEYMAP_ORDER,
  KEYMAP_TABLES,
  getPhysicalKeyForKeymap,
  parseRaycastHotkeyValue,
  detectConflicts,
  validateImportedHotkeys
} = window.HotkeysCore;

// Hydrate durable native user-state across rebuilds (stored in ~/Library/Application Support/RaycastHotkeysMap/user-state.json)
(() => {
  const ps = window.__PERSISTED_STATE;
  if (!ps || typeof ps !== "object") return;
  const map = {
    hotkeys: "raycast_hotkeys_custom_v1",
    aliases: "raycast_aliases_custom_v1",
    groups: "raycast_groups_custom_v1",
    ignoredConflicts: "raycast_ignored_conflicts_v1",
    customTitles: "raycast_custom_titles_v1",
    customHkGroups: "raycast_custom_hk_groups_v1",
    customApps: "raycast_custom_app_layers_v1",
    hiddenApps: "raycast_hidden_app_layers_v1",
    practiceStats: "raycast_practice_stats_v1",
    isStarterData: "raycast_is_starter_data_v1",
    hasUserHotkeys: "raycast_has_user_hotkeys_v1"
  };
  Object.entries(map).forEach(([k, lsKey]) => {
    if (ps[k] !== undefined) {
      try { localStorage.setItem(lsKey, JSON.stringify(ps[k])); } catch {}
    }
  });
})();

const STARTER_FLAG_KEY = "raycast_is_starter_data_v1";
const USER_HOTKEYS_FLAG_KEY = "raycast_has_user_hotkeys_v1";
let isStarterData = (() => {
  try {
    const saved = localStorage.getItem(STARTER_FLAG_KEY);
    if (saved !== null) return JSON.parse(saved) === true;
  } catch {}
  return !localStorage.getItem("raycast_hotkeys_custom_v1");
})();
let hasUserHotkeys = (() => {
  try {
    const saved = localStorage.getItem(USER_HOTKEYS_FLAG_KEY);
    if (saved !== null) return JSON.parse(saved) === true;
  } catch {}
  return !isStarterData;
})();

function setStarterData(flag) {
  isStarterData = Boolean(flag);
  try { localStorage.setItem(STARTER_FLAG_KEY, JSON.stringify(isStarterData)); } catch {}
  const banner = document.getElementById("starterBanner");
  if (banner && isStarterData) delete banner.dataset.dismissed;
  updateStarterIndicator();
}

function setHasUserHotkeys(flag) {
  hasUserHotkeys = Boolean(flag);
  try { localStorage.setItem(USER_HOTKEYS_FLAG_KEY, JSON.stringify(hasUserHotkeys)); } catch {}
}

function updateStarterIndicator() {
  const banner = document.getElementById("starterBanner");
  const sub = document.querySelector(".brand .subtitle");
  if (banner && banner.dataset.dismissed !== "1") {
    banner.classList.toggle("show", isStarterData);
  }
  if (sub) {
    sub.textContent = isStarterData
      ? "Interactive macOS keyboard layout (showing example starter shortcuts)"
      : "Interactive macOS keyboard layout for your configured Raycast shortcuts";
  }
}

function persistUserState() {
  updateStarterIndicator();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(HOTKEYS));
    localStorage.setItem(ALIASES_STORAGE_KEY, JSON.stringify(ALIASES));
    localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(GROUPS));
    localStorage.setItem(IGNORED_CONFLICTS_KEY, JSON.stringify([...ignoredConflicts]));
    localStorage.setItem(STARTER_FLAG_KEY, JSON.stringify(isStarterData));
    localStorage.setItem(USER_HOTKEYS_FLAG_KEY, JSON.stringify(hasUserHotkeys));
  } catch {}
  if (window.webkit?.messageHandlers?.saveUserState) {
    try {
      const payload = {
        hotkeys: HOTKEYS,
        aliases: ALIASES,
        groups: GROUPS,
        ignoredConflicts: [...ignoredConflicts],
        hyperIncludeShift: typeof state !== "undefined" ? state.hyperIncludeShift : false,
        hyperKeyPhysical: typeof state !== "undefined" ? state.hyperKeyPhysical : "Caps",
        customTitles: CUSTOM_TITLES,
        customHkGroups: CUSTOM_HK_GROUPS,
        customApps: JSON.parse(localStorage.getItem(CUSTOM_APPS_KEY) || "{}"),
        hiddenApps: JSON.parse(localStorage.getItem("raycast_hidden_app_layers_v1") || "[]"),
        practiceStats: PRACTICE_STATS,
        isStarterData,
        hasUserHotkeys
      };
      window.webkit.messageHandlers.saveUserState.postMessage({ json: JSON.stringify(payload, null, 2) + "\n" });
    } catch {}
  }
  if ((!isStarterData || hasUserHotkeys) && window.webkit?.messageHandlers?.saveHotkeysJson) {
    try {
      window.webkit.messageHandlers.saveHotkeysJson.postMessage({
        json: JSON.stringify({ groups: GROUPS, hotkeys: HOTKEYS, aliases: ALIASES }, null, 2) + "\n"
      });
    } catch {}
  }
}

const DEFAULT_GROUPS = window.HOTKEYS_DATA.groups;

const GROUPS_STORAGE_KEY = "raycast_groups_custom_v1";
let GROUPS = (() => {
  try {
    const saved = localStorage.getItem(GROUPS_STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch {}
  return structuredClone(DEFAULT_GROUPS);
})();

const ALIASES_STORAGE_KEY = "raycast_aliases_custom_v1";
const ALIASES = (() => {
  try {
    const saved = localStorage.getItem(ALIASES_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return structuredClone(window.HOTKEYS_DATA.aliases);
})();

const MACOS_CONFLICT_ENTRIES = [
  { key: "Space", mods: ["cmd"], label: "macOS: Spotlight" },
  { key: "T", mods: ["cmd"], label: "Browsers: New Tab" },
  { key: "I", mods: ["cmd"], label: "Apps: Italic / Get Info" },
  { key: "3", mods: ["shift", "cmd"], label: "macOS: Screenshot Full" },
  { key: "4", mods: ["shift", "cmd"], label: "macOS: Screenshot Area" },
  { key: "5", mods: ["shift", "cmd"], label: "macOS: Screenshot UI" }
];
const MACOS_CONFLICT_BY_CANON = Object.fromEntries(MACOS_CONFLICT_ENTRIES.map(e => [getCanonicalCombo(e), e.label]));

function getOverlapLabel(h) {
  const canon = typeof h === "string" ? "" : getCanonicalCombo(h);
  if (!canon) return null;
  for (const [layerId, layer] of Object.entries(APP_LAYERS)) {
    if (layerId === "macos" || state.activeAppLayers.has(layerId)) {
      const hit = layer.hotkeys.find(oh => getCanonicalCombo(oh) === canon);
      if (hit) return `${layer.name}: ${hit.title}`;
    }
  }
  return MACOS_CONFLICT_BY_CANON[canon] || null;
}

const IGNORED_CONFLICTS_KEY = "raycast_ignored_conflicts_v1";
let ignoredConflicts = new Set((() => {
  try { return JSON.parse(localStorage.getItem(IGNORED_CONFLICTS_KEY) || "[]"); } catch { return []; }
})());

function getConflictId(h, reason) {
  return `${h.title}::${h.combo}::${reason}`;
}

function findConflicts() {
  return detectConflicts({
    hotkeys: HOTKEYS,
    appLayers: APP_LAYERS,
    activeAppLayers: state.activeAppLayers,
    ignoredConflicts,
    macosConflictByCanon: MACOS_CONFLICT_BY_CANON
  });
}

function suggestFreeCombo(h) {
  const used = getAllUsedCombos();
  const candidates = [
    { prefix: "⌃⌥⌘", mods: ["ctrl","opt","cmd"] },
    { prefix: "⌃⌥⇧⌘", mods: ["ctrl","opt","shift","cmd","hyper"] },
    { prefix: "⌃⌥", mods: ["ctrl","opt"] },
    { prefix: "⌥⌘", mods: ["opt","cmd"] }
  ];
  for (const c of candidates) {
    const cand = { key: h.key, mods: c.mods };
    const canon = getCanonicalCombo(cand);
    const combo = `${c.prefix}${h.key}`;
    if (canon && !used.has(canon) && !MACOS_CONFLICT_BY_CANON[canon]) return { combo, mods: c.mods };
  }
  return null;
}
function getAllUsedCombos() {
  const used = new Set();
  HOTKEYS.forEach(x => {
    const c = getCanonicalCombo(x);
    if (c) used.add(c);
  });
  Object.entries(APP_LAYERS).forEach(([layerId, layer]) => {
    if (layerId === "macos" || state.activeAppLayers.has(layerId)) {
      layer.hotkeys.forEach(oh => {
        const c = getCanonicalCombo(oh);
        if (c) used.add(c);
      });
    }
  });
  return used;
}

function suggestBetterBindings(h, limit = 3) {
  const used = getAllUsedCombos();
  const groupItems = HOTKEYS.filter(x => x.group === h.group && x !== h && x.key !== "?");

  // Find dominant modifier pattern & hand balance for this group (muscle memory)
  const modCounts = {};
  let groupLeft = 0, groupRight = 0;
  groupItems.forEach(x => {
    const em = getExactModKey(x);
    if (em && em !== "double") modCounts[em] = (modCounts[em] || 0) + 1;
    if (LEFT_HAND_KEYS.has(x.key)) groupLeft++; else groupRight++;
  });
  const dominantMod = Object.entries(modCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const preferredHand = groupLeft === groupRight ? null : (groupLeft > groupRight ? "left" : "right");

  const modOptionsById = {
    ctrloptcmd: { id: "ctrloptcmd", prefix: "⌃⌥⌘", mods: ["ctrl","opt","cmd"] },
    hyper:      { id: "hyper",      prefix: "⌃⌥⇧⌘", mods: ["ctrl","opt","shift","cmd","hyper"] },
    ctrlopt:    { id: "ctrlopt",    prefix: "⌃⌥",   mods: ["ctrl","opt"] },
    optcmd:     { id: "optcmd",     prefix: "⌥⌘",   mods: ["opt","cmd"] },
    shiftcmd:   { id: "shiftcmd",   prefix: "⇧⌘",   mods: ["shift","cmd"] },
    optshift:   { id: "optshift",   prefix: "⇧⌥",   mods: ["opt","shift"] }
  };

  const primaryHyperId = state.hyperIncludeShift ? "hyper" : "ctrloptcmd";
  const modPoolIds = [...new Set([dominantMod, primaryHyperId, "ctrlopt", "optcmd", "shiftcmd"].filter(id => id && modOptionsById[id]))];

  // Mnemonic letters from command title
  const words = getDisplayTitle(h).toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const wordInitials = new Set(words.map(w => w[0]).filter(Boolean));

  // Key load across all hotkeys
  const keyLoad = {};
  HOTKEYS.forEach(x => { keyLoad[x.key] = (keyLoad[x.key] || 0) + 1; });

  const scored = [];
  const currentCanon = getCanonicalCombo(h);
  for (const modId of modPoolIds) {
    const m = modOptionsById[modId];
    for (const key of SUGGESTION_KEYS) {
      const combo = `${m.prefix}${key}`;
      const cand = { key, mods: m.mods, combo };
      const candCanon = getCanonicalCombo(cand);
      if (candCanon === currentCanon) continue;
      if (used.has(candCanon) || MACOS_CONFLICT_BY_CANON[candCanon]) continue;
      if (getComfort(cand).cls !== "badge-easy") continue;

      let score = 0;
      const reasons = [];
      if (dominantMod && modId === dominantMod) {
        score += 40;
        reasons.push("Group match");
      }
      if (key === h.key) {
        score += 28;
        reasons.push("Same key");
      } else if (wordInitials.has(key)) {
        score += 22;
        reasons.push("Mnemonic");
      }
      if (HOME_ROW_KEYS.has(key)) {
        score += 15;
        reasons.push("Home row");
      }
      if (modId === primaryHyperId) {
        score += 10;
        if (!reasons.includes("Group match")) reasons.push("Hyper");
      }
      if (preferredHand) {
        const isLeft = LEFT_HAND_KEYS.has(key);
        if ((preferredHand === "left" && isLeft) || (preferredHand === "right" && !isLeft)) {
          score += 8;
        }
      }
      if ((keyLoad[key] || 0) >= 2) score -= 6;
      if ((keyLoad[key] || 0) === 0) score += 4;

      if (reasons.length === 0) reasons.push("Easy · Free");
      scored.push({
        key,
        mods: m.mods,
        combo,
        displayCombo: formatCombo(cand),
        reason: reasons.slice(0, 2).join(" · "),
        score
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const picked = [];
  const seenKeys = new Set();
  for (const s of scored) {
    if (picked.length >= limit) break;
    // Prefer distinct keys so suggestions offer real variety
    if (seenKeys.has(s.key) && scored.some(x => !seenKeys.has(x.key))) continue;
    seenKeys.add(s.key);
    picked.push(s);
  }
  return picked;
}

const APP_LAYERS = {
  __proto__: null,
  macos: {
    name: "macOS",
    color: "#94a3b8",
    hotkeys: [
      { title: "Spotlight", sub: "macOS", combo: "⌘Space", key: "Space", mods: ["cmd"] },
      { title: "App Switcher", sub: "macOS", combo: "⌘⇥", key: "Tab", mods: ["cmd"] },
      { title: "Screenshot Full", sub: "macOS", combo: "⇧⌘3", key: "3", mods: ["shift","cmd"] },
      { title: "Screenshot Area", sub: "macOS", combo: "⇧⌘4", key: "4", mods: ["shift","cmd"] },
      { title: "Screenshot UI", sub: "macOS", combo: "⇧⌘5", key: "5", mods: ["shift","cmd"] },
      { title: "Lock Screen", sub: "macOS", combo: "⌃⌘Q", key: "Q", mods: ["ctrl","cmd"] },
      { title: "Force Quit", sub: "macOS", combo: "⌥⌘Esc", key: "Escape", mods: ["opt","cmd"] }
    ]
  },
  vscode: {
    name: "VS Code",
    color: "#38bdf8",
    hotkeys: [
      { title: "Command Palette", sub: "VS Code", combo: "⇧⌘P", key: "P", mods: ["shift","cmd"] },
      { title: "Quick Open File", sub: "VS Code", combo: "⌘P", key: "P", mods: ["cmd"] },
      { title: "Toggle Terminal", sub: "VS Code", combo: "⌃`", key: "`", mods: ["ctrl"] },
      { title: "Toggle Sidebar", sub: "VS Code", combo: "⌘B", key: "B", mods: ["cmd"] },
      { title: "Search in Files", sub: "VS Code", combo: "⇧⌘F", key: "F", mods: ["shift","cmd"] },
      { title: "Format Document", sub: "VS Code", combo: "⇧⌥F", key: "F", mods: ["shift","opt"] }
    ]
  },
  warp: {
    name: "Warp",
    color: "#2dd4bf",
    hotkeys: [
      { title: "Split Pane Right", sub: "Warp", combo: "⌘D", key: "D", mods: ["cmd"] },
      { title: "Split Pane Down", sub: "Warp", combo: "⇧⌘D", key: "D", mods: ["shift","cmd"] },
      { title: "Command Search", sub: "Warp", combo: "⌃R", key: "R", mods: ["ctrl"] },
      { title: "Workflows", sub: "Warp", combo: "⌃⇧R", key: "R", mods: ["ctrl","shift"] },
      { title: "Clear Buffer", sub: "Warp", combo: "⌘K", key: "K", mods: ["cmd"] }
    ]
  },
  zen: {
    name: "Zen Browser",
    color: "#fb923c",
    hotkeys: [
      { title: "New Tab", sub: "Zen", combo: "⌘T", key: "T", mods: ["cmd"] },
      { title: "Close Tab", sub: "Zen", combo: "⌘W", key: "W", mods: ["cmd"] },
      { title: "Reopen Closed Tab", sub: "Zen", combo: "⇧⌘T", key: "T", mods: ["shift","cmd"] },
      { title: "Toggle Sidebar", sub: "Zen", combo: "⌥⌘S", key: "S", mods: ["opt","cmd"] },
      { title: "Focus URL Bar", sub: "Zen", combo: "⌘L", key: "L", mods: ["cmd"] }
    ]
  }
};

function getSameHandStrain(h) {
  return window.HotkeysCore.getSameHandStrain(h, {
    hyperKeyPhysical: state.hyperKeyPhysical,
    hyperIncludeShift: state.hyperIncludeShift,
    keymap: state.keymap
  });
}

function getComfort(h) {
  return window.HotkeysCore.getComfort(h, state.hyperIncludeShift);
}

function getModFilters() {
  if (state.hyperIncludeShift) {
    return [
      { id: "all",       label: "All Combos" },
      { id: "hyper",     label: "✦ Hyper (⌃⌥⇧⌘)" },
      { id: "ctrloptcmd",label: "⌃⌥⌘" },
      { id: "ctrlopt",   label: "⌃⌥" },
      { id: "shiftcmd",  label: "⇧⌘" },
      { id: "optcmd",    label: "⌥⌘" },
      { id: "optshift",  label: "⇧⌥" },
      { id: "cmd",       label: "⌘ only" },
      { id: "opt",       label: "⌥ only" },
      { id: "ctrl",      label: "⌃ only" },
      { id: "double",    label: "Double-Tap (×2)" }
    ];
  }
  return [
    { id: "all",       label: "All Combos" },
    { id: "ctrloptcmd",label: "✦ Hyper (⌃⌥⌘)" },
    { id: "hyper",     label: "✦⇧ Hyper+Shift" },
    { id: "ctrlopt",   label: "⌃⌥" },
    { id: "shiftcmd",  label: "⇧⌘" },
    { id: "optcmd",    label: "⌥⌘" },
    { id: "optshift",  label: "⇧⌥" },
    { id: "cmd",       label: "⌘ only" },
    { id: "opt",       label: "⌥ only" },
    { id: "ctrl",      label: "⌃ only" },
    { id: "double",    label: "Double-Tap (×2)" }
  ];
}

function getModFilterKeys(filterId) {
  const side = state.modSide; // "any" | "left" | "right"
  const pick = (l, r) => side === "left" ? [l] : side === "right" ? [r] : [l, r];
  const hkKey = state.hyperKeyPhysical || "Caps";
  const baseHyper = ["Ctrl", ...pick("OptL","OptR"), ...pick("CmdL","CmdR")];
  const baseHyperShift = [...baseHyper, ...pick("ShiftL","ShiftR")];
  const map = {
    hyper: state.hyperIncludeShift
      ? { primary: [hkKey], base: baseHyperShift }
      : { primary: [hkKey, ...pick("ShiftL","ShiftR")], base: baseHyper },
    ctrloptcmd: state.hyperIncludeShift
      ? { primary: baseHyper, base: [] }
      : { primary: [hkKey], base: baseHyper },
    ctrlopt:    { primary: ["Ctrl", ...pick("OptL","OptR")], base: [] },
    shiftcmd:   { primary: [...pick("ShiftL","ShiftR"), ...pick("CmdL","CmdR")], base: [] },
    optcmd:     { primary: [...pick("OptL","OptR"), ...pick("CmdL","CmdR")], base: [] },
    optshift:   { primary: [...pick("OptL","OptR"), ...pick("ShiftL","ShiftR")], base: [] },
    cmd:        { primary: pick("CmdL","CmdR"), base: [] },
    opt:        { primary: pick("OptL","OptR"), base: [] },
    ctrl:       { primary: ["Ctrl"], base: [] },
    double:     { primary: ["Ctrl", ...pick("OptL","OptR"), ...pick("CmdL","CmdR")], base: [] }
  };
  return map[filterId] || { primary: [], base: [] };
}

function formatCombo(h) {
  return window.HotkeysCore.formatCombo(h, state.hyperIncludeShift);
}

const DEFAULT_HOTKEYS = window.HOTKEYS_DATA.hotkeys;

const STORAGE_KEY = "raycast_hotkeys_custom_v1";
let HOTKEYS = (() => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch {}
  return structuredClone(DEFAULT_HOTKEYS);
})();

const NUMPAD_KEYS = [
  { id: "NumClear", label: "⌧", small: true }, { id: "NumEqual", label: "=" }, { id: "NumDivide", label: "/" }, { id: "NumMultiply", label: "*" },
  { id: "Num7", label: "7" }, { id: "Num8", label: "8" }, { id: "Num9", label: "9" }, { id: "NumAdd", label: "+", cls: "num-plus" },
  { id: "Num4", label: "4" }, { id: "Num5", label: "5" }, { id: "Num6", label: "6" },
  { id: "Num1", label: "1" }, { id: "Num2", label: "2" }, { id: "Num3", label: "3" }, { id: "NumEnter", label: "⌤", small: true, cls: "num-enter" },
  { id: "Num0", label: "0", cls: "num-zero" }, { id: "NumDecimal", label: "." }
];

const FN_ROW = [
  { id: "Escape", label: "esc", w: 1.3, small: true },
  { id: "F1", label: "F1", small: true }, { id: "F2", label: "F2", small: true },
  { id: "F3", label: "F3", small: true }, { id: "F4", label: "F4", small: true },
  { id: "F5", label: "F5", small: true }, { id: "F6", label: "F6", small: true },
  { id: "F7", label: "F7", small: true }, { id: "F8", label: "F8", small: true },
  { id: "F9", label: "F9", small: true }, { id: "F10", label: "F10", small: true },
  { id: "F11", label: "F11", small: true }, { id: "F12", label: "F12", small: true }
];

const ROWS_ANSI = [
  [
    { id: "`", label: "`", w: 1 }, { id: "1", label: "1" }, { id: "2", label: "2" },
    { id: "3", label: "3" }, { id: "4", label: "4" }, { id: "5", label: "5" },
    { id: "6", label: "6" }, { id: "7", label: "7" }, { id: "8", label: "8" },
    { id: "9", label: "9" }, { id: "0", label: "0" }, { id: "-", label: "-" },
    { id: "=", label: "=" }, { id: "Backspace", label: "⌫", w: 1.8, small: true }
  ],
  [
    { id: "Tab", label: "⇥", w: 1.5, small: true },
    { id: "Q", label: "Q" }, { id: "W", label: "W" }, { id: "E", label: "E" },
    { id: "R", label: "R" }, { id: "T", label: "T" }, { id: "Y", label: "Y" },
    { id: "U", label: "U" }, { id: "I", label: "I" }, { id: "O", label: "O" },
    { id: "P", label: "P" }, { id: "[", label: "[" }, { id: "]", label: "]" },
    { id: "\\", label: "\\", w: 1.3 }
  ],
  [
    { id: "Caps", label: "⇪ Hyper", w: 1.8, small: true },
    { id: "A", label: "A" }, { id: "S", label: "S" }, { id: "D", label: "D" },
    { id: "F", label: "F" }, { id: "G", label: "G" }, { id: "H", label: "H" },
    { id: "J", label: "J" }, { id: "K", label: "K" }, { id: "L", label: "L" },
    { id: ";", label: ";" }, { id: "'", label: "'" },
    { id: "Enter", label: "↵", w: 2.0, small: true }
  ],
  [
    { id: "ShiftL", label: "⇧", w: 2.3, small: true },
    { id: "Z", label: "Z" }, { id: "X", label: "X" }, { id: "C", label: "C" },
    { id: "V", label: "V" }, { id: "B", label: "B" }, { id: "N", label: "N" },
    { id: "M", label: "M" }, { id: ",", label: "," }, { id: ".", label: "." },
    { id: "/", label: "/" },
    { id: "ShiftR", label: "⇧", w: 2.5, small: true }
  ],
  [
    { id: "fn", label: "fn", w: 1.1, small: true },
    { id: "Ctrl", label: "⌃", w: 1.15, small: true },
    { id: "OptL", label: "⌥", w: 1.15, small: true },
    { id: "CmdL", label: "⌘", w: 1.4, small: true },
    { id: "Space", label: "Space", w: 5.0, small: true },
    { id: "CmdR", label: "⌘", w: 1.4, small: true },
    { id: "OptR", label: "⌥", w: 1.15, small: true },
    { id: "ARROWS", type: "arrows" }
  ]
];

const ROWS_ISO = [
  [
    { id: "§", label: "§", w: 1 }, { id: "1", label: "1" }, { id: "2", label: "2" },
    { id: "3", label: "3" }, { id: "4", label: "4" }, { id: "5", label: "5" },
    { id: "6", label: "6" }, { id: "7", label: "7" }, { id: "8", label: "8" },
    { id: "9", label: "9" }, { id: "0", label: "0" }, { id: "-", label: "-" },
    { id: "=", label: "=" }, { id: "Backspace", label: "⌫", w: 1.8, small: true }
  ],
  [
    { id: "Tab", label: "⇥", w: 1.5, small: true },
    { id: "Q", label: "Q" }, { id: "W", label: "W" }, { id: "E", label: "E" },
    { id: "R", label: "R" }, { id: "T", label: "T" }, { id: "Y", label: "Y" },
    { id: "U", label: "U" }, { id: "I", label: "I" }, { id: "O", label: "O" },
    { id: "P", label: "P" }, { id: "[", label: "[" }, { id: "]", label: "]" },
    { id: "Enter", label: "↵", w: 1.3, small: true }
  ],
  [
    { id: "Caps", label: "⇪ Hyper", w: 1.8, small: true },
    { id: "A", label: "A" }, { id: "S", label: "S" }, { id: "D", label: "D" },
    { id: "F", label: "F" }, { id: "G", label: "G" }, { id: "H", label: "H" },
    { id: "J", label: "J" }, { id: "K", label: "K" }, { id: "L", label: "L" },
    { id: ";", label: ";" }, { id: "'", label: "'" }, { id: "\\", label: "\\" },
    { id: "Enter2", label: "↵", w: 1.0, small: true }
  ],
  [
    { id: "ShiftL", label: "⇧", w: 1.3, small: true },
    { id: "`", label: "`", w: 1.0 },
    { id: "Z", label: "Z" }, { id: "X", label: "X" }, { id: "C", label: "C" },
    { id: "V", label: "V" }, { id: "B", label: "B" }, { id: "N", label: "N" },
    { id: "M", label: "M" }, { id: ",", label: "," }, { id: ".", label: "." },
    { id: "/", label: "/" },
    { id: "ShiftR", label: "⇧", w: 2.5, small: true }
  ],
  [
    { id: "fn", label: "fn", w: 1.1, small: true },
    { id: "Ctrl", label: "⌃", w: 1.15, small: true },
    { id: "OptL", label: "⌥", w: 1.15, small: true },
    { id: "CmdL", label: "⌘", w: 1.4, small: true },
    { id: "Space", label: "Space", w: 5.0, small: true },
    { id: "CmdR", label: "⌘", w: 1.4, small: true },
    { id: "OptR", label: "⌥", w: 1.15, small: true },
    { id: "ARROWS", type: "arrows" }
  ]
];

function mapKeyForKeymap(k) {
  return window.HotkeysCore.mapKeyForKeymap(k, state.keymap);
}

const NON_BINDABLE = new Set(["fn", "Caps", "ShiftL", "ShiftR", "CmdR", "OptR", "Enter2"]);

const state = {
  activeGroups: new Set(Object.keys(GROUPS)),
  modFilter: "all",
  search: "",
  selectedKey: null,
  heatmap: false,
  freeKeyMode: false,
  strainMode: false,
  hyperIncludeShift: window.__PERSISTED_STATE?.hyperIncludeShift === true,
  hyperKeyPhysical: typeof window.__PERSISTED_STATE?.hyperKeyPhysical === "string" ? window.__PERSISTED_STATE.hyperKeyPhysical : "Caps",
  layout: "ANSI",
  keymap: "QWERTY",   // "QWERTY" | "QWERTZ" | "AZERTY" | "Dvorak" | "Colemak"
  profile: "macbook", // "macbook" | "tkl" | "full"
  modSide: "any",     // "any" | "left" | "right"
  liveTest: false,
  activeTab: "hotkeys",
  activeAppLayers: new Set(),
  pinningIndex: null,
  rebindingIndex: null,
  draggingIndex: null,
  rebindPickerMods: new Set(["ctrl", "opt", "cmd"]),
  theme: "dark"
};

function applyHashParams(hashStr) {
  const params = new URLSearchParams((hashStr || "").replace(/^#/, ""));
  if (params.get("mod")) state.modFilter = params.get("mod");
  if (params.get("free") === "1") state.freeKeyMode = true;
  if (params.get("heat") === "1") state.heatmap = true;
  if (params.get("strain") === "1") state.strainMode = true;
  if (params.get("layout") === "ISO" || params.get("layout") === "ANSI") state.layout = params.get("layout");
  if (KEYMAP_ORDER.includes(params.get("keymap"))) state.keymap = params.get("keymap");
  if (["macbook","tkl","full"].includes(params.get("profile"))) state.profile = params.get("profile");
  if (["any","left","right"].includes(params.get("side"))) state.modSide = params.get("side");
  if (params.get("hyperShift") === "1") state.hyperIncludeShift = true;
  if (params.get("key")) state.selectedKey = params.get("key");
  if (params.get("theme") === "light" || params.get("theme") === "dark") {
    state.theme = params.get("theme");
    document.documentElement.setAttribute("data-theme", state.theme);
  }
}

function syncKeyboardControlLabels() {
  document.getElementById("freeKeyBtn").classList.toggle("active", state.freeKeyMode);
  document.getElementById("heatmapBtn").classList.toggle("active", state.heatmap);
  document.getElementById("strainBtn").classList.toggle("active", state.strainMode);
  document.getElementById("layoutBtn").textContent = state.layout;
  document.getElementById("keymapBtn").textContent = `Keymap: ${state.keymap}`;
  document.getElementById("keymapBtn").classList.toggle("active", state.keymap !== "QWERTY");
  document.getElementById("profileBtn").textContent = PROFILE_LABELS[state.profile];
  document.getElementById("profileBtn").classList.toggle("active", state.profile !== "macbook");
  document.getElementById("sideBtn").textContent = SIDE_LABELS[state.modSide];
  document.getElementById("sideBtn").classList.toggle("active", state.modSide !== "any");
  document.getElementById("hyperModeBtn").textContent = state.hyperIncludeShift ? "Hyper: ⌃⌥⇧⌘" : "Hyper: ⌃⌥⌘";
  document.getElementById("themeBtn").textContent = state.theme === "dark" ? "Light Mode" : "Dark Mode";
}

function loadStateFromHash() {
  applyHashParams(location.hash);
}

window.__onSelectKeyHash = hash => {
  applyHashParams(hash);
  syncKeyboardControlLabels();
  render();
};

function syncStateToHash() {
  const params = new URLSearchParams();
  if (state.modFilter !== "all") params.set("mod", state.modFilter);
  if (state.freeKeyMode) params.set("free", "1");
  if (state.heatmap) params.set("heat", "1");
  if (state.strainMode) params.set("strain", "1");
  if (state.layout !== "ANSI") params.set("layout", state.layout);
  if (state.keymap !== "QWERTY") params.set("keymap", state.keymap);
  if (state.profile !== "macbook") params.set("profile", state.profile);
  if (state.modSide !== "any") params.set("side", state.modSide);
  if (state.hyperIncludeShift) params.set("hyperShift", "1");
  if (state.theme !== "dark") params.set("theme", state.theme);
  const h = params.toString();
  history.replaceState(null, "", h ? "#" + h : location.pathname + location.search);
}

function getAppOverlayHotkeys() {
  const out = [];
  state.activeAppLayers.forEach(layerId => {
    const layer = APP_LAYERS[layerId];
    if (!layer) return;
    layer.hotkeys.forEach(h => {
      if (matchesModFilter(h, state.modFilter)) out.push({ ...h, _appLayer: layer });
    });
  });
  return out;
}

function matchesModFilter(h, modFilter) {
  if (modFilter === "all") return true;
  return getExactModKey(h) === modFilter;
}

function getFilteredHotkeys() {
  const q = state.search.trim().toLowerCase();
  const combo = q && typeof keyboardMap !== "undefined" && keyboardMap.parseComboQuery
    ? keyboardMap.parseComboQuery(q, state.hyperIncludeShift)
    : undefined;
  return HOTKEYS.filter(h => {
    if (!state.activeGroups.has(h.group)) return false;
    if (!matchesModFilter(h, state.modFilter)) return false;
    if (combo) {
      if (getCanonicalCombo(h) !== combo) return false;
    } else if (q) {
      const hay = `${getDisplayTitle(h)} ${h.title} ${h.sub} ${h.combo} ${GROUPS[h.group]?.name || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderGroups() {
  const el = document.getElementById("groupPills");
  el.innerHTML = "";
  Object.entries(GROUPS).forEach(([id, g]) => {
    const count = HOTKEYS.filter(h => !h.cleared && h.group === id).length;
    const col = safeColor(g.color);
    const pill = document.createElement("button");
    pill.className = `group-pill ${state.activeGroups.has(id) ? "" : "off"}`;
    pill.innerHTML = `<span class="dot" style="background:${col}; box-shadow:0 0 8px ${col}88"></span>${escHtml(g.name)}<span class="count">${count}</span>`;
    pill.onclick = () => {
      if (state.activeGroups.has(id)) state.activeGroups.delete(id);
      else state.activeGroups.add(id);
      render();
    };
    el.appendChild(pill);
  });
}

function renderAppLayers() {
  const el = document.getElementById("appLayerPills");
  el.innerHTML = "";
  Object.entries(APP_LAYERS).forEach(([id, layer]) => {
    const btn = document.createElement("button");
    btn.className = `mod-pill ${state.activeAppLayers.has(id) ? "active" : ""}`;
    btn.style.display = "inline-flex";
    btn.style.alignItems = "center";
    btn.style.gap = "6px";
    btn.innerHTML = `<span>${escHtml(layer.name)}</span><span class="rm-layer" title="Remove ${escHtml(layer.name)} layer" style="opacity:0.55;font-size:13px;line-height:1;padding:0 1px">×</span>`;
    btn.onclick = () => {
      if (state.activeAppLayers.has(id)) state.activeAppLayers.delete(id);
      else state.activeAppLayers.add(id);
      render();
    };
    btn.querySelector(".rm-layer").onclick = e => {
      e.stopPropagation();
      delete APP_LAYERS[id];
      state.activeAppLayers.delete(id);
      try {
        const saved = JSON.parse(localStorage.getItem(CUSTOM_APPS_KEY) || "{}");
        delete saved[id];
        localStorage.setItem(CUSTOM_APPS_KEY, JSON.stringify(saved));
        const hidden = new Set(JSON.parse(localStorage.getItem("raycast_hidden_app_layers_v1") || "[]"));
        hidden.add(id);
        localStorage.setItem("raycast_hidden_app_layers_v1", JSON.stringify([...hidden]));
      } catch {}
      persistUserState();
      render();
    };
    el.appendChild(btn);
  });
  const drafts = HOTKEYS.filter(h => h.draft);
  const copyBtn = document.getElementById("copyDraftsBtn");
  copyBtn.style.display = drafts.length ? "inline-block" : "none";
  copyBtn.textContent = `Copy Drafts (${drafts.length})`;
}

function renderMods() {
  const el = document.getElementById("modPills");
  el.innerHTML = "";
  getModFilters().forEach(m => {
    const btn = document.createElement("button");
    btn.className = `mod-pill ${state.modFilter === m.id ? "active" : ""}`;
    btn.textContent = m.label;
    btn.onclick = () => {
      state.modFilter = m.id;
      render();
    };
    el.appendChild(btn);
  });
}

const DROP_MOD_PRESETS = {
  hyper:      { prefix: "⌃⌥⇧⌘", mods: ["ctrl","opt","shift","cmd","hyper"] },
  ctrloptcmd: { prefix: "⌃⌥⌘",  mods: ["ctrl","opt","cmd"] },
  ctrlopt:    { prefix: "⌃⌥",   mods: ["ctrl","opt"] },
  shiftcmd:   { prefix: "⇧⌘",   mods: ["shift","cmd"] },
  optcmd:     { prefix: "⌥⌘",   mods: ["opt","cmd"] },
  optshift:   { prefix: "⇧⌥",   mods: ["opt","shift"] },
  cmd:        { prefix: "⌘",    mods: ["cmd"] },
  opt:        { prefix: "⌥",    mods: ["opt"] },
  ctrl:       { prefix: "⌃",    mods: ["ctrl"] }
};

function buildDropCandidate(h, targetKeyId) {
  let mods = Array.isArray(h.mods) ? h.mods.filter(m => ["ctrl","opt","shift","cmd"].includes(m)) : [];
  if (mods.length === 0) {
    const fallback = DROP_MOD_PRESETS[state.modFilter] || (state.hyperIncludeShift ? DROP_MOD_PRESETS.hyper : DROP_MOD_PRESETS.ctrloptcmd);
    mods = fallback.mods.filter(m => ["ctrl","opt","shift","cmd"].includes(m));
  }
  let prefix = "";
  if (mods.includes("ctrl")) prefix += "⌃";
  if (mods.includes("opt")) prefix += "⌥";
  if (mods.includes("shift")) prefix += "⇧";
  if (mods.includes("cmd")) prefix += "⌘";
  const finalMods = [...mods];
  if (mods.includes("ctrl") && mods.includes("opt") && mods.includes("shift") && mods.includes("cmd")) {
    finalMods.push("hyper");
  }
  return { key: targetKeyId, mods: finalMods, combo: `${prefix}${targetKeyId}` };
}

function getDropConflictLabel(candidate, sourceIdx) {
  const canon = getCanonicalCombo(candidate);
  if (!canon) return null;
  const dup = HOTKEYS.find((other, idx) => idx !== sourceIdx && !other.cleared && getCanonicalCombo(other) === canon);
  if (dup) return `Duplicate: ${getDisplayTitle(dup)}`;
  return getOverlapLabel(candidate);
}

function clearDragHighlights() {
  document.querySelectorAll(".key.drop-target, .key.drop-conflict").forEach(n => {
    n.classList.remove("drop-target", "drop-conflict");
  });
  document.getElementById("keyTooltip").style.display = "none";
}

function makeKeyEl(k, byKey, maxCount) {
  const matches = byKey.bindings[k.id] || [];
  const occupied = byKey.occupied[k.id] || [];
  const el = document.createElement("div");
  el.className = "key";
  el.dataset.keyId = k.id;
  if (k.w) el.style.setProperty("--w", k.w);
  if (state.selectedKey === k.id) el.classList.add("selected");

  const heldMods = getModFilterKeys(state.modFilter);
  const isHeldMod = heldMods.primary.includes(k.id);
  const isHyperBase = !isHeldMod && heldMods.base.includes(k.id);

  const hasFilter = state.search.trim() !== "" || state.modFilter !== "all" || state.activeGroups.size < Object.keys(GROUPS).length;
  if (isHeldMod) {
    el.classList.add("mod-held");
  } else if (isHyperBase) {
    el.classList.add("mod-hyper-base");
  } else if (state.freeKeyMode) {
    if (occupied.length === 0 && !NON_BINDABLE.has(k.id)) {
      el.classList.add("free-key");
      if (EASY_REACH_KEYS.has(k.id)) el.classList.add("reach-easy");
    } else {
      el.classList.add("dimmed");
    }
  } else if (matches.length === 0 && hasFilter) {
    el.classList.add("dimmed");
  }

  if (matches.length > 0 && !state.freeKeyMode) {
    if (state.strainMode) {
      const strains = matches.map(getSameHandStrain).filter(Boolean);
      const hasHigh = strains.some(s => s.level === "high");
      const hasMed = strains.some(s => s.level === "med");
      if (hasHigh) {
        el.style.background = "linear-gradient(180deg, rgba(248,113,113,0.34) 0%, rgba(239,68,68,0.14) 100%)";
        el.style.borderColor = "rgba(248,113,113,0.85)";
      } else if (hasMed) {
        el.style.background = "linear-gradient(180deg, rgba(251,191,36,0.28) 0%, rgba(245,158,11,0.1) 100%)";
        el.style.borderColor = "rgba(251,191,36,0.78)";
      } else {
        el.style.background = "linear-gradient(180deg, rgba(16,185,129,0.24) 0%, rgba(16,185,129,0.08) 100%)";
        el.style.borderColor = "rgba(52,211,153,0.65)";
      }
    } else if (state.heatmap) {
      const intensity = Math.min(1, matches.length / Math.max(1, maxCount));
      el.style.background = `linear-gradient(180deg, rgba(255,99,99,${0.18 + intensity * 0.55}) 0%, rgba(255,59,92,${0.1 + intensity * 0.4}) 100%)`;
      el.style.borderColor = `rgba(255,99,99,${0.4 + intensity * 0.5})`;
    } else {
      const primaryColor = safeColor((GROUPS[matches[0].group] || {}).color);
      el.style.borderColor = `${primaryColor}88`;
      el.style.background = `linear-gradient(180deg, ${primaryColor}22 0%, var(--key-bg) 100%)`;
    }
  }

  const appOverlays = byKey.overlays[k.id] || [];
  if (appOverlays.length > 0 && matches.length === 0 && !state.freeKeyMode) {
    el.classList.add("app-overlay");
    el.style.borderColor = safeColor(appOverlays[0]._appLayer.color);
  }

  const hasConflict = byKey.conflictKeys.has(k.id);
  const uniqueColors = [...new Set(matches.map(m => safeColor((GROUPS[m.group] || {}).color)))];
  const dotsHtml = state.freeKeyMode ? "" : uniqueColors.map(c => `<span class="key-dot" style="background:${c}; color:${c}"></span>`).join("");
  const badgeHtml = (matches.length > 0 || appOverlays.length > 0)
    ? `<span class="key-badge">${matches.length || ""}${appOverlays.length ? `<span class="app-tag">${escHtml(appOverlays[0]._appLayer.name)}</span>` : ""}${hasConflict ? '<span class="conflict-dot" title="Shortcut conflict">⚠</span>' : ''}</span>`
    : "";
  const keyFinger = getKeyFinger(k.id, state.keymap);
  const strainSub = state.strainMode && matches.length > 0
    ? (() => {
        const st = matches.map(getSameHandStrain).filter(Boolean);
        const top = st.find(s => s.level === "high") || st[0];
        const col = top ? (top.level === "high" ? "#fca5a5" : "#fbbf24") : "#34d399";
        return `<div class="key-sub" style="color:${col};font-weight:600">${top ? escHtml(top.label) : escHtml(keyFinger ? keyFinger.label : "Balanced")}</div>`;
      })()
    : (state.strainMode && keyFinger ? `<div class="key-sub" style="opacity:0.6">${escHtml(keyFinger.label)}</div>` : null);
  const subHtml = isHyperBase && matches.length === 0
    ? `<div class="key-sub" style="color:rgba(251,191,36,0.72)">✦ base</div>`
    : strainSub !== null
    ? strainSub
    : state.freeKeyMode
    ? (occupied.length === 0 && !NON_BINDABLE.has(k.id) ? `<div class="key-sub">${EASY_REACH_KEYS.has(k.id) ? "★ Easy" : "Free"}</div>` : "")
    : (matches.length === 1 ? `<div class="key-sub">${escHtml(getDisplayTitle(matches[0]))}</div>` : (matches.length > 1 ? `<div class="key-sub">${matches.length} shortcuts</div>` : ""));

  el.innerHTML = `
    <div class="key-label ${k.small ? "small" : ""}">
      <span>${escHtml(k.label)}</span>
      ${badgeHtml}
    </div>
    <div>
      <div class="key-dots">${dotsHtml}</div>
      ${subHtml}
    </div>
  `;

  el.onmouseenter = e => {
    if (matches.length === 0 && appOverlays.length === 0) return;
    const tt = document.getElementById("keyTooltip");
    const raycastRows = matches.map(m => {
      const col = safeColor((GROUPS[m.group] || {}).color);
      return `<div class="tt-row"><div class="tt-left"><span class="key-dot" style="background:${col}; color:${col}"></span><span class="tt-name">${escHtml(getDisplayTitle(m))}</span></div><span class="kbd-combo" style="padding:2px 6px;font-size:11px">${escHtml(formatCombo(m))}</span></div>`;
    });
    const appRows = appOverlays.map(oh => {
      const col = safeColor(oh._appLayer.color);
      return `<div class="tt-row"><div class="tt-left"><span class="key-dot" style="background:${col}; color:${col}"></span><span class="tt-name">${escHtml(oh._appLayer.name)}: ${escHtml(oh.title)}</span></div><span class="kbd-combo" style="padding:2px 6px;font-size:11px">${escHtml(oh.combo)}</span></div>`;
    });
    tt.innerHTML = [...raycastRows, ...appRows].join("");
    tt.style.display = "flex";
    const rect = el.getBoundingClientRect();
    tt.style.left = Math.min(window.innerWidth - 290, Math.max(10, rect.left)) + "px";
    tt.style.top = Math.max(10, rect.top - tt.offsetHeight - 8) + "px";
  };
  el.onmouseleave = () => {
    document.getElementById("keyTooltip").style.display = "none";
  };

  const isDropBindable = !NON_BINDABLE.has(k.id) && !["CmdL","CmdR","OptL","OptR","Ctrl"].includes(k.id);
  if (isDropBindable) {
    el.ondragover = e => {
      if (state.draggingIndex === null) return;
      const src = HOTKEYS[state.draggingIndex];
      if (!src) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const cand = buildDropCandidate(src, k.id);
      const conflict = getDropConflictLabel(cand, state.draggingIndex);
      const comfort = getComfort(cand);
      el.classList.toggle("drop-conflict", !!conflict);
      el.classList.toggle("drop-target", !conflict);

      const tt = document.getElementById("keyTooltip");
      const statusHtml = conflict
        ? `<span class="badge-mini badge-warn">⚠ ${escHtml(conflict)}</span>`
        : `<span class="badge-mini ${comfort.cls}">${comfort.label} · Free</span>`;
      tt.innerHTML = `<div class="tt-row"><span class="tt-name">Drop <strong>${escHtml(getDisplayTitle(src))}</strong> → <span class="kbd-combo" style="padding:1px 5px;font-size:11px">${escHtml(formatCombo(cand))}</span></span></div><div class="tt-row">${statusHtml}</div>`;
      tt.style.display = "flex";
      const rect = el.getBoundingClientRect();
      tt.style.left = Math.min(window.innerWidth - 290, Math.max(10, rect.left)) + "px";
      tt.style.top = Math.max(10, rect.top - tt.offsetHeight - 8) + "px";
    };
    el.ondragleave = () => {
      el.classList.remove("drop-target", "drop-conflict");
    };
    el.ondrop = e => {
      if (state.draggingIndex === null) return;
      e.preventDefault();
      const srcIdx = state.draggingIndex;
      const src = HOTKEYS[srcIdx];
      state.draggingIndex = null;
      clearDragHighlights();
      if (!src) return;
      const cand = buildDropCandidate(src, k.id);
      applyRebind(srcIdx, cand);
    };
  }

  el.onclick = () => {
    if (state.rebindingIndex !== null && !NON_BINDABLE.has(k.id) && !["CmdL","CmdR","OptL","OptR","Ctrl"].includes(k.id)) {
      const mSet = state.rebindPickerMods;
      if (mSet.size > 0) {
        const mods = [];
        let prefix = "";
        if (mSet.has("ctrl"))  { mods.push("ctrl");  prefix += "⌃"; }
        if (mSet.has("opt"))   { mods.push("opt");   prefix += "⌥"; }
        if (mSet.has("shift")) { mods.push("shift"); prefix += "⇧"; }
        if (mSet.has("cmd"))   { mods.push("cmd");   prefix += "⌘"; }
        if (mSet.has("ctrl") && mSet.has("opt") && mSet.has("shift") && mSet.has("cmd")) mods.push("hyper");
        const targetIdx = state.rebindingIndex;
        state.rebindingIndex = null;
        applyRebind(targetIdx, { key: k.id, mods, combo: `${prefix}${k.id}` });
        return;
      }
    }
    if (state.freeKeyMode && occupied.length === 0 && !NON_BINDABLE.has(k.id)) {
      openDraftModal(k.id);
      return;
    }
    state.selectedKey = state.selectedKey === k.id ? null : k.id;
    render();
  };

  return el;
}

function renderKeyboard(filtered) {
  const byKey = {
    bindings: Object.create(null),
    overlays: Object.create(null),
    occupied: Object.create(null),
    conflictKeys: new Set()
  };
  const visibleSet = new Set(filtered);
  filtered.forEach(h => {
    if (h.cleared || !h.key) return;
    if (!byKey.bindings[h.key]) byKey.bindings[h.key] = [];
    byKey.bindings[h.key].push(h);
  });
  HOTKEYS.forEach(h => {
    if (h.cleared || !h.key) return;
    if (!matchesModFilter(h, state.modFilter)) return;
    if (!byKey.occupied[h.key]) byKey.occupied[h.key] = [];
    byKey.occupied[h.key].push(h);
  });
  getAppOverlayHotkeys().forEach(oh => {
    if (!byKey.overlays[oh.key]) byKey.overlays[oh.key] = [];
    byKey.overlays[oh.key].push(oh);
  });
  findConflicts().forEach(c => {
    if (visibleSet.has(c.h) && c.h.key) byKey.conflictKeys.add(c.h.key);
  });
  const maxCount = Math.max(1, ...Object.values(byKey.bindings).map(a => a.length));

  const kb = document.getElementById("keyboard");
  kb.innerHTML = "";

  const baseRows = state.layout === "ISO" ? ROWS_ISO : ROWS_ANSI;
  const rows = state.profile === "macbook" ? baseRows : [FN_ROW, ...baseRows];
  rows.forEach(row => {
    const rowEl = document.createElement("div");
    rowEl.className = "kb-row";
    row.forEach(k => {
      if (k.type === "arrows") {
        const cluster = document.createElement("div");
        cluster.className = "arrow-cluster";
        [
          { id: "ArrowUp", label: "↑", cls: "arrow-up" },
          { id: "ArrowLeft", label: "←", cls: "arrow-left" },
          { id: "ArrowDown", label: "↓", cls: "arrow-down" },
          { id: "ArrowRight", label: "→", cls: "arrow-right" }
        ].forEach(ak => {
          const aEl = makeKeyEl(ak, byKey, maxCount);
          aEl.classList.add(ak.cls);
          cluster.appendChild(aEl);
        });
        rowEl.appendChild(cluster);
      } else {
        rowEl.appendChild(makeKeyEl(mapKeyForKeymap(k), byKey, maxCount));
      }
    });
    kb.appendChild(rowEl);
  });

  const numpadEl = document.getElementById("numpad");
  if (state.profile === "full") {
    numpadEl.style.display = "grid";
    numpadEl.innerHTML = "";
    NUMPAD_KEYS.forEach(nk => {
      const kEl = makeKeyEl(nk, byKey, maxCount);
      if (nk.cls) kEl.classList.add(nk.cls);
      numpadEl.appendChild(kEl);
    });
  } else {
    numpadEl.style.display = "none";
  }

  return byKey;
}

const MAX_HISTORY = 50;
const undoStack = [];
const redoStack = [];
let historyToastTimer = null;

function showHistoryToast(msg) {
  const el = document.getElementById("historyToast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(historyToastTimer);
  historyToastTimer = setTimeout(() => el.classList.remove("show"), 1800);
}

function captureSnapshot(label) {
  return {
    label,
    hotkeys: structuredClone(HOTKEYS),
    groups: structuredClone(GROUPS),
    customTitles: structuredClone(CUSTOM_TITLES),
    customHkGroups: structuredClone(CUSTOM_HK_GROUPS),
    selectedKey: state.selectedKey
  };
}

function restoreSnapshot(snap) {
  HOTKEYS = structuredClone(snap.hotkeys);
  GROUPS = structuredClone(snap.groups);
  Object.keys(CUSTOM_TITLES).forEach(k => delete CUSTOM_TITLES[k]);
  Object.assign(CUSTOM_TITLES, snap.customTitles);
  Object.keys(CUSTOM_HK_GROUPS).forEach(k => delete CUSTOM_HK_GROUPS[k]);
  Object.assign(CUSTOM_HK_GROUPS, snap.customHkGroups);
  state.activeGroups = new Set(Object.keys(GROUPS));
  state.selectedKey = snap.selectedKey;
  try {
    localStorage.setItem(CUSTOM_TITLES_KEY, JSON.stringify(CUSTOM_TITLES));
    localStorage.setItem(CUSTOM_HK_GROUPS_KEY, JSON.stringify(CUSTOM_HK_GROUPS));
  } catch {}
  persistUserState();
  render();
  if (document.getElementById("diffModal")?.classList.contains("open")) renderDiffModal();
}

function pushUndoSnapshot(label) {
  undoStack.push(captureSnapshot(label));
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack.length = 0;
}

let isApplyingMcp = false;

function performUndo() {
  if (isApplyingMcp) return;
  if (!undoStack.length) {
    showHistoryToast("Nothing to undo");
    return;
  }
  const prev = undoStack.pop();
  redoStack.push(captureSnapshot(prev.label));
  restoreSnapshot(prev);
  showHistoryToast(`↩ Undid: ${prev.label}`);
}

function performRedo() {
  if (isApplyingMcp) return;
  if (!redoStack.length) {
    showHistoryToast("Nothing to redo");
    return;
  }
  const next = redoStack.pop();
  undoStack.push(captureSnapshot(next.label));
  restoreSnapshot(next);
  showHistoryToast(`↪ Redid: ${next.label}`);
}

function applyRebind(idx, { key, mods, combo }) {
  if (isApplyingMcp) return;
  const h = HOTKEYS[idx];
  if (!h) return;
  pushUndoSnapshot(`Rebind ${getDisplayTitle(h)}`);
  if (!h.rebound) {
    h.originalCombo = h.combo;
    h.originalKey = h.key;
    h.originalMods = [...h.mods];
  }
  const prevKey = h.key;
  h.key = key;
  h.mods = [...mods];
  h.combo = combo;
  h.cleared = false;
  h.rebound = (h.originalCombo !== combo);
  if (!h.rebound) {
    delete h.originalCombo;
    delete h.originalKey;
    delete h.originalMods;
    delete h.cleared;
  }
  if (state.selectedKey === prevKey) {
    state.selectedKey = key;
  }
  setHasUserHotkeys(true);
  persistUserState();
  render();
}

function clearBinding(idx) {
  if (isApplyingMcp) return;
  const h = HOTKEYS[idx];
  if (!h) return;
  pushUndoSnapshot(`Clear ${getDisplayTitle(h)}`);
  if (h.draft) {
    HOTKEYS.splice(idx, 1);
    if (state.rebindingIndex === idx) state.rebindingIndex = null;
    setHasUserHotkeys(true);
    persistUserState();
    render();
    return;
  }
  if (!h.rebound) {
    h.originalCombo = h.combo;
    h.originalKey = h.key;
    h.originalMods = [...h.mods];
  }
  h.cleared = true;
  h.rebound = true;
  h.combo = "(none)";
  h.key = "";
  h.mods = [];
  if (state.rebindingIndex === idx) state.rebindingIndex = null;
  setHasUserHotkeys(true);
  persistUserState();
  render();
}

function undoRebind(idx) {
  if (isApplyingMcp) return;
  const h = HOTKEYS[idx];
  if (!h || !h.rebound) return;
  pushUndoSnapshot(`Revert ${getDisplayTitle(h)}`);
  const prevKey = h.key;
  if (h.originalCombo) {
    h.combo = h.originalCombo;
    h.key = h.originalKey;
    h.mods = [...h.originalMods];
  }
  h.rebound = false;
  delete h.cleared;
  delete h.originalCombo;
  delete h.originalKey;
  delete h.originalMods;
  if (state.selectedKey === prevKey && h.key) {
    state.selectedKey = h.key;
  }
  persistUserState();
  render();
}

function renderHotkeyItem(h, { inInspector = false } = {}) {
  const g = GROUPS[h.group] || { name: h.group, color: "#888888" };
  const col = safeColor(g.color);
  const comfort = h.cleared ? null : getComfort(h);
  const overlapLabel = h.cleared ? null : getOverlapLabel(h);
  const idx = HOTKEYS.indexOf(h);
  const isRebinding = state.rebindingIndex === idx;
  const div = document.createElement("div");
  div.className = `hotkey-item ${inInspector ? "in-inspector" : "in-list"}`;
  if (h.cleared) div.style.opacity = "0.72";
  const canDrag = !h.mods?.includes("double");
  if (canDrag) div.setAttribute("draggable", "true");
  div.innerHTML = `
    <div class="hotkey-left">
      ${canDrag ? `<span class="drag-grip" title="Drag onto any key on the keyboard to rebind">⋮⋮</span>` : ""}
      <div class="hotkey-bar" style="background:${col}"></div>
      <div style="min-width:0">
        <div class="hotkey-name"><span class="hk-title-text">${escHtml(getDisplayTitle(h))}</span> <button class="link-btn rename-hk-btn" title="Rename shortcut" style="font-size:11px;padding:0 4px">✎</button></div>
        <div class="hotkey-group">
          <select class="hk-group-select" title="Click to change group" style="background:transparent;color:var(--text-muted);border:none;font-size:11px;cursor:pointer;padding:0;max-width:160px">
            ${Object.entries(GROUPS).map(([gid, gobj]) => `<option value="${escHtml(gid)}" ${gid === h.group ? "selected" : ""}>${escHtml(gobj.name)}</option>`).join("")}
          </select> · ${escHtml(h.sub)}
        </div>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
      ${h.draft ? `<span class="badge-mini badge-draft">Draft</span><button class="link-btn del-draft-btn" title="Delete draft" style="color:#f87171;padding:2px 5px">×</button>` : ""}
      ${h.cleared
        ? `<span class="badge-mini badge-hard" title="Pending clear (was: ${escHtml(h.originalCombo || "?")})">Cleared</span>${h.originalCombo ? `<button class="link-btn undo-rebind-btn" title="Restore ${escHtml(h.originalCombo)}" style="font-size:11px;padding:2px 4px">↩</button>` : ""}`
        : (h.rebound ? `<span class="badge-mini badge-rebound" title="Pending rebind (original: ${escHtml(h.originalCombo || "?")})">Rebound</span>${h.originalCombo ? `<button class="link-btn undo-rebind-btn" title="Undo rebind (${escHtml(h.originalCombo)})" style="font-size:11px;padding:2px 4px">↩</button>` : ""}` : "")}
      ${overlapLabel ? `<span class="badge-mini badge-warn" title="Overlaps with ${escHtml(overlapLabel)}">⚠ ${escHtml(overlapLabel)}</span>` : ""}
      ${comfort ? `<span class="badge-mini ${comfort.cls}">${comfort.label}</span>` : ""}
      ${h.key === "?" ? `<button class="btn pin-btn" style="padding:3px 7px;font-size:11px">${state.pinningIndex === idx ? "Press key…" : "Pin Key"}</button>` : `<button class="btn rebind-hk-btn ${isRebinding ? "active" : ""}" title="Rebind shortcut">${isRebinding ? "Press combo…" : "Rebind"}</button>`}
      ${!h.cleared && !h.draft ? `<button class="link-btn clear-hk-btn" title="Clear hotkey binding" style="color:#f87171;font-size:11px;padding:2px 5px">Clear</button>` : ""}
      <span class="kbd-combo clickable ${isRebinding ? "rebinding" : ""}" title="${isRebinding ? "Press new modifier + key (Esc to cancel)" : `${escHtml(h.combo)} — click to rebind`}">${isRebinding ? "Press combo…" : (h.cleared ? "(cleared)" : escHtml(formatCombo(h)))}</span>
    </div>
  `;
  const pinBtn = div.querySelector(".pin-btn");
  if (pinBtn) {
    pinBtn.onclick = e => {
      e.stopPropagation();
      state.pinningIndex = state.pinningIndex === idx ? null : idx;
      render();
    };
  }
  const toggleRebind = e => {
    e.stopPropagation();
    state.pinningIndex = null;
    state.rebindingIndex = state.rebindingIndex === idx ? null : idx;
    render();
  };
  const rebindBtn = div.querySelector(".rebind-hk-btn");
  if (rebindBtn) rebindBtn.onclick = toggleRebind;
  const comboBadge = div.querySelector(".kbd-combo");
  if (comboBadge && h.key !== "?") comboBadge.onclick = toggleRebind;

  const clearBtn = div.querySelector(".clear-hk-btn");
  if (clearBtn) {
    clearBtn.onclick = e => {
      e.stopPropagation();
      clearBinding(idx);
    };
  }

  const undoBtn = div.querySelector(".undo-rebind-btn");
  if (undoBtn) {
    undoBtn.onclick = e => {
      e.stopPropagation();
      undoRebind(idx);
    };
  }

  const grpSel = div.querySelector(".hk-group-select");
  if (grpSel) {
    grpSel.onclick = e => e.stopPropagation();
    grpSel.onchange = e => {
      e.stopPropagation();
      pushUndoSnapshot(`Change group for ${getDisplayTitle(h)}`);
      const nextGroup = e.target.value;
      h.group = nextGroup;
      CUSTOM_HK_GROUPS[h.settingId || h.combo] = nextGroup;
      localStorage.setItem(CUSTOM_HK_GROUPS_KEY, JSON.stringify(CUSTOM_HK_GROUPS));
      setHasUserHotkeys(true);
      persistUserState();
      render();
    };
  }
  const renameBtn = div.querySelector(".rename-hk-btn");
  if (renameBtn) {
    renameBtn.onclick = e => {
      e.stopPropagation();
      const nameWrap = div.querySelector(".hotkey-name");
      const currentTitle = getDisplayTitle(h);
      const input = document.createElement("input");
      input.type = "text";
      input.className = "hk-rename-input";
      input.value = currentTitle;
      input.placeholder = "Shortcut name (empty to reset)";
      nameWrap.innerHTML = "";
      nameWrap.appendChild(input);
      input.focus();
      input.select();

      let done = false;
      const commit = save => {
        if (done) return;
        done = true;
        if (save) {
          const val = input.value.trim();
          if (val !== currentTitle) {
            pushUndoSnapshot(`Rename ${currentTitle}`);
          }
          const keyId = h.settingId || h.combo;
          if (val) {
            CUSTOM_TITLES[keyId] = val;
            h.title = val;
          } else {
            delete CUSTOM_TITLES[keyId];
          }
          localStorage.setItem(CUSTOM_TITLES_KEY, JSON.stringify(CUSTOM_TITLES));
          setHasUserHotkeys(true);
          persistUserState();
        }
        render();
      };
      input.onclick = ev => ev.stopPropagation();
      input.onkeydown = ev => {
        ev.stopPropagation();
        if (ev.key === "Enter") { ev.preventDefault(); commit(true); }
        else if (ev.key === "Escape") { ev.preventDefault(); commit(false); }
      };
      input.onblur = () => commit(true);
    };
  }
  const delBtn = div.querySelector(".del-draft-btn");
  if (delBtn) {
    delBtn.onclick = e => {
      e.stopPropagation();
      pushUndoSnapshot(`Delete draft ${getDisplayTitle(h)}`);
      HOTKEYS.splice(idx, 1);
      persistUserState();
      render();
    };
  }
  if (canDrag) {
    div.ondragstart = e => {
      if (["INPUT", "SELECT", "BUTTON"].includes(e.target.tagName)) {
        e.preventDefault();
        return;
      }
      state.draggingIndex = idx;
      state.rebindingIndex = null;
      syncNativeKeyCapture();
      div.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(idx));
    };
    div.ondragend = () => {
      state.draggingIndex = null;
      div.classList.remove("dragging");
      clearDragHighlights();
    };
  }
  div.onclick = () => {
    if (h.key !== "?") {
      state.selectedKey = h.key;
      render();
    }
  };
  return div;
}

function renderPanels(filtered, byKey) {
  // Inspector
  const insTitle = document.getElementById("inspectorTitle");
  const insMeta = document.getElementById("inspectorMeta");
  const insList = document.getElementById("inspectorList");
  insList.innerHTML = "";

  if (state.selectedKey) {
    const items = byKey.bindings[state.selectedKey] || [];
    const clearedHere = HOTKEYS.filter(h => h.cleared && h.originalKey === state.selectedKey);
    const overlays = byKey.overlays[state.selectedKey] || [];
    insTitle.textContent = `Key: ${state.selectedKey}`;
    insMeta.textContent = `${items.length} Raycast${clearedHere.length ? ` · ${clearedHere.length} Cleared` : ""}${overlays.length ? ` + ${overlays.length} App` : ""}`;
    if (items.length === 0 && clearedHere.length === 0 && overlays.length === 0) {
      insList.innerHTML = `<div class="empty-state">No active shortcuts bound to <strong>${escHtml(state.selectedKey)}</strong> under current filters.</div>`;
    } else {
      items.forEach(h => {
        const itemEl = renderHotkeyItem(h, { inInspector: true });
        insList.appendChild(itemEl);

        const comfort = getComfort(h);
        const hasOverlap = !!getOverlapLabel(h);
        if (h.key !== "?" && (comfort.cls !== "badge-easy" || hasOverlap)) {
          const suggestions = suggestBetterBindings(h, 3);
          if (suggestions.length > 0) {
            const idx = HOTKEYS.indexOf(h);
            const gName = (GROUPS[h.group] || { name: h.group }).name;
            const box = document.createElement("div");
            box.className = "suggest-box";
            box.innerHTML = `
              <div class="suggest-title">
                <span>✦ Suggested Easy ${hasOverlap ? "Conflict-Free" : "Ergonomic"} Upgrades</span>
                <span style="color:var(--text-muted);font-weight:400">(${escHtml(gName)})</span>
              </div>
              <div class="suggest-pills"></div>
            `;
            const pillsWrap = box.querySelector(".suggest-pills");
            suggestions.forEach(s => {
              const btn = document.createElement("button");
              btn.className = "suggest-pill";
              btn.title = `Rebind "${getDisplayTitle(h)}" to ${s.combo} (${s.reason})`;
              btn.innerHTML = `<span class="s-combo">${escHtml(s.displayCombo)}</span><span class="s-reason">${escHtml(s.reason)}</span>`;
              btn.onmouseenter = () => {
                const kEl = document.querySelector(`[data-key-id="${CSS.escape(s.key)}"]`);
                if (kEl) kEl.classList.add("suggest-preview");
              };
              btn.onmouseleave = () => {
                const kEl = document.querySelector(`[data-key-id="${CSS.escape(s.key)}"]`);
                if (kEl) kEl.classList.remove("suggest-preview");
              };
              btn.onclick = ev => {
                ev.stopPropagation();
                applyRebind(idx, { key: s.key, mods: s.mods, combo: s.combo });
              };
              pillsWrap.appendChild(btn);
            });
            insList.appendChild(box);
          }
        }
      });
      clearedHere.forEach(h => insList.appendChild(renderHotkeyItem(h, { inInspector: true })));
      overlays.forEach(oh => {
        const div = document.createElement("div");
        div.className = "hotkey-item";
        div.style.cursor = "default";
        div.innerHTML = `
          <div class="hotkey-left">
            <div class="hotkey-bar" style="background:${safeColor(oh._appLayer.color)}"></div>
            <div style="min-width:0">
              <div class="hotkey-name">${escHtml(oh.title)}</div>
              <div class="hotkey-group">${escHtml(oh._appLayer.name)} · App Layer</div>
            </div>
          </div>
          <span class="kbd-combo">${escHtml(oh.combo)}</span>
        `;
        insList.appendChild(div);
      });
    }
  } else {
    insTitle.textContent = "Key Inspector";
    insMeta.textContent = "Click any key to inspect";
    insList.innerHTML = `<div class="empty-state">Click any highlighted key on the keyboard above to inspect its Raycast shortcuts.</div>`;
  }

  // Stats
  const uniqueKeys = Object.keys(byKey.bindings).filter(k => k !== "?").length;
  const hyperCount = filtered.filter(h => {
    const exact = getExactModKey(h);
    return state.hyperIncludeShift ? exact === "hyper" : (exact === "ctrloptcmd" || exact === "hyper");
  }).length;
  const doubleCount = filtered.filter(h => h.mods.includes("double")).length;
  document.getElementById("statsRow").innerHTML = `
    <div class="stat-box"><div class="stat-val">${filtered.length}</div><div class="stat-lbl">Shown</div></div>
    <div class="stat-box"><div class="stat-val">${uniqueKeys}</div><div class="stat-lbl">Active Keys</div></div>
    <div class="stat-box"><div class="stat-val">${hyperCount}</div><div class="stat-lbl">Hyper Combos</div></div>
    <div class="stat-box"><div class="stat-val">${doubleCount}</div><div class="stat-lbl">Double-Taps</div></div>
  `;

  // All matching list or Aliases tab
  const allList = document.getElementById("allList");
  allList.innerHTML = "";
  document.getElementById("tabHotkeys").classList.toggle("active", state.activeTab === "hotkeys");
  const aliasesTabBtn = document.getElementById("tabAliases");
  aliasesTabBtn.textContent = `Aliases (${ALIASES.length})`;
  aliasesTabBtn.classList.toggle("active", state.activeTab === "aliases");

  if (state.activeTab === "aliases") {
    const q = state.search.trim().toLowerCase();
    const filteredAliases = ALIASES.filter(a => !q || `${a.alias} ${a.title} ${a.group}`.toLowerCase().includes(q));
    document.getElementById("listCount").textContent = `${filteredAliases.length} of ${ALIASES.length} aliases`;
    filteredAliases.forEach(a => {
      const displayAlias = a.alias.replace(/ /g, "␣");
      const prefixHits = ALIASES.filter(other => other.alias !== a.alias && other.alias.startsWith(a.alias));
      const div = document.createElement("div");
      div.className = "hotkey-item";
      div.innerHTML = `
        <div class="hotkey-left">
          <div class="hotkey-bar" style="background:#06b6d4"></div>
          <div>
            <div class="hotkey-name">${escHtml(a.title)}</div>
            <div class="hotkey-group">${escHtml(a.group)}</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          ${prefixHits.length ? `<span class="badge-mini badge-warn" title="Strict prefix of: ${escHtml(prefixHits.map(x=>x.alias).join(', '))}">Prefix of ${escHtml(prefixHits[0].alias)}</span>` : ""}
          <span class="kbd-combo">${escHtml(displayAlias)}</span>
        </div>
      `;
      allList.appendChild(div);
    });
  } else {
    document.getElementById("listCount").textContent = `${filtered.length} of ${HOTKEYS.length} shown`;
    if (filtered.length === 0) {
      allList.innerHTML = `<div class="empty-state">No hotkeys match your current filters.</div>`;
    } else {
      filtered.forEach(h => allList.appendChild(renderHotkeyItem(h)));
    }
  }
}

function renderConflictsModal() {
  const conflicts = findConflicts();
  const btn = document.getElementById("conflictsBtn");
  btn.textContent = conflicts.length ? `Conflicts (${conflicts.length})` : "Conflicts ✓";
  btn.classList.toggle("active", conflicts.length > 0 && document.getElementById("conflictsModal").classList.contains("open"));

  const list = document.getElementById("conflictsList");
  list.innerHTML = "";
  const rebinds = HOTKEYS.filter(h => h.rebound);
  const copyBtn = document.getElementById("copyRebindsBtn");
  const aiBtn = document.getElementById("applyViaAiBtn");
  const mcpBtn = document.getElementById("applyViaMcpBtn");
  const hasMcpToken = hasConfiguredToken;
  copyBtn.style.display = rebinds.length ? "inline-block" : "none";
  aiBtn.style.display = rebinds.length ? "inline-block" : "none";
  mcpBtn.style.display = (rebinds.length && hasMcpToken) ? "inline-block" : "none";
  copyBtn.textContent = `Copy Rebinds (${rebinds.length})`;
  aiBtn.textContent = `Apply via AI (${rebinds.length})`;
  mcpBtn.textContent = `Apply via MCP (${rebinds.length})`;

  // Update main toolbar Pending Rebinds Bar
  const bar = document.getElementById("pendingRebindsBar");
  if (bar) {
    bar.classList.toggle("show", rebinds.length > 0);
    if (rebinds.length > 0) {
      document.getElementById("pendingRebindsText").innerHTML =
        `<strong>${rebinds.length} pending rebind${rebinds.length === 1 ? "" : "s"}</strong> — apply to Raycast or undo individual keys in the inspector.`;
      const barMcp = document.getElementById("barApplyMcpBtn");
      barMcp.style.display = hasMcpToken ? "inline-flex" : "none";
      barMcp.textContent = `Apply via MCP (${rebinds.length})`;
      document.getElementById("barReviewDiffBtn").textContent = `Review Diff (${rebinds.length})`;
      document.getElementById("barApplyAiBtn").textContent = `Apply via AI (${rebinds.length})`;
      document.getElementById("barCopyRebindsBtn").textContent = `Copy (${rebinds.length})`;
    }
  }

  if (conflicts.length === 0) {
    list.innerHTML = `<div class="empty-state">No unresolved conflicts! All clear.</div>`;
    return;
  }

  conflicts.forEach(c => {
    const g = GROUPS[c.h.group] || { name: c.h.group, color: "#888888" };
    const suggestion = suggestFreeCombo(c.h);
    const row = document.createElement("div");
    row.className = "hotkey-item";
    row.style.cursor = "default";
    row.innerHTML = `
      <div class="hotkey-left">
        <div class="hotkey-bar" style="background:${safeColor(g.color)}"></div>
        <div style="min-width:0">
          <div class="hotkey-name">${escHtml(getDisplayTitle(c.h))} <span class="kbd-combo" style="margin-left:6px;padding:2px 6px;font-size:11px">${escHtml(formatCombo(c.h))}</span></div>
          <div class="hotkey-group" style="color:#fbbf24">${escHtml(c.reason)}</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
        ${suggestion ? `<button class="btn use-sug-btn" style="padding:4px 8px;font-size:11px" title="Apply suggested free combo">Use ${escHtml(suggestion.combo)}</button>` : ""}
        <button class="btn rebind-btn" style="padding:4px 8px;font-size:11px">${state.rebindingIndex === c.idx ? "Press new combo…" : "Rebind"}</button>
        <button class="link-btn ignore-btn" title="Mark as intentional override">Ignore</button>
      </div>
    `;
    const sugBtn = row.querySelector(".use-sug-btn");
    if (sugBtn && suggestion) {
      sugBtn.onclick = () => {
        applyRebind(c.idx, { key: c.h.key, mods: suggestion.mods, combo: suggestion.combo });
      };
    }
    row.querySelector(".rebind-btn").onclick = () => {
      state.rebindingIndex = state.rebindingIndex === c.idx ? null : c.idx;
      syncNativeKeyCapture();
      renderConflictsModal();
    };
    row.querySelector(".ignore-btn").onclick = () => {
      ignoredConflicts.add(c.cid);
      persistUserState();
      render();
    };
    list.appendChild(row);
  });
}

function syncViewModeButtons() {
  document.getElementById("mapModeBtn").classList.toggle("active", !state.freeKeyMode && !state.heatmap && !state.strainMode);
  document.getElementById("freeKeyBtn").classList.toggle("active", state.freeKeyMode);
  document.getElementById("heatmapBtn").classList.toggle("active", state.heatmap);
  document.getElementById("strainBtn").classList.toggle("active", state.strainMode);
  const hasAnyFilter = state.search.trim() !== "" || state.modFilter !== "all" || state.activeGroups.size < Object.keys(GROUPS).length || state.activeAppLayers.size > 0;
  document.getElementById("clearFiltersBtn").style.display = hasAnyFilter ? "inline-block" : "none";
}

function isPracticeControl(target) {
  const control = target?.closest?.("button, select");
  return Boolean(control && practiceModal.contains(control));
}

function syncNativeKeyCapture(focus = document.activeElement) {
  const practicing = typeof practiceState !== "undefined" && practiceState.active;
  const active = state.rebindingIndex !== null || state.pinningIndex !== null || practicing;
  if (window.webkit?.messageHandlers?.setKeyCapture) {
    window.webkit.messageHandlers.setKeyCapture.postMessage({
      active,
      practice: practicing,
      controlsFocused: practicing && isPracticeControl(focus),
    });
  }
  if (window.webkit?.messageHandlers?.setPracticeIntercept && !practicing) {
    window.webkit.messageHandlers.setPracticeIntercept.postMessage({ active: false });
  }
  const banner = document.getElementById("rebindBanner");
  if (banner) {
    banner.classList.toggle("show", state.rebindingIndex !== null);
    if (state.rebindingIndex !== null && HOTKEYS[state.rebindingIndex]) {
      const h = HOTKEYS[state.rebindingIndex];
      document.getElementById("rebindBannerText").innerHTML =
        `<strong>Rebinding "${escHtml(getDisplayTitle(h))}"</strong> — press any combo on your keyboard, or pick modifiers &amp; click a key below.`;
      const m = state.rebindPickerMods;
      const isHyper = state.hyperIncludeShift
        ? (m.has("ctrl") && m.has("opt") && m.has("shift") && m.has("cmd"))
        : (m.has("ctrl") && m.has("opt") && m.has("cmd") && !m.has("shift"));
      banner.querySelectorAll(".rebind-mod-pick").forEach(b => {
        const mod = b.dataset.mod;
        b.classList.toggle("active", mod === "hyper" ? isHyper : m.has(mod));
      });
    }
  }
}

function render() {
  syncStateToHash();
  syncViewModeButtons();
  syncNativeKeyCapture();
  renderGroups();
  renderMods();
  renderAppLayers();
  const filtered = getFilteredHotkeys();
  const byKey = renderKeyboard(filtered);
  renderPanels(filtered, byKey);
  renderConflictsModal();
}

// Event listeners
document.getElementById("searchInput").addEventListener("input", e => {
  state.search = e.target.value;
  render();
});

document.getElementById("allGroupsBtn").onclick = () => {
  state.activeGroups = new Set(Object.keys(GROUPS));
  render();
};

document.getElementById("noneGroupsBtn").onclick = () => {
  state.activeGroups.clear();
  render();
};

document.getElementById("heatmapBtn").onclick = () => {
  state.heatmap = !state.heatmap;
  if (state.heatmap) { state.freeKeyMode = false; state.strainMode = false; }
  render();
};

document.getElementById("freeKeyBtn").onclick = () => {
  state.freeKeyMode = !state.freeKeyMode;
  if (state.freeKeyMode) { state.heatmap = false; state.strainMode = false; }
  render();
};

document.getElementById("strainBtn").onclick = () => {
  state.strainMode = !state.strainMode;
  if (state.strainMode) { state.heatmap = false; state.freeKeyMode = false; }
  render();
};

document.getElementById("hyperModeBtn").onclick = e => {
  state.hyperIncludeShift = !state.hyperIncludeShift;
  e.target.textContent = state.hyperIncludeShift ? "Hyper: ⌃⌥⇧⌘" : "Hyper: ⌃⌥⌘";
  persistUserState();
  render();
};

document.getElementById("layoutBtn").onclick = e => {
  state.layout = state.layout === "ANSI" ? "ISO" : "ANSI";
  e.target.textContent = state.layout;
  render();
};

document.getElementById("keymapBtn").onclick = e => {
  state.keymap = KEYMAP_ORDER[(KEYMAP_ORDER.indexOf(state.keymap) + 1) % KEYMAP_ORDER.length];
  e.target.textContent = `Keymap: ${state.keymap}`;
  e.target.classList.toggle("active", state.keymap !== "QWERTY");
  render();
};

const PROFILE_LABELS = { macbook: "MacBook", tkl: "TKL (F-Row)", full: "Full (Numpad)" };
const SIDE_LABELS = { any: "Mod Side: Any", left: "Mod Side: Left", right: "Mod Side: Right" };

document.getElementById("profileBtn").onclick = e => {
  const order = ["macbook", "tkl", "full"];
  state.profile = order[(order.indexOf(state.profile) + 1) % order.length];
  e.target.textContent = PROFILE_LABELS[state.profile];
  e.target.classList.toggle("active", state.profile !== "macbook");
  render();
};

document.getElementById("sideBtn").onclick = e => {
  const order = ["any", "left", "right"];
  state.modSide = order[(order.indexOf(state.modSide) + 1) % order.length];
  e.target.textContent = SIDE_LABELS[state.modSide];
  e.target.classList.toggle("active", state.modSide !== "any");
  render();
};

document.getElementById("printBtn").onclick = () => {
  closeAllMenus();
  if (window.webkit?.messageHandlers?.printPage) {
    window.webkit.messageHandlers.printPage.postMessage({});
  } else {
    window.print();
  }
};

const jsonModal = document.getElementById("jsonModal");
const jsonTextarea = document.getElementById("jsonTextarea");
const modalError = document.getElementById("modalError");

document.getElementById("jsonBtn").onclick = () => {
  jsonTextarea.value = JSON.stringify(HOTKEYS, null, 2);
  modalError.style.display = "none";
  jsonModal.classList.add("open");
};

document.getElementById("closeModalBtn").onclick = () => jsonModal.classList.remove("open");
jsonModal.onclick = e => { if (e.target === jsonModal) jsonModal.classList.remove("open"); };

document.getElementById("applyJsonBtn").onclick = () => {
  try {
    const parsed = JSON.parse(jsonTextarea.value);
    const validated = validateImportedHotkeys(parsed, GROUPS);
    pushUndoSnapshot("Import JSON hotkeys");
    HOTKEYS = validated;
    setStarterData(false);
    setHasUserHotkeys(true);
    persistUserState();
    jsonModal.classList.remove("open");
    render();
  } catch (err) {
    modalError.textContent = err.message;
    modalError.style.display = "block";
  }
};

document.getElementById("resetJsonBtn").onclick = () => {
  HOTKEYS = structuredClone(DEFAULT_HOTKEYS);
  setStarterData(true);
  setHasUserHotkeys(false);
  persistUserState();
  jsonTextarea.value = JSON.stringify(HOTKEYS, null, 2);
  modalError.style.display = "none";
  render();
};

function saveExportContent(filename, content, mimeType) {
  if (window.webkit?.messageHandlers?.saveExportFile) {
    window.webkit.messageHandlers.saveExportFile.postMessage({ filename, content });
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

document.getElementById("downloadJsonBtn").onclick = () => {
  saveExportContent("raycast-hotkeys.json", JSON.stringify(HOTKEYS, null, 2), "application/json");
};

document.getElementById("liveBtn").onclick = e => {
  state.liveTest = !state.liveTest;
  e.target.classList.toggle("active", state.liveTest);
  document.getElementById("liveBanner").classList.toggle("show", state.liveTest);
};

document.getElementById("themeBtn").onclick = e => {
  state.theme = state.theme === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", state.theme);
  e.target.textContent = state.theme === "dark" ? "Light Mode" : "Dark Mode";
};

function translatePhysicalKey(keyId) {
  if (!keyId || state.keymap === "QWERTY") return keyId;
  return mapKeyForKeymap({ id: keyId, label: keyId }).id;
}

function mapEventKey(e) {
  if (e.code === "Space") return "Space";
  if (e.code === "Tab") return "Tab";
  if (e.code === "Backspace") return "Backspace";
  if (e.code === "Enter") return "Enter";
  if (e.code === "Escape") return "Escape";
  if (e.code.startsWith("Key")) return translatePhysicalKey(e.code.slice(3));
  if (e.code.startsWith("Digit")) return e.code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(e.code)) return e.code;
  const punct = {
    Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
    Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", Backquote: "`"
  };
  if (punct[e.code]) return translatePhysicalKey(punct[e.code]);
  if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.code)) return e.code;
  if (e.code === "MetaLeft") return "CmdL";
  if (e.code === "MetaRight") return "CmdR";
  if (e.code === "AltLeft") return "OptL";
  if (e.code === "AltRight") return "OptR";
  if (e.code === "ControlLeft" || e.code === "ControlRight") return "Ctrl";
  return null;
}

document.getElementById("tabHotkeys").onclick = () => { state.activeTab = "hotkeys"; render(); };
document.getElementById("tabAliases").onclick = () => { state.activeTab = "aliases"; render(); };

// Draft modal
let pendingDraftKey = null;
const draftModal = document.getElementById("draftModal");
function openDraftModal(keyId) {
  pendingDraftKey = keyId;
  const modSymMap = { hyper: "⌃⌥⇧⌘", ctrloptcmd: "⌃⌥⌘", ctrlopt: "⌃⌥", shiftcmd: "⇧⌘", optcmd: "⌥⌘", optshift: "⇧⌥", cmd: "⌘", opt: "⌥", ctrl: "⌃", all: "⌃⌥⌘" };
  const prefix = modSymMap[state.modFilter] || "⌃⌥⌘";
  document.getElementById("draftComboPreview").textContent = `${prefix}${keyId}`;
  document.getElementById("draftTitleInput").value = "";
  const sel = document.getElementById("draftGroupSelect");
  sel.innerHTML = Object.entries(GROUPS).map(([id, g]) => `<option value="${escHtml(id)}">${escHtml(g.name)}</option>`).join("");
  draftModal.classList.add("open");
  document.getElementById("draftTitleInput").focus();
}
document.getElementById("closeDraftBtn").onclick = () => draftModal.classList.remove("open");
document.getElementById("saveDraftBtn").onclick = () => {
  const title = document.getElementById("draftTitleInput").value.trim();
  if (!title || !pendingDraftKey) return;
  const group = document.getElementById("draftGroupSelect").value;
  const modListMap = {
    hyper: ["ctrl","opt","shift","cmd","hyper"], ctrloptcmd: ["ctrl","opt","cmd"], ctrlopt: ["ctrl","opt"],
    shiftcmd: ["shift","cmd"], optcmd: ["opt","cmd"], optshift: ["opt","shift"],
    cmd: ["cmd"], opt: ["opt"], ctrl: ["ctrl"], all: ["ctrl","opt","cmd"]
  };
  const mods = modListMap[state.modFilter] || ["ctrl","opt","cmd"];
  const combo = document.getElementById("draftComboPreview").textContent;
  HOTKEYS.push({ title, sub: "Planned Draft", group, combo, key: pendingDraftKey, mods, draft: true });
  setHasUserHotkeys(true);
  persistUserState();
  draftModal.classList.remove("open");
  render();
};

// Custom Groups modal
const groupsModal = document.getElementById("groupsModal");
function renderGroupsEditor() {
  const container = document.getElementById("groupsEditList");
  container.innerHTML = "";
  Object.entries(GROUPS).forEach(([id, g]) => {
    const count = HOTKEYS.filter(h => h.group === id).length;
    const row = document.createElement("div");
    row.className = "group-edit-row";
    row.dataset.groupId = id;
    row.innerHTML = `
      <input type="color" value="${safeColor(g.color)}" title="Group color" />
      <input type="text" value="${escHtml(g.name)}" placeholder="Group name" />
      <span class="panel-meta" style="font-size:11px;white-space:nowrap">${count} key${count === 1 ? "" : "s"}</span>
      <button class="link-btn grp-del-btn" data-gid="${escHtml(id)}" title="Delete group" style="color:#f87171;font-size:16px;padding:2px 6px;line-height:1">×</button>
    `;
    container.appendChild(row);
  });
  container.querySelectorAll(".grp-del-btn").forEach(btn => {
    btn.onclick = () => {
      const gid = btn.dataset.gid;
      const remaining = Object.keys(GROUPS).filter(k => k !== gid);
      if (remaining.length === 0) return alert("At least one group is required.");
      const fallback = remaining.includes("core") ? "core" : remaining[0];
      HOTKEYS.forEach(h => { if (h.group === gid) h.group = fallback; });
      delete GROUPS[gid];
      state.activeGroups.delete(gid);
      persistUserState();
      renderGroupsEditor();
      render();
    };
  });
}
document.getElementById("editGroupsBtn").onclick = () => { renderGroupsEditor(); groupsModal.classList.add("open"); };
document.getElementById("closeGroupsBtn").onclick = () => groupsModal.classList.remove("open");
document.getElementById("addGroupBtn").onclick = () => {
  const id = "custom_" + Date.now().toString(36).slice(-4);
  GROUPS[id] = { name: "New Group", color: "#ec4899" };
  state.activeGroups.add(id);
  renderGroupsEditor();
};
document.getElementById("resetGroupsBtn").onclick = () => {
  GROUPS = structuredClone(DEFAULT_GROUPS);
  const fallback = GROUPS.core ? "core" : Object.keys(GROUPS)[0];
  HOTKEYS.forEach(h => {
    if (!GROUPS[h.group]) h.group = fallback;
  });
  Object.keys(CUSTOM_HK_GROUPS).forEach(k => {
    if (!GROUPS[CUSTOM_HK_GROUPS[k]]) delete CUSTOM_HK_GROUPS[k];
  });
  localStorage.setItem(CUSTOM_HK_GROUPS_KEY, JSON.stringify(CUSTOM_HK_GROUPS));
  state.activeGroups = new Set(Object.keys(GROUPS));
  persistUserState();
  renderGroupsEditor();
  render();
};
document.getElementById("saveGroupsBtn").onclick = () => {
  document.querySelectorAll("#groupsEditList .group-edit-row").forEach(row => {
    const id = row.dataset.groupId;
    const color = row.querySelector('input[type="color"]').value;
    const name = row.querySelector('input[type="text"]').value.trim() || id;
    GROUPS[id] = { name, color };
  });
  persistUserState();
  groupsModal.classList.remove("open");
  render();
};

// Practice Flashcard Trainer (Spaced Repetition + Drill by Group)
const PRACTICE_STATS_KEY = "raycast_practice_stats_v1";
const PRACTICE_STATS = (() => {
  try { return JSON.parse(localStorage.getItem(PRACTICE_STATS_KEY) || "{}"); } catch { return {}; }
})();

function getPracticeKey(h) {
  return h.settingId || `${h.title}::${h.combo}`;
}

function getPracticePool() {
  const grpFilter = document.getElementById("practiceGroupSelect")?.value || "all";
  const base = (grpFilter === "all" ? getFilteredHotkeys() : HOTKEYS.filter(h => h.group === grpFilter))
    .filter(h => !h.cleared && h.key && h.key !== "?" && !h.mods.includes("double"));
  const mode = document.getElementById("practiceModeSelect")?.value || "smart";
  if (mode === "weak") {
    const weak = base.filter(h => {
      const s = PRACTICE_STATS[getPracticeKey(h)];
      if (!s || s.attempts === 0) return true;
      const acc = s.correct / Math.max(1, s.attempts);
      return s.misses > 0 || acc < 0.85 || s.avgMs > 1500;
    });
    return weak.length > 0 ? weak : base;
  }
  return base;
}

function pickWeightedPracticeCard(pool, prev) {
  const mode = document.getElementById("practiceModeSelect")?.value || "smart";
  const candidates = pool.length > 1 && prev ? pool.filter(h => h !== prev) : pool;
  if (mode === "random") {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  const weights = candidates.map(h => {
    const s = PRACTICE_STATS[getPracticeKey(h)];
    if (!s || s.attempts === 0) return 6;
    const acc = s.correct / Math.max(1, s.attempts);
    let w = 1 + (1 - acc) * 8 + Math.min(s.misses, 5) * 2.5;
    if (s.avgMs > 1800) w += 4;
    else if (s.avgMs > 1200) w += 2;
    if (s.streak >= 3 && s.avgMs < 1000) w = Math.max(0.6, w * 0.4);
    return w;
  });
  const totalW = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * totalW;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

function populatePracticeGroupSelect() {
  const sel = document.getElementById("practiceGroupSelect");
  if (!sel) return;
  const prevVal = sel.value || "all";
  const opts = [`<option value="all">All Visible Groups</option>`];
  Object.entries(GROUPS).forEach(([id, g]) => {
    const cnt = HOTKEYS.filter(h => h.group === id && !h.cleared && h.key && h.key !== "?" && !h.mods.includes("double")).length;
    if (cnt > 0) opts.push(`<option value="${escHtml(id)}">Drill: ${escHtml(g.name)} (${cnt})</option>`);
  });
  sel.innerHTML = opts.join("");
  if ([...sel.options].some(o => o.value === prevVal)) sel.value = prevVal;
}

const practiceModal = document.getElementById("practiceModal");
const practiceCard = document.getElementById("practiceCard");
const practiceState = { active: false, current: null, startedAt: 0, streak: 0, correct: 0, total: 0, times: [] };

function nextPracticeCard() {
  const pool = getPracticePool();
  const cmdEl = document.getElementById("practiceCmd");
  const subEl = document.getElementById("practiceSub");
  const masteryEl = document.getElementById("practiceMastery");
  const fbEl = document.getElementById("practiceFeedback");
  const rev = document.getElementById("practiceReveal");
  if (pool.length === 0) {
    practiceState.current = null;
    subEl.textContent = "No eligible shortcuts";
    cmdEl.textContent = "Adjust group filter";
    masteryEl.textContent = "—";
    masteryEl.className = "badge-mini";
    fbEl.textContent = "No shortcuts available in this group.";
    fbEl.style.color = "var(--text-muted)";
    rev.style.display = "none";
    return;
  }
  practiceState.current = pickWeightedPracticeCard(pool, practiceState.current);
  practiceState.startedAt = performance.now();
  const h = practiceState.current;
  const g = GROUPS[h.group] || { name: "" };
  subEl.textContent = `${g.name} · ${h.sub}`;
  cmdEl.textContent = getDisplayTitle(h);

  const s = PRACTICE_STATS[getPracticeKey(h)];
  if (!s || s.attempts === 0) {
    masteryEl.textContent = "New card";
    masteryEl.className = "badge-mini badge-med";
  } else {
    const accPct = Math.round((s.correct / Math.max(1, s.attempts)) * 100);
    const avgS = s.avgMs ? `${(s.avgMs / 1000).toFixed(2)}s` : "—";
    if (accPct >= 85 && s.streak >= 2) {
      masteryEl.textContent = `Mastered · ${accPct}% · ${avgS}`;
      masteryEl.className = "badge-mini badge-easy";
    } else {
      masteryEl.textContent = `Needs drill · ${accPct}% (${s.misses} miss${s.misses === 1 ? "" : "es"}) · ${avgS}`;
      masteryEl.className = "badge-mini badge-warn";
    }
  }

  fbEl.textContent = "Press the shortcut on your keyboard…";
  fbEl.style.color = "var(--text-muted)";
  rev.style.display = "none";
  rev.textContent = formatCombo(h);
}

function recordPracticeAttempt(h, ok, elapsedMs) {
  const key = getPracticeKey(h);
  const s = PRACTICE_STATS[key] || { attempts: 0, correct: 0, misses: 0, avgMs: 0, streak: 0, lastSeen: 0 };
  s.attempts += 1;
  s.lastSeen = Date.now();
  if (ok) {
    s.correct += 1;
    s.streak += 1;
    s.avgMs = s.avgMs ? Math.round(s.avgMs * 0.7 + elapsedMs * 0.3) : Math.round(elapsedMs);
  } else {
    s.misses += 1;
    s.streak = 0;
  }
  PRACTICE_STATS[key] = s;
  try { localStorage.setItem(PRACTICE_STATS_KEY, JSON.stringify(PRACTICE_STATS)); } catch {}
  persistUserState();
}

function closePractice() {
  practiceState.active = false;
  practiceModal.classList.remove("open");
  syncNativeKeyCapture();
}

function evaluatePracticeInput({ key, ctrl, opt, shift, cmd }) {
  if (!practiceState.active || !practiceState.current || isPracticeControl(document.activeElement)) return false;
  if (key === "Tab" && !ctrl && !opt && !cmd) return false;
  if (key === "Escape") {
    closePractice();
    return true;
  }
  if (!key || ["CmdL","CmdR","OptL","OptR","Ctrl"].includes(key)) return false;
  const h = practiceState.current;
  const needCtrl = h.mods.includes("ctrl");
  const needOpt  = h.mods.includes("opt");
  const needShift= h.mods.includes("shift");
  const needCmd  = h.mods.includes("cmd");
  const ok = key === h.key && ctrl === needCtrl && opt === needOpt && shift === needShift && cmd === needCmd;
  const elapsed = performance.now() - practiceState.startedAt;
  practiceState.total++;
  const fb = document.getElementById("practiceFeedback");
  recordPracticeAttempt(h, ok, elapsed);
  if (ok) {
    practiceState.correct++;
    practiceState.streak++;
    practiceState.times.push(elapsed);
    fb.textContent = `✓ Correct! (${formatCombo(h)} · ${(elapsed / 1000).toFixed(2)}s)`;
    fb.style.color = "#34d399";
    updatePracticeStats();
    setTimeout(nextPracticeCard, 600);
  } else {
    practiceState.streak = 0;
    fb.textContent = "✗ Try again or click Reveal";
    fb.style.color = "#f87171";
    updatePracticeStats();
  }
  return true;
}

function updatePracticeStats() {
  const acc = practiceState.total ? Math.round((practiceState.correct / practiceState.total) * 100) + "%" : "—";
  const avg = practiceState.times.length ? (practiceState.times.reduce((a,b)=>a+b,0) / practiceState.times.length / 1000).toFixed(2) + "s" : "—";
  document.getElementById("practiceStats").textContent = `Streak: ${practiceState.streak} · Accuracy: ${acc} · Avg: ${avg}`;
}

// Pause both native capture paths while a control has focus, without
// restarting the event tap or enabling it as a side effect of moving focus.
document.addEventListener("focusin", event => {
  if (practiceState.active) syncNativeKeyCapture(event.target);
});
document.addEventListener("focusout", event => {
  // A WKWebView popup can move focus outside the page without a related target.
  // Keep capture paused in that case until a real focus target is reported.
  if (practiceState.active && event.relatedTarget) syncNativeKeyCapture(event.relatedTarget);
});
["practiceGroupSelect", "practiceModeSelect"].forEach(id => {
  document.getElementById(id).onchange = () => nextPracticeCard();
});
document.getElementById("resetPracticeStatsBtn").onclick = () => {
  if (!confirm("Reset all saved spaced-repetition practice stats?")) return;
  Object.keys(PRACTICE_STATS).forEach(k => delete PRACTICE_STATS[k]);
  try { localStorage.removeItem(PRACTICE_STATS_KEY); } catch {}
  practiceState.streak = 0;
  practiceState.correct = 0;
  practiceState.total = 0;
  practiceState.times = [];
  persistUserState();
  updatePracticeStats();
  nextPracticeCard();
  practiceCard.focus();
};

window.__onPracticeInterceptStatus = res => {
  const row = document.getElementById("practiceInterceptRow");
  const st = document.getElementById("practiceInterceptStatus");
  const btn = document.getElementById("enablePracticeInterceptBtn");
  if (!row || !st || !btn) return;
  row.style.display = "flex";
  if (res && res.active) {
    st.innerHTML = `<span style="color:#34d399;font-weight:600">● Safe Practice active</span> — global Raycast shortcuts are paused while practicing, except while a control is focused.`;
    btn.style.display = "none";
  } else {
    st.innerHTML = `<span style="color:#fbbf24;font-weight:600">⚠ Global shortcuts active</span> — grant Accessibility to Raycast so shortcuts don't launch apps while practicing.`;
    btn.style.display = "inline-flex";
  }
};

document.getElementById("enablePracticeInterceptBtn").onclick = () => {
  if (practiceState.active && window.webkit?.messageHandlers?.setPracticeIntercept) {
    practiceCard.focus();
    window.webkit.messageHandlers.setPracticeIntercept.postMessage({ active: true, prompt: true });
  }
};

document.getElementById("practiceBtn").onclick = () => {
  populatePracticeGroupSelect();
  practiceState.active = true;
  practiceModal.classList.add("open");
  practiceCard.focus();
  syncNativeKeyCapture();
  if (window.webkit?.messageHandlers?.setPracticeIntercept) {
    window.__onPracticeInterceptStatus();
  }
  nextPracticeCard();
  updatePracticeStats();
};
document.getElementById("closePracticeBtn").onclick = closePractice;
document.getElementById("revealPracticeBtn").onclick = () => {
  document.getElementById("practiceReveal").style.display = "inline-block";
  practiceCard.focus();
};
document.getElementById("skipPracticeBtn").onclick = () => {
  nextPracticeCard();
  practiceCard.focus();
};

// The editor export and Raycast preview use the same keyboard geometry and colors.
document.getElementById("svgBtn").onclick = () => {
  const visible = getFilteredHotkeys().filter(h => !h.cleared && h.key);
  const svg = keyboardMap.renderKeyboardSvg({
    layout: state.layout,
    keymap: state.keymap,
    profile: state.profile,
    selectedKey: state.selectedKey,
    theme: state.theme,
    mode: state.freeKeyMode ? "free" : state.heatmap ? "heatmap" : "map",
    hotkeys: visible.map(h => ({ ...h, title: getDisplayTitle(h) })),
    groups: GROUPS,
    held: getModFilterKeys(state.modFilter),
    occupied: HOTKEYS.filter(h => !h.cleared && matchesModFilter(h, state.modFilter)).map(h => h.key),
    conflictKeys: findConflicts().filter(c => visible.includes(c.h)).map(c => c.h.key),
    overlays: getAppOverlayHotkeys().map(h => ({ key: h.key, color: h._appLayer.color })),
  });
  saveExportContent("raycast-hotkeys-map.svg", svg, "image/svg+xml");
};

// Only the native transport can access the credential and the loopback server.
async function mcpHttpPost(url, headers, bodyObj) {
  const bridge = window.webkit?.messageHandlers?.mcpFetch;
  if (!bridge) throw new Error("Open the Hotkeys Map viewer in Raycast to use MCP.");
  return bridge.postMessage({ url, method: "POST", headers, body: JSON.stringify(bodyObj) });
}

function parseMcpResponse(text) {
  const trimmed = (text || "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) return JSON.parse(trimmed);
  const dataLines = trimmed.split("\n").filter(l => l.startsWith("data:")).map(l => l.slice(5).trim()).filter(Boolean);
  for (let i = dataLines.length - 1; i >= 0; i--) {
    try { return JSON.parse(dataLines[i]); } catch {}
  }
  return null;
}

const MCP_CFG_KEY = "raycast_mcp_cfg_v1";
const mcpModal = document.getElementById("mcpModal");
const mcpUrlInput = document.getElementById("mcpUrlInput");
const mcpEndpoints = ["http://localhost:8267/mcp", "http://127.0.0.1:8267/mcp", "http://[::1]:8267/mcp"];
let hasConfiguredToken = false;

function showMcpError(error) {
  const status = document.getElementById("mcpStatus");
  status.style.color = "#f87171";
  status.textContent = error.message || String(error);
}

async function loadMcpSettings() {
  const raw = localStorage.getItem(MCP_CFG_KEY);
  let saved;
  try { saved = JSON.parse(raw); } catch { localStorage.removeItem(MCP_CFG_KEY); }
  if (typeof saved?.url === "string") mcpUrlInput.value = saved.url;
  if (saved && Object.hasOwn(saved, "token")) {
    // Discard the legacy plaintext copy; users re-enter it in Raycast preferences.
    localStorage.setItem(MCP_CFG_KEY, JSON.stringify({ url: mcpUrlInput.value }));
  }
  const bridge = window.webkit?.messageHandlers?.mcpTokenExists;
  if (bridge && await bridge.postMessage({})) {
    hasConfiguredToken = true;
    document.getElementById("mcpTokenStatus").textContent =
      "Token configured in Raycast. To change or clear it, update the extension preference, then quit and reopen the viewer.";
    renderConflictsModal();
    if (diffModal.classList.contains("open")) renderDiffModal();
  }
}

const mcpSettingsReady = loadMcpSettings().catch(showMcpError);
document.getElementById("mcpSyncBtn").onclick = () => mcpModal.classList.add("open");
document.getElementById("closeMcpBtn").onclick = () => mcpModal.classList.remove("open");

async function mcpCallTool(url, sessionId, name, args) {
  const headers = {
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
    ...(sessionId ? { "Mcp-Session-Id": sessionId } : {})
  };
  const res = await mcpHttpPost(url, headers, {
    jsonrpc: "2.0", id: Date.now(), method: "tools/call", params: { name, arguments: args }
  });
  if (res.status >= 400) throw new Error(`HTTP ${res.status}: ${res.text.slice(0, 140)}`);
  const parsed = parseMcpResponse(res.text);
  if (!parsed) throw new Error("Empty or invalid MCP JSON-RPC response.");
  if (parsed.error) throw new Error(parsed.error.message || JSON.stringify(parsed.error));
  if (!parsed.result || typeof parsed.result !== "object") {
    throw new Error("MCP response is missing a tool result.");
  }
  if (parsed.result.isError) {
    const errText = parsed.result.content?.find(c => c.type === "text")?.text || "MCP tool returned an error.";
    throw new Error(errText);
  }
  return parsed;
}

window.__onNativeSaveError = payload => {
  const msg = payload?.message || "Could not save changes to disk.";
  alert(msg);
};

const CUSTOM_TITLES_KEY = "raycast_custom_titles_v1";
const CUSTOM_TITLES = (() => {
  try { return JSON.parse(localStorage.getItem(CUSTOM_TITLES_KEY) || "{}"); } catch { return {}; }
})();
const CUSTOM_HK_GROUPS_KEY = "raycast_custom_hk_groups_v1";
const CUSTOM_HK_GROUPS = (() => {
  try { return JSON.parse(localStorage.getItem(CUSTOM_HK_GROUPS_KEY) || "{}"); } catch { return {}; }
})();

function getDisplayTitle(h) {
  return CUSTOM_TITLES[h.settingId] || CUSTOM_TITLES[h.combo] || h.title;
}

function cleanRaycastTitle(raw, combo, settingId) {
  if (settingId && CUSTOM_TITLES[settingId]) return CUSTOM_TITLES[settingId];
  if (combo && CUSTOM_TITLES[combo]) return CUSTOM_TITLES[combo];
  let t = (raw || "").replace(/\s+(Hotkey|Alias)$/, "").trim();
  // Application paths: c:r:applications::*::application::=::/Applications/Foo.app
  const appMatch = t.match(/application::=::.*\/([^/]+?)(?:\.app)?$/i);
  if (appMatch) return appMatch[1];
  // AI commands: c:r:ai::*::aiCommand::=::slug-or-ulid
  const aiMatch = t.match(/aiCommand::=::(.+)$/i);
  if (aiMatch) {
    const slug = aiMatch[1];
    if (/^[0-9A-HJKMNP-TV-Z]{26}$/.test(slug)) {
      const existing = DEFAULT_HOTKEYS.find(h => h.combo === combo && !h.title.startsWith("c:r:"));
      return existing ? existing.title : "Custom AI Command";
    }
    return slug.split(/[-_]+/).map(w => w ? w[0].toUpperCase() + w.slice(1) : "").join(" ");
  }
  // Generic internal Raycast IDs: c:r:scope::*::type::=::value
  if (t.includes("::=::")) {
    const tail = t.split("::=::").pop().replace(/\.app$/i, "");
    const base = tail.includes("/") ? tail.split("/").pop() : tail;
    if (/^[0-9A-HJKMNP-TV-Z]{26}$/.test(base)) {
      const existing = DEFAULT_HOTKEYS.find(h => h.combo === combo && !h.title.startsWith("c:r:"));
      return existing ? existing.title : "Custom Command";
    }
    return base.split(/[-_]+/).map(w => w ? w[0].toUpperCase() + w.slice(1) : "").join(" ");
  }
  return t;
}

function inferGroup(groupStr) {
  const g = (groupStr || "").toLowerCase();
  const fallback = GROUPS.core ? "core" : Object.keys(GROUPS)[0];
  if (g.includes("window") && GROUPS.window) return "window";
  if (g.includes("application") && GROUPS.apps) return "apps";
  if ((g.includes("ai") || g.includes("dictat")) && GROUPS.ai) return "ai";
  if (g.includes("cleanshot") && GROUPS.cleanshot) return "cleanshot";
  if ((g.includes("ai") || g.includes("dictat") || g.includes("cleanshot") || g.includes("snippet") || g.includes("clipboard") || g.includes("note") || g.includes("quicklink")) && GROUPS.productivity) return "productivity";
  if ((g.includes("system") || g.includes("focus") || g.includes("audio")) && GROUPS.system) return "system";
  return fallback;
}

async function mcpConnect() {
  await mcpSettingsReady;
  const url = mcpUrlInput.value.trim();
  if (!mcpEndpoints.includes(url)) {
    throw new Error("Use http://localhost:8267/mcp, http://127.0.0.1:8267/mcp, or http://[::1]:8267/mcp.");
  }
  if (!hasConfiguredToken) {
    throw new Error("Set the MCP Bearer Token in Raycast extension settings, then reopen the viewer.");
  }
  localStorage.setItem(MCP_CFG_KEY, JSON.stringify({ url }));
  const initHeaders = { "Content-Type": "application/json", "Accept": "application/json, text/event-stream" };
  const initRes = await mcpHttpPost(url, initHeaders, {
    jsonrpc: "2.0", id: 1, method: "initialize",
    params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "raycast-hotkeys-map", version: "1.0.0" } }
  });
  if (initRes.status >= 400) throw new Error(`HTTP ${initRes.status} — check your MCP Bearer Token.`);
  const sessionId = initRes.sessionId;
  const listRes = await mcpHttpPost(url, { ...initHeaders, ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}) }, {
    jsonrpc: "2.0", id: 2, method: "tools/list", params: {}
  });
  if (listRes.status >= 400) throw new Error(`Could not list MCP tools (HTTP ${listRes.status}).`);
  const listJson = parseMcpResponse(listRes.text);
  const tools = listJson?.result?.tools || [];
  return { url, sessionId, tools };
}

async function runMcpSync({ silent = false } = {}) {
  const statusEl = document.getElementById("mcpStatus");
  const pill = document.getElementById("mcpStatusPill");
  pill.style.display = "inline-flex";
  pill.innerHTML = `<span style="width:7px;height:7px;border-radius:50%;background:#fbbf24;display:inline-block"></span> MCP Syncing…`;
  if (!silent) {
    statusEl.style.color = "var(--text-muted)";
    statusEl.textContent = "Connecting to Raycast MCP Server…";
  }
  try {
    const { url, sessionId, tools } = await mcpConnect();
    const searchTool = tools.find(t => /search[-_]?settings/i.test(t.name));
    if (!searchTool) throw new Error("Connected, but Settings extension is not enabled under Shared Extensions.");

    if (!silent) statusEl.textContent = "Fetching Hyper Key configuration…";
    try {
      const hkRes = await mcpCallTool(url, sessionId, searchTool.name, { query: "hyper key", limit: 20, tier: "general" });
      const hkText = hkRes?.result?.content?.find(c => c.type === "text")?.text || "{}";
      const hkSettings = (JSON.parse(hkText).settings || []);
      const incShift = hkSettings.find(s => s.id === "general:hyperKeyIncludeShift");
      if (incShift && typeof incShift.currentValue === "boolean") {
        state.hyperIncludeShift = incShift.currentValue;
        document.getElementById("hyperModeBtn").textContent = state.hyperIncludeShift ? "Hyper: ⌃⌥⇧⌘" : "Hyper: ⌃⌥⌘";
      }
      const hkCode = hkSettings.find(s => s.id === "general:hyperKeyCode");
      if (hkCode && typeof hkCode.currentValue === "string") {
        const codeMap = { caps_lock: "Caps", right_option: "OptR", right_command: "CmdR", left_option: "OptL", left_command: "CmdL" };
        state.hyperKeyPhysical = codeMap[hkCode.currentValue] || (hkCode.currentValue.toUpperCase().startsWith("F") ? hkCode.currentValue.toUpperCase() : "Caps");
      }
    } catch {}

    if (!silent) statusEl.textContent = "Fetching all hotkeys from Raycast…";
    const foundHotkeys = [];
    let cursor = undefined;
    for (let page = 0; page < 10; page++) {
      const r = await mcpCallTool(url, sessionId, searchTool.name, { query: "hotkey", limit: 200, ...(cursor ? { cursor } : {}) });
      const textBlock = r?.result?.content?.find(c => c.type === "text")?.text || "{}";
      const parsed = JSON.parse(textBlock);
      const settings = parsed.settings || parsed.object?.settings || [];
      settings.forEach(s => {
        if (s.valueType === "hotkey" && s.currentValue && s.currentValue !== "(none)") {
          const parsedKey = parseRaycastHotkeyValue(s.currentValue);
          if (parsedKey) {
            const customGrp = CUSTOM_HK_GROUPS[s.id] || CUSTOM_HK_GROUPS[s.currentValue];
            const validGrp = (customGrp && GROUPS[customGrp]) ? customGrp : inferGroup(s.group);
            foundHotkeys.push({
              settingId: s.id,
              title: cleanRaycastTitle(s.title, s.currentValue, s.id),
              sub: (s.group || "").replace(/^Commands \/ /, "") || "General",
              group: validGrp,
              combo: s.currentValue,
              key: parsedKey.key,
              mods: parsedKey.mods
            });
          }
        }
      });
      if (!parsed.hasMore || !parsed.nextCursor) break;
      cursor = parsed.nextCursor;
    }

    if (!silent) statusEl.textContent = "Fetching all aliases from Raycast…";
    const foundAliases = [];
    cursor = undefined;
    for (let page = 0; page < 10; page++) {
      const r = await mcpCallTool(url, sessionId, searchTool.name, { query: "alias", limit: 200, ...(cursor ? { cursor } : {}) });
      const textBlock = r?.result?.content?.find(c => c.type === "text")?.text || "{}";
      const parsed = JSON.parse(textBlock);
      const settings = parsed.settings || parsed.object?.settings || [];
      settings.forEach(s => {
        if (s.valueType === "string" && s.id.endsWith(":alias") && s.currentValue) {
          foundAliases.push({ alias: s.currentValue, title: cleanRaycastTitle(s.title, ""), group: (s.group || "").replace(/^Commands \/ /, "") });
        }
      });
      if (!parsed.hasMore || !parsed.nextCursor) break;
      cursor = parsed.nextCursor;
    }

    if (foundHotkeys.length > 0) {
      // Preserve local pending rebinds, pinned '?' keys, and planned drafts across MCP syncs
      const prevById = new Map();
      const prevByTitle = new Map();
      const prevDrafts = [];
      HOTKEYS.forEach(h => {
        if (h.draft) { prevDrafts.push(h); return; }
        if (h.settingId) prevById.set(h.settingId, h);
        prevByTitle.set(h.title, h);
      });
      foundHotkeys.forEach(fh => {
        const prev = (fh.settingId && prevById.get(fh.settingId)) || prevByTitle.get(fh.title);
        if (!prev) return;
        if (prev.cleared) {
          fh.originalCombo = fh.combo;
          fh.originalKey = fh.key;
          fh.originalMods = [...fh.mods];
          fh.combo = "(none)";
          fh.key = "";
          fh.mods = [];
          fh.cleared = true;
          fh.rebound = true;
        } else if (prev.rebound) {
          if (fh.combo !== prev.combo) {
            fh.originalCombo = fh.combo;
            fh.originalKey = fh.key;
            fh.originalMods = [...fh.mods];
            fh.combo = prev.combo;
            fh.key = prev.key;
            fh.mods = [...prev.mods];
            fh.rebound = true;
          }
        } else if (fh.key === "?" && prev.key && prev.key !== "?") {
          fh.key = prev.key;
          fh.combo = prev.combo;
        }
      });
      HOTKEYS = [...foundHotkeys, ...prevDrafts];
    }
    ALIASES.length = 0;
    foundAliases.forEach(a => ALIASES.push(a));
    const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const refreshSvg = `<svg class="mcp-refresh-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`;
    pill.innerHTML = `<span style="width:7px;height:7px;border-radius:50%;background:#34d399;display:inline-block;flex-shrink:0"></span><span>MCP · ${escHtml(timeStr)}</span>${refreshSvg}`;
    statusEl.style.color = "#34d399";
    statusEl.textContent = `✓ Synced ${foundHotkeys.length} live hotkeys & ${foundAliases.length} aliases from Raycast!`;
    setStarterData(false);
    setHasUserHotkeys(true);
    undoStack.length = 0;
    redoStack.length = 0;
    persistUserState();
    render();
  } catch (err) {
    const refreshSvg = `<svg class="mcp-refresh-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`;
    pill.innerHTML = `<span style="width:7px;height:7px;border-radius:50%;background:#f87171;display:inline-block;flex-shrink:0"></span><span>MCP Offline</span>${refreshSvg}`;
    statusEl.style.color = "#f87171";
    statusEl.textContent = `✗ ${err.message || err}`;
  }
}

document.getElementById("runMcpSyncBtn").onclick = () => runMcpSync({ silent: false });
document.getElementById("mcpStatusPill").onclick = () => runMcpSync({ silent: true });
mcpSettingsReady.then(() => {
  if (hasConfiguredToken) runMcpSync({ silent: true });
});

const diffModal = document.getElementById("diffModal");

function renderDiffModal() {
  const rebinds = HOTKEYS.filter(h => h.rebound);
  const list = document.getElementById("diffList");
  const meta = document.getElementById("diffSummaryMeta");
  const confirmMcpBtn = document.getElementById("diffConfirmMcpBtn");
  const hasMcpToken = hasConfiguredToken;
  const mcpEligible = rebinds.filter(h => h.settingId).length;

  list.innerHTML = "";
  if (rebinds.length === 0) {
    meta.textContent = "All pending changes have been applied or reverted.";
    list.innerHTML = `<div class="empty-state">No pending changes.</div>`;
    confirmMcpBtn.style.display = "none";
    return;
  }

  const rebindCount = rebinds.filter(h => !h.cleared).length;
  const clearCount = rebinds.filter(h => h.cleared).length;
  const parts = [];
  if (rebindCount) parts.push(`${rebindCount} rebind${rebindCount === 1 ? "" : "s"}`);
  if (clearCount) parts.push(`${clearCount} clear${clearCount === 1 ? "" : "s"}`);
  meta.textContent = `${parts.join(" · ")} ready to apply to Raycast.${hasMcpToken && mcpEligible < rebinds.length ? ` (${rebinds.length - mcpEligible} without settingId — sync via MCP first)` : ""}`;

  confirmMcpBtn.style.display = (hasMcpToken && mcpEligible > 0) ? "inline-flex" : "none";
  confirmMcpBtn.textContent = `Confirm & Apply via MCP (${mcpEligible})`;

  rebinds.forEach(h => {
    const idx = HOTKEYS.indexOf(h);
    const g = GROUPS[h.group] || { name: h.group, color: "#888888" };
    const col = safeColor(g.color);
    const oldCombo = h.originalCombo || "?";
    const oldComfort = h.originalKey && h.originalMods ? getComfort({ key: h.originalKey, mods: h.originalMods }) : null;
    const newComfort = h.cleared ? null : getComfort(h);
    const conflict = h.cleared ? null : getDropConflictLabel(h, idx);
    const row = document.createElement("div");
    row.className = "hotkey-item";
    row.style.cursor = "default";
    row.innerHTML = `
      <div class="hotkey-left">
        <div class="hotkey-bar" style="background:${col}"></div>
        <div style="min-width:0">
          <div class="hotkey-name">${escHtml(getDisplayTitle(h))}</div>
          <div class="hotkey-group">${escHtml(g.name)} · ${escHtml(h.sub)}${!h.settingId ? ` · <span style="color:#fbbf24">local only</span>` : ""}</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;flex-wrap:wrap">
        <span class="diff-old">${escHtml(oldCombo)}</span>
        <span class="diff-arrow">→</span>
        ${h.cleared ? `<span class="diff-del">(cleared)</span>` : `<span class="diff-new">${escHtml(formatCombo(h))}</span>`}
        ${oldComfort && newComfort && oldComfort.label !== newComfort.label ? `<span class="badge-mini ${newComfort.cls}">${oldComfort.label} → ${newComfort.label}</span>` : ""}
        ${conflict ? `<span class="badge-mini badge-warn" title="${escHtml(conflict)}">⚠ Conflict</span>` : ""}
        <button class="link-btn diff-revert-btn" title="Revert this change" style="font-size:11px;padding:2px 6px">↩ Revert</button>
      </div>
    `;
    row.querySelector(".diff-revert-btn").disabled = isApplyingMcp;
    row.querySelector(".diff-revert-btn").onclick = () => {
      if (isApplyingMcp) return;
      undoRebind(idx);
      renderDiffModal();
    };
    list.appendChild(row);
  });
}

function openDiffModal() {
  renderDiffModal();
  diffModal.classList.add("open");
}

document.getElementById("closeDiffBtn").onclick = () => { if (!isApplyingMcp) diffModal.classList.remove("open"); };
document.getElementById("diffCancelBtn").onclick = () => { if (!isApplyingMcp) diffModal.classList.remove("open"); };
document.getElementById("barReviewDiffBtn").onclick = () => openDiffModal();
document.getElementById("diffCopyBtn").onclick = () => document.getElementById("barCopyRebindsBtn").click();
document.getElementById("diffApplyAiBtn").onclick = event => {
  if (isApplyingMcp) { event.preventDefault(); return; }
  copyAiPrompt(event);
  diffModal.classList.remove("open");
};

function setMcpApplyBusy(busy) {
  isApplyingMcp = busy;
  const confirmBtn = document.getElementById("diffConfirmMcpBtn");
  const cancelBtn = document.getElementById("diffCancelBtn");
  const closeBtn = document.getElementById("closeDiffBtn");
  const discardBtn = document.getElementById("barDiscardRebindsBtn");
  if (confirmBtn) confirmBtn.disabled = busy;
  if (cancelBtn) cancelBtn.disabled = busy;
  if (closeBtn) closeBtn.disabled = busy;
  if (discardBtn) discardBtn.disabled = busy;
  document.querySelectorAll(".diff-revert-btn").forEach(b => { b.disabled = busy; });
}

async function applyRebindsViaMcp(triggerBtn, { skipConfirm = false } = {}) {
  if (isApplyingMcp) return;
  const rebinds = HOTKEYS.filter(h => h.rebound);
  if (!rebinds.length) return;
  if (!skipConfirm && !confirm(`Apply ${rebinds.length} rebound hotkey(s) directly to Raycast via MCP?`)) return;
  const plan = rebinds
    .filter(h => h.settingId)
    .map(h => ({
      ref: h,
      settingId: h.settingId,
      cleared: Boolean(h.cleared),
      key: h.key,
      mods: [...h.mods]
    }));
  const origText = triggerBtn.textContent;
  setMcpApplyBusy(true);
  triggerBtn.textContent = "Applying…";
  try {
    if (plan.length === 0) {
      throw new Error("None of the pending changes have a Raycast settingId. Run MCP Sync first.");
    }
    const { url, sessionId, tools } = await mcpConnect();
    const updateTool = tools.find(t => /update[-_]?setting/i.test(t.name));
    if (!updateTool) throw new Error("update-setting tool not available on MCP server.");
    let applied = 0;
    const clearedToRemove = new Set();
    try {
      for (const item of plan) {
        const h = item.ref;
        if (item.cleared) {
          try {
            await mcpCallTool(url, sessionId, updateTool.name, { id: item.settingId, value: null });
          } catch {
            await mcpCallTool(url, sessionId, updateTool.name, { id: item.settingId, value: "" });
          }
          clearedToRemove.add(h);
          applied++;
        } else {
          const modifiers = item.mods.filter(m => ["ctrl","opt","shift","cmd"].includes(m)).map(m => m === "opt" ? "alt" : m);
          await mcpCallTool(url, sessionId, updateTool.name, { id: item.settingId, value: { modifiers, key: item.key } });
          h.rebound = false;
          delete h.originalCombo;
          delete h.originalKey;
          delete h.originalMods;
          applied++;
        }
      }
    } finally {
      if (applied > 0) {
        if (clearedToRemove.size > 0) {
          HOTKEYS = HOTKEYS.filter(h => !clearedToRemove.has(h));
        }
        undoStack.length = 0;
        redoStack.length = 0;
        persistUserState();
      }
    }
    triggerBtn.textContent = `Applied ${applied} ✓`;
    setTimeout(() => {
      setMcpApplyBusy(false);
      diffModal.classList.remove("open");
      render();
    }, 900);
  } catch (err) {
    setMcpApplyBusy(false);
    alert(`MCP Apply failed: ${err.message || err}`);
    triggerBtn.textContent = origText;
    render();
    renderConflictsModal();
    if (diffModal.classList.contains("open")) renderDiffModal();
  }
}

document.getElementById("applyViaMcpBtn").onclick = () => openDiffModal();
document.getElementById("barApplyMcpBtn").onclick = () => openDiffModal();
document.getElementById("diffConfirmMcpBtn").onclick = e => applyRebindsViaMcp(e.currentTarget, { skipConfirm: true });

document.getElementById("barCopyRebindsBtn").onclick = () => {
  const rebinds = HOTKEYS.filter(h => h.rebound);
  const md = rebinds.map(h => h.cleared ? `- [ ] **${h.title}** → *(clear hotkey)*` : `- [ ] **${h.title}** → \`${formatCombo(h)}\` (${h.combo})`).join("\n");
  navigator.clipboard.writeText(md).then(() => {
    const b = document.getElementById("barCopyRebindsBtn");
    b.textContent = "Copied ✓";
    setTimeout(() => renderConflictsModal(), 1200);
  });
};
document.getElementById("barDiscardRebindsBtn").onclick = () => {
  if (isApplyingMcp) return;
  if (!confirm("Discard all pending rebinds and clears and restore original shortcuts?")) return;
  pushUndoSnapshot("Discard all pending changes");
  HOTKEYS.forEach((h, idx) => {
    if (h.rebound) {
      if (h.originalCombo) {
        h.combo = h.originalCombo;
        h.key = h.originalKey;
        h.mods = [...h.originalMods];
      }
      h.rebound = false;
      delete h.cleared;
      delete h.originalCombo;
      delete h.originalKey;
      delete h.originalMods;
    }
  });
  persistUserState();
  render();
};

const conflictsModal = document.getElementById("conflictsModal");
document.getElementById("conflictsBtn").onclick = () => {
  conflictsModal.classList.add("open");
  renderConflictsModal();
};
document.getElementById("closeConflictsBtn").onclick = () => {
  state.rebindingIndex = null;
  conflictsModal.classList.remove("open");
};
document.getElementById("resetIgnoredBtn").onclick = () => {
  ignoredConflicts.clear();
  persistUserState();
  render();
};
// Scripted clicks must not hand URLs off to other applications.
window.addEventListener("click", event => {
  if (window.webkit?.messageHandlers && !event.isTrusted && event.target.closest?.("a[href]")) event.preventDefault();
}, true);

function copyAiPrompt(event) {
  const rebinds = HOTKEYS.filter(h => h.rebound);
  if (!rebinds.length) { event.preventDefault(); return; }
  const lines = rebinds.map(h => h.cleared ? `- "${h.title}" -> (clear / remove hotkey)` : `- "${h.title}" -> ${h.combo}`).join("\n");
  const prompt = `Please update these Raycast command hotkeys for me:\n${lines}`;
  const button = event.currentTarget;
  navigator.clipboard.writeText(prompt).then(() => {
    button.textContent = "Copied & Opening AI…";
    setTimeout(() => renderConflictsModal(), 1500);
  }).catch(() => alert("Could not copy the rebind prompt."));
}
document.getElementById("applyViaAiBtn").onclick = copyAiPrompt;
document.getElementById("barApplyAiBtn").onclick = copyAiPrompt;

document.getElementById("copyRebindsBtn").onclick = () => {
  const rebinds = HOTKEYS.filter(h => h.rebound);
  const md = rebinds.map(h => h.cleared ? `- [ ] **${h.title}** → *(clear hotkey)*` : `- [ ] **${h.title}** → \`${formatCombo(h)}\` (${h.combo})`).join("\n");
  navigator.clipboard.writeText(md).then(() => {
    const b = document.getElementById("copyRebindsBtn");
    b.textContent = "Copied ✓";
    setTimeout(() => renderConflictsModal(), 1200);
  });
};

function handleCapturedCombo({ key, ctrl, opt, shift, cmd }) {
  if (state.rebindingIndex !== null) {
    if (key === "Escape") {
      state.rebindingIndex = null;
      render();
      return true;
    }
    if (!key || ["CmdL","CmdR","OptL","OptR","Ctrl","Escape"].includes(key)) return false;
    if (!ctrl && !opt && !shift && !cmd) return false;
    const mods = [];
    let prefix = "";
    if (ctrl)  { mods.push("ctrl");  prefix += "⌃"; }
    if (opt)   { mods.push("opt");   prefix += "⌥"; }
    if (shift) { mods.push("shift"); prefix += "⇧"; }
    if (cmd)   { mods.push("cmd");   prefix += "⌘"; }
    if (ctrl && opt && shift && cmd) mods.push("hyper");
    const targetIdx = state.rebindingIndex;
    state.rebindingIndex = null;
    applyRebind(targetIdx, { key, mods, combo: `${prefix}${key}` });
    return true;
  }
  if (state.pinningIndex !== null) {
    if (key === "Escape") {
      state.pinningIndex = null;
      render();
      return true;
    }
    if (key && !["CmdL","CmdR","OptL","OptR","Ctrl"].includes(key)) {
      const h = HOTKEYS[state.pinningIndex];
      h.key = key;
      h.combo = h.combo.replace("?", key);
      setHasUserHotkeys(true);
      persistUserState();
      state.pinningIndex = null;
      render();
      return true;
    }
  }
  if (practiceState.active && practiceState.current) {
    return evaluatePracticeInput({ key, ctrl, opt, shift, cmd });
  }
  return false;
}

window.__onNativeKeyCapture = payload => {
  const data = payload || {};
  handleCapturedCombo({ ...data, key: translatePhysicalKey(data.key) });
};

document.querySelectorAll(".rebind-mod-pick").forEach(btn => {
  btn.onclick = () => {
    const mod = btn.dataset.mod;
    const m = state.rebindPickerMods;
    if (mod === "hyper") {
      const hyperMods = state.hyperIncludeShift ? ["ctrl","opt","shift","cmd"] : ["ctrl","opt","cmd"];
      const allOn = hyperMods.every(x => m.has(x)) && (state.hyperIncludeShift || !m.has("shift"));
      m.clear();
      if (!allOn) hyperMods.forEach(x => m.add(x));
    } else {
      if (m.has(mod)) m.delete(mod); else m.add(mod);
    }
    syncNativeKeyCapture();
  };
});

document.getElementById("clearBindingBannerBtn").onclick = () => {
  if (state.rebindingIndex !== null) clearBinding(state.rebindingIndex);
};

document.getElementById("cancelRebindBtn").onclick = () => {
  state.rebindingIndex = null;
  render();
};

window.addEventListener("keydown", e => {
  // 0. Rebind capture (works from Key Inspector, Hotkeys list, and Conflict Resolver)
  if (state.rebindingIndex !== null) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      state.rebindingIndex = null;
      render();
      return;
    }
    const keyId = mapEventKey(e);
    if (handleCapturedCombo({ key: keyId, ctrl: e.ctrlKey, opt: e.altKey, shift: e.shiftKey, cmd: e.metaKey })) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    return;
  }

  // 1. Inline ? key pinning
  if (state.pinningIndex !== null) {
    e.preventDefault();
    e.stopImmediatePropagation();
    const keyId = mapEventKey(e) || (e.key.length === 1 ? e.key.toUpperCase() : null);
    handleCapturedCombo({ key: keyId, ctrl: false, opt: false, shift: false, cmd: false });
    return;
  }

  // 2. Practice Mode. Leave keyboard navigation and select typeahead to WebKit.
  if (practiceState.active) {
    if (isPracticeControl(e.target)) {
      // Escape closes from buttons, but a select needs it to dismiss its own menu.
      if (e.key === "Escape" && e.target.closest("button")) {
        e.preventDefault();
        closePractice();
      }
      e.stopImmediatePropagation();
      return;
    }
    const keyId = mapEventKey(e);
    if (evaluatePracticeInput({ key: keyId, ctrl: e.ctrlKey, opt: e.altKey, shift: e.shiftKey, cmd: e.metaKey })) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    return;
  }

  // 3. Live Test
  if (!state.liveTest || document.activeElement.tagName === "INPUT") return;
  const keyId = mapEventKey(e);
  const parts = [];
  if (e.ctrlKey) parts.push("⌃");
  if (e.altKey) parts.push("⌥");
  if (e.shiftKey) parts.push("⇧");
  if (e.metaKey) parts.push("⌘");
  if (keyId && !["CmdL","CmdR","OptL","OptR","Ctrl"].includes(keyId)) parts.push(keyId);
  document.getElementById("liveReadout").textContent = parts.join("") || e.code;
  if (keyId) {
    state.selectedKey = keyId;
    render();
    const el = document.querySelector(`[data-key-id="${keyId}"]`);
    if (el) el.classList.add("live-pressed");
  }
});

// Dropdown popovers
function closeAllMenus() {
  document.querySelectorAll(".menu-popover.open").forEach(m => m.classList.remove("open"));
}
document.querySelectorAll(".menu-trigger").forEach(btn => {
  btn.onclick = e => {
    e.stopPropagation();
    const target = document.getElementById(btn.dataset.menu);
    const wasOpen = target.classList.contains("open");
    closeAllMenus();
    if (!wasOpen) target.classList.add("open");
  };
});
document.addEventListener("click", () => closeAllMenus());
document.querySelectorAll("#toolsMenu .btn, #exportMenu .btn").forEach(b => {
  b.addEventListener("click", () => closeAllMenus());
});
document.querySelectorAll(".modal-backdrop").forEach(backdrop => {
  backdrop.addEventListener("click", e => {
    if (e.target !== backdrop) return;
    if (backdrop.id === "diffModal" && isApplyingMcp) return;
    backdrop.classList.remove("open");
    if (backdrop.id === "practiceModal") {
      practiceState.active = false;
      syncNativeKeyCapture();
    } else if (backdrop.id === "conflictsModal") {
      state.rebindingIndex = null;
      syncNativeKeyCapture();
    }
  });
});

document.getElementById("mapModeBtn").onclick = () => {
  state.freeKeyMode = false;
  state.heatmap = false;
  state.strainMode = false;
  render();
};

document.getElementById("clearFiltersBtn").onclick = () => {
  state.search = "";
  document.getElementById("searchInput").value = "";
  state.modFilter = "all";
  state.activeGroups = new Set(Object.keys(GROUPS));
  state.activeAppLayers.clear();
  state.selectedKey = null;
  render();
};

const CUSTOM_APPS_KEY = "raycast_custom_app_layers_v1";
try {
  const hiddenApps = JSON.parse(localStorage.getItem("raycast_hidden_app_layers_v1") || "[]");
  hiddenApps.forEach(id => { delete APP_LAYERS[id]; });
  const savedApps = JSON.parse(localStorage.getItem(CUSTOM_APPS_KEY) || "{}");
  Object.assign(APP_LAYERS, savedApps);
} catch {}

const customAppModal = document.getElementById("customAppModal");
window.__onRunningApps = apps => {
  const sel = document.getElementById("runningAppSelect");
  sel.innerHTML = `<option value="">Select a running macOS app…</option>` +
    apps.map(a => `<option value="${escHtml(a.pid)}" data-name="${escHtml(a.name)}">${escHtml(a.name)}</option>`).join("");
};
window.__onScannedShortcuts = res => {
  const st = document.getElementById("scanAppStatus");
  if (res.error) {
    st.style.color = "#f87171";
    st.textContent = res.error;
    return;
  }
  const items = res.items || [];
  st.style.color = "#34d399";
  st.textContent = `✓ Imported ${items.length} menu shortcuts! Review below and click Save App Layer.`;
  document.getElementById("customAppLines").value = items.map(i => `${i.title} | ${i.combo}`).join("\n");
};

document.getElementById("addAppLayerBtn").onclick = () => {
  document.getElementById("scanAppStatus").textContent = "";
  customAppModal.classList.add("open");
  if (window.webkit?.messageHandlers?.listRunningApps) {
    window.webkit.messageHandlers.listRunningApps.postMessage({});
  }
};

document.getElementById("scanAppBtn").onclick = () => {
  const sel = document.getElementById("runningAppSelect");
  const pid = parseInt(sel.value, 10);
  const st = document.getElementById("scanAppStatus");
  if (!pid) { st.style.color = "#fbbf24"; st.textContent = "Choose a running app first."; return; }
  const appName = sel.options[sel.selectedIndex]?.dataset?.name || "";
  if (appName && !document.getElementById("customAppName").value.trim()) {
    document.getElementById("customAppName").value = appName;
  }
  st.style.color = "var(--text-muted)";
  st.textContent = `Scanning ${appName} menu bar…`;
  window.webkit?.messageHandlers?.scanAppShortcuts?.postMessage({ pid });
};

window.__onMacosScanned = res => {
  const st = document.getElementById("scanAppStatus");
  const items = res.items || [];
  document.getElementById("customAppName").value = "macOS";
  document.getElementById("customAppColor").value = "#64748b";
  document.getElementById("customAppLines").value = items.map(i => `${i.title} | ${i.combo}`).join("\n");
  st.style.color = "#34d399";
  st.textContent = `✓ Read ${items.length} enabled macOS system shortcuts! Click Save App Layer to replace the macOS layer.`;
};

document.getElementById("scanMacosBtn").onclick = () => {
  const st = document.getElementById("scanAppStatus");
  st.style.color = "var(--text-muted)";
  st.textContent = "Reading macOS com.apple.symbolichotkeys.plist…";
  window.webkit?.messageHandlers?.scanMacosShortcuts?.postMessage({});
};

const APP_PRESETS = {
  arc: {
    name: "Arc",
    color: "#3b82f6",
    lines: [
      "Command Bar | ⌘T",
      "Toggle Sidebar | ⌘S",
      "Copy Current URL | ⇧⌘C",
      "Split View | ⌃⇧=",
      "New Little Arc | ⌥⌘N",
      "Switch Space Left | ⌃⌥ArrowLeft",
      "Switch Space Right | ⌃⌥ArrowRight"
    ]
  },
  figma: {
    name: "Figma",
    color: "#ec4899",
    lines: [
      "Quick Actions | ⌘/",
      "Auto Layout | ⇧A",
      "Frame Selection | ⌥⌘G",
      "Create Component | ⌥⌘K",
      "Toggle UI | ⌘\\",
      "Copy Properties | ⌥⌘C",
      "Paste Properties | ⌥⌘V"
    ]
  },
  linear: {
    name: "Linear",
    color: "#6366f1",
    lines: [
      "Command Menu | ⌘K",
      "New Issue | C",
      "Search | ⌘/",
      "Go to Inbox | G",
      "Filter Issues | F",
      "Copy Issue ID | ⇧⌘.",
      "Toggle Sidebar | ["
    ]
  },
  notion: {
    name: "Notion",
    color: "#e2e8f0",
    lines: [
      "Quick Find | ⌘P",
      "Search | ⌘K",
      "Toggle Sidebar | ⌘\\",
      "New Page | ⌘N",
      "Toggle Dark Mode | ⇧⌘L",
      "Duplicate Block | ⌘D",
      "Move Block Up | ⇧⌘ArrowUp"
    ]
  }
};

document.querySelectorAll(".app-preset-btn").forEach(btn => {
  btn.onclick = () => {
    const preset = APP_PRESETS[btn.dataset.preset];
    if (!preset) return;
    document.getElementById("customAppName").value = preset.name;
    document.getElementById("customAppColor").value = preset.color;
    document.getElementById("customAppLines").value = preset.lines.join("\n");
    const st = document.getElementById("scanAppStatus");
    st.style.color = "#34d399";
    st.textContent = `✓ Loaded ${preset.lines.length} ${preset.name} preset shortcuts. Click Save App Layer to add.`;
  };
});

document.getElementById("importAppJsonBtn").onclick = () => document.getElementById("appJsonFileInput").click();
document.getElementById("appJsonFileInput").onchange = e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const st = document.getElementById("scanAppStatus");
    try {
      const raw = String(reader.result || "").replace(/^\s*\/\/.*$/gm, "");
      const data = JSON.parse(raw);
      const lines = [];
      const toSym = s => String(s || "").replace(/left_command|right_command|command|cmd|meta|mod/gi, "⌘").replace(/left_control|right_control|control|ctrl/gi, "⌃").replace(/left_option|right_option|option|alt|opt/gi, "⌥").replace(/left_shift|right_shift|shift/gi, "⇧").replace(/\+/g, "");
      const MAC_KEYCODE_MAP = {
        0:"A",1:"S",2:"D",3:"F",4:"H",5:"G",6:"Z",7:"X",8:"C",9:"V",11:"B",12:"Q",13:"W",14:"E",15:"R",
        16:"Y",17:"T",18:"1",19:"2",20:"3",21:"4",22:"6",23:"5",24:"=",25:"9",26:"7",27:"-",28:"8",29:"0",
        30:"]",31:"O",32:"U",33:"[",34:"I",35:"P",36:"↩",37:"L",38:"J",39:"'",40:"K",41:";",42:"\\",
        43:",",44:"/",45:"N",46:"M",47:".",48:"⇥",49:"Space",50:"`",51:"⌫",53:"⎋",
        122:"F1",120:"F2",99:"F3",118:"F4",96:"F5",97:"F6",98:"F7",100:"F8",101:"F9",109:"F10",103:"F11",111:"F12",
        123:"←",124:"→",125:"↓",126:"↑"
      };
      const SPECIAL_KEY_MAP = {
        left_arrow: "←", right_arrow: "→", up_arrow: "↑", down_arrow: "↓",
        arrowleft: "←", arrowright: "→", arrowup: "↑", arrowdown: "↓",
        left: "←", right: "→", up: "↑", down: "↓",
        return_or_enter: "↩", return: "↩", enter: "↩",
        delete_or_backspace: "⌫", backspace: "⌫", delete: "⌫",
        escape: "⎋", esc: "⎋", spacebar: "Space", space: "Space", tab: "⇥",
        grave_accent_and_tilde: "`", hyphen: "-", equal_sign: "=",
        open_bracket: "[", close_bracket: "]", backslash: "\\",
        semicolon: ";", quote: "'", comma: ",", period: ".", slash: "/"
      };
      const normalizeImportedKey = (rawKey, keyCode) => {
        if (rawKey !== undefined && rawKey !== null && String(rawKey).trim() !== "") {
          const s = String(rawKey).trim();
          const low = s.toLowerCase();
          if (SPECIAL_KEY_MAP[low]) return SPECIAL_KEY_MAP[low];
          if (/^f([1-9]|1[0-2])$/i.test(s)) return s.toUpperCase();
          if (s.length === 1) return s.toUpperCase();
        }
        if (typeof keyCode === "number" && MAC_KEYCODE_MAP[keyCode]) return MAC_KEYCODE_MAP[keyCode];
        return "";
      };

      if (Array.isArray(data)) {
        // VS Code / Cursor keybindings.json
        data.forEach(item => {
          if (item.key && item.command && !String(item.command).startsWith("-")) {
            const parts = String(item.key).split("+").map(s => s.trim());
            const keyStr = normalizeImportedKey(parts.pop());
            if (!keyStr) return;
            const modStr = parts.map(toSym).join("");
            const title = String(item.command).split(".").pop().replace(/([A-Z])/g, " $1").trim();
            lines.push(`${title} | ${modStr}${keyStr}`);
          }
        });
      } else if (data && typeof data === "object" && Array.isArray(data.profiles)) {
        // Karabiner-Elements karabiner.json
        data.profiles.forEach(prof => {
          const rules = prof?.complex_modifications?.rules || [];
          rules.forEach(rule => {
            const title = rule.description || "Karabiner Rule";
            (rule.manipulators || []).forEach(m => {
              const kc = m?.from?.key_code;
              const mods = m?.from?.modifiers?.mandatory || [];
              const keyStr = normalizeImportedKey(kc);
              if (keyStr && mods.length) {
                const modStr = mods.map(toSym).join("");
                lines.push(`${title} | ${modStr}${keyStr}`);
              }
            });
          });
        });
      } else if (data && typeof data === "object" && Array.isArray(data.BTTPresetContent)) {
        // BetterTouchTool .bttpreset JSON
        const walkBtt = arr => {
          (arr || []).forEach(item => {
            if (Array.isArray(item.BTTTriggers)) walkBtt(item.BTTTriggers);
            if (typeof item.BTTShortcutKeyCode === "number" && typeof item.BTTShortcutModifierKeys === "number") {
              const mods = item.BTTShortcutModifierKeys;
              let prefix = "";
              if (mods & 262144) prefix += "⌃";
              if (mods & 524288) prefix += "⌥";
              if (mods & 131072) prefix += "⇧";
              if (mods & 1048576) prefix += "⌘";
              const title = item.BTTTriggerName || item.BTTPredefinedActionName || "BTT Shortcut";
              const keyStr = normalizeImportedKey(item.BTTShortcutKeyName, item.BTTShortcutKeyCode);
              if (prefix && keyStr) lines.push(`${title} | ${prefix}${keyStr}`);
            }
          });
        };
        walkBtt(data.BTTPresetContent);
      } else if (data && typeof data === "object") {
        // Obsidian hotkeys.json
        Object.entries(data).forEach(([cmd, bindings]) => {
          if (Array.isArray(bindings)) {
            bindings.forEach(b => {
              if (b && b.key) {
                const keyStr = normalizeImportedKey(b.key);
                if (!keyStr) return;
                const mods = (b.modifiers || []).map(toSym).join("");
                const title = cmd.split(":").pop().replace(/[-_]+/g, " ");
                lines.push(`${title} | ${mods}${keyStr}`);
              }
            });
          }
        });
      }
      if (!document.getElementById("customAppName").value.trim()) {
        document.getElementById("customAppName").value = file.name.replace(/\.(json|bttpreset)$/i, "");
      }
      document.getElementById("customAppLines").value = lines.join("\n");
      st.style.color = "#34d399";
      st.textContent = `✓ Parsed ${lines.length} shortcuts from ${file.name}.`;
    } catch (err) {
      st.style.color = "#f87171";
      st.textContent = `✗ Could not parse JSON: ${err.message}`;
    }
    e.target.value = "";
  };
  reader.readAsText(file);
};
document.getElementById("closeCustomAppBtn").onclick = () => customAppModal.classList.remove("open");
document.getElementById("cancelCustomAppBtn").onclick = () => customAppModal.classList.remove("open");
document.getElementById("saveCustomAppBtn").onclick = () => {
  const name = document.getElementById("customAppName").value.trim();
  const color = document.getElementById("customAppColor").value;
  const lines = document.getElementById("customAppLines").value.split("\n").map(l => l.trim()).filter(Boolean);
  if (!name || !lines.length) return;
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const hotkeys = lines.map(line => {
    const [titlePart, comboPart] = line.split("|").map(s => (s || "").trim());
    const parsed = parseRaycastHotkeyValue(comboPart || "");
    if (!titlePart || !parsed) return null;
    return { title: titlePart, combo: comboPart, key: parsed.key, mods: parsed.mods };
  }).filter(Boolean);
  if (!hotkeys.length) return;
  APP_LAYERS[id] = { name, color, hotkeys };
  const saved = JSON.parse(localStorage.getItem(CUSTOM_APPS_KEY) || "{}");
  saved[id] = APP_LAYERS[id];
  localStorage.setItem(CUSTOM_APPS_KEY, JSON.stringify(saved));
  state.activeAppLayers.add(id);
  document.getElementById("customAppName").value = "";
  document.getElementById("customAppLines").value = "";
  customAppModal.classList.remove("open");
  persistUserState();
  render();
};

const LEFT_HAND_KEYS = new Set(["`","1","2","3","4","5","Q","W","E","R","T","A","S","D","F","G","Z","X","C","V","B","Tab","Caps","ShiftL","Ctrl","OptL","CmdL"]);
const ergoModal = document.getElementById("ergoModal");
document.getElementById("closeErgoBtn").onclick = () => ergoModal.classList.remove("open");
document.getElementById("ergoBtn").onclick = () => {
  closeAllMenus();
  let left = 0, right = 0, easy = 0, med = 0, hard = 0;
  const keyCounts = {};
  const fingerCounts = Object.fromEntries(FINGER_DEFS.map(f => [f.id, 0]));
  const strainItems = [];
  HOTKEYS.forEach(h => {
    if (h.cleared || !h.key) return;
    const physKey = getPhysicalKeyForKeymap(h.key, state.keymap);
    if (LEFT_HAND_KEYS.has(physKey)) left++; else right++;
    const c = getComfort(h);
    if (c.cls === "badge-easy") easy++; else if (c.cls === "badge-med") med++; else hard++;
    keyCounts[h.key] = (keyCounts[h.key] || 0) + 1;
    const f = getKeyFinger(h.key, state.keymap);
    if (f) fingerCounts[f.id] = (fingerCounts[f.id] || 0) + 1;
    const st = getSameHandStrain(h);
    if (st) strainItems.push({ h, st });
  });
  const total = Math.max(1, left + right);
  const leftPct = Math.round((left / total) * 100);
  const rightPct = 100 - leftPct;
  const maxFinger = Math.max(1, ...Object.values(fingerCounts));
  const pinkyShare = Math.round(((fingerCounts.LP + fingerCounts.RP) / total) * 100);
  const topKeys = Object.entries(keyCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  strainItems.sort((a, b) => (a.st.level === "high" ? -1 : 1) - (b.st.level === "high" ? -1 : 1));

  const fingerBarsHtml = FINGER_DEFS.map(f => {
    const cnt = fingerCounts[f.id] || 0;
    const pct = Math.round((cnt / maxFinger) * 100);
    const isPinkyWarn = (f.id === "LP" || f.id === "RP") && cnt / total > 0.2;
    return `
      <div style="display:grid;grid-template-columns:64px 1fr 28px;align-items:center;gap:8px;font-size:11.5px">
        <span style="color:${isPinkyWarn ? "#f87171" : "var(--text-muted)"};font-weight:${isPinkyWarn ? "700" : "500"}">${f.label}</span>
        <div style="height:8px;border-radius:999px;background:var(--surface-2);overflow:hidden">
          <div style="width:${pct}%;height:100%;background:${isPinkyWarn ? "#f87171" : f.color};border-radius:999px"></div>
        </div>
        <span style="font-family:var(--mono);font-size:11px;text-align:right;color:var(--text-muted)">${cnt}</span>
      </div>
    `;
  }).join("");

  document.getElementById("ergoBody").innerHTML = `
    <div>
      <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-weight:600">
        <span>Left Hand: ${left} (${leftPct}%)</span>
        <span>Right Hand: ${right} (${rightPct}%)</span>
      </div>
      <div style="height:10px;border-radius:999px;background:var(--surface-2);overflow:hidden;display:flex">
        <div style="width:${leftPct}%;background:#3b82f6"></div>
        <div style="width:${rightPct}%;background:#10b981"></div>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center">
      <div class="stat-pill"><span style="color:#34d399;font-weight:700">${easy}</span> Easy</div>
      <div class="stat-pill"><span style="color:#fbbf24;font-weight:700">${med}</span> Medium</div>
      <div class="stat-pill"><span style="color:#f87171;font-weight:700">${hard}</span> Stretch</div>
    </div>
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <span style="font-weight:600">Per-Finger Load</span>
        <span class="panel-meta" style="font-size:11px">Pinky share: <strong style="color:${pinkyShare > 28 ? "#f87171" : "var(--text)"}">${pinkyShare}%</strong></span>
      </div>
      <div style="display:flex;flex-direction:column;gap:5px">${fingerBarsHtml}</div>
    </div>
    <div>
      <div style="font-weight:600;margin-bottom:6px">Most-Used Keys</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${topKeys.map(([k, n]) => `<span class="kbd-combo">${escHtml(k)} × ${n}</span>`).join("")}</div>
    </div>
    ${strainItems.length ? `<div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <span style="font-weight:600">Same-Hand &amp; Pinky Strain (${strainItems.length})</span>
        <button id="ergoToggleStrainBtn" class="btn" style="padding:3px 8px;font-size:11px">${state.strainMode ? "Hide Strain Overlay" : "Show Strain Overlay"}</button>
      </div>
      <div class="hotkey-list" style="max-height:150px">${strainItems.slice(0, 10).map(({ h, st }) => `<div class="tt-row ergo-jump-row" data-jump-key="${escHtml(h.key)}" style="cursor:pointer;padding:4px 6px;border-radius:6px" title="Click to inspect ${escHtml(h.key)} and view easy upgrades"><span>${escHtml(getDisplayTitle(h))} <span class="badge-mini ${st.level === "high" ? "badge-hard" : "badge-warn"}" style="margin-left:4px">${escHtml(st.label)}</span></span><span class="kbd-combo">${escHtml(formatCombo(h))}</span></div>`).join("")}</div>
    </div>` : `<div style="display:flex;justify-content:space-between;align-items:center"><span class="panel-meta">Zero same-hand or stretch strain — great ergonomics!</span><button id="ergoToggleStrainBtn" class="btn" style="padding:3px 8px;font-size:11px">${state.strainMode ? "Hide Strain Overlay" : "Show Strain Overlay"}</button></div>`}
  `;
  const strainToggle = document.getElementById("ergoToggleStrainBtn");
  if (strainToggle) {
    strainToggle.onclick = () => {
      document.getElementById("strainBtn").click();
      ergoModal.classList.remove("open");
    };
  }
  document.querySelectorAll(".ergo-jump-row").forEach(row => {
    row.onclick = () => {
      state.selectedKey = row.dataset.jumpKey;
      state.strainMode = true;
      state.freeKeyMode = false;
      state.heatmap = false;
      ergoModal.classList.remove("open");
      render();
    };
  });
  ergoModal.classList.add("open");
};

const cmdModal = document.getElementById("cmdPaletteModal");
const cmdInput = document.getElementById("cmdPaletteInput");
const cmdList = document.getElementById("cmdPaletteList");
let cmdIdx = 0;

function getPaletteCommands() {
  const actions = [
    { label: "Sync Live from Raycast MCP", tag: "Action", run: () => runMcpSync({ silent: false }) },
    { label: "Review Pending Changes (Diff)", tag: "Action", run: () => openDiffModal() },
    { label: "Undo Last Edit", tag: "⌘Z", run: () => performUndo() },
    { label: "Redo Last Edit", tag: "⇧⌘Z", run: () => performRedo() },
    { label: "Open Conflict Resolver", tag: "Tool", run: () => document.getElementById("conflictsBtn").click() },
    { label: "Open Ergonomics Dashboard", tag: "Tool", run: () => document.getElementById("ergoBtn").click() },
    { label: "Start Practice Trainer", tag: "Tool", run: () => document.getElementById("practiceBtn").click() },
    { label: "Toggle Live Keyboard Test", tag: "Tool", run: () => document.getElementById("liveBtn").click() },
    { label: "Toggle Free Keys Mode", tag: "View", run: () => document.getElementById("freeKeyBtn").click() },
    { label: "Toggle Heatmap Mode", tag: "View", run: () => document.getElementById("heatmapBtn").click() },
    { label: "Toggle Finger & Strain Overlay", tag: "View", run: () => document.getElementById("strainBtn").click() },
    { label: "Switch ANSI / ISO Layout", tag: "Keyboard", run: () => document.getElementById("layoutBtn").click() },
    { label: "Cycle Keymap (QWERTY / QWERTZ / AZERTY / Dvorak / Colemak)", tag: "Keyboard", run: () => document.getElementById("keymapBtn").click() },
    { label: "Cycle Keyboard Profile (MacBook / TKL / Full)", tag: "Keyboard", run: () => document.getElementById("profileBtn").click() },
    { label: "Toggle Light / Dark Theme", tag: "Display", run: () => document.getElementById("themeBtn").click() },
    { label: "Print / Save as PDF", tag: "Export", run: () => document.getElementById("printBtn").click() },
    { label: "Export SVG", tag: "Export", run: () => document.getElementById("svgBtn").click() },
    { label: "Add Custom App Layer", tag: "App Layer", run: () => customAppModal.classList.add("open") },
    { label: "Clear All Filters", tag: "Filter", run: () => document.getElementById("clearFiltersBtn").click() }
  ];
  const hkItems = HOTKEYS.map(h => ({
    label: `${h.title} (${formatCombo(h)})`,
    tag: h.key,
    run: () => { state.selectedKey = h.key; render(); }
  }));
  return [...actions, ...hkItems];
}

function renderPalette() {
  const q = cmdInput.value.trim().toLowerCase();
  const items = getPaletteCommands().filter(c => !q || `${c.label} ${c.tag}`.toLowerCase().includes(q)).slice(0, 12);
  if (cmdIdx >= items.length) cmdIdx = 0;
  cmdList.innerHTML = "";
  items.forEach((item, i) => {
    const div = document.createElement("div");
    div.className = "hotkey-item";
    if (i === cmdIdx) div.style.borderColor = "var(--text)";
    div.innerHTML = `<span class="hotkey-name">${escHtml(item.label)}</span><span class="kbd-combo">${escHtml(item.tag)}</span>`;
    div.onclick = () => { cmdModal.classList.remove("open"); item.run(); };
    cmdList.appendChild(div);
  });
  cmdList._items = items;
}

cmdInput.oninput = () => { cmdIdx = 0; renderPalette(); };
cmdInput.onkeydown = e => {
  const items = cmdList._items || [];
  if (e.key === "ArrowDown") { e.preventDefault(); cmdIdx = (cmdIdx + 1) % Math.max(1, items.length); renderPalette(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); cmdIdx = (cmdIdx - 1 + Math.max(1, items.length)) % Math.max(1, items.length); renderPalette(); }
  else if (e.key === "Enter" && items[cmdIdx]) { e.preventDefault(); cmdModal.classList.remove("open"); items[cmdIdx].run(); }
  else if (e.key === "Escape") { cmdModal.classList.remove("open"); }
};

const helpModal = document.getElementById("helpModal");
document.getElementById("helpBtn").onclick = () => helpModal.classList.add("open");
document.getElementById("closeHelpBtn").onclick = () => helpModal.classList.remove("open");

document.getElementById("copyDraftsBtn").onclick = () => {
  const drafts = HOTKEYS.filter(h => h.draft);
  const md = drafts.map(h => `- [ ] **${h.title}** — \`${formatCombo(h)}\` (${GROUPS[h.group]?.name || h.group})`).join("\n");
  navigator.clipboard.writeText(md).then(() => {
    const btn = document.getElementById("copyDraftsBtn");
    btn.textContent = "Copied ✓";
    setTimeout(() => renderAppLayers(), 1200);
  });
};

// Keyboard-first navigation inside the app
window.addEventListener("keydown", e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
    if (!["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName) && state.rebindingIndex === null && state.pinningIndex === null && !practiceState.active) {
      e.preventDefault();
      if (e.shiftKey) performRedo();
      else performUndo();
      return;
    }
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    cmdModal.classList.add("open");
    cmdInput.value = "";
    cmdIdx = 0;
    renderPalette();
    setTimeout(() => cmdInput.focus(), 20);
    return;
  }
  if (e.key === "Escape") {
    if (isApplyingMcp) return;
    jsonModal.classList.remove("open");
    draftModal.classList.remove("open");
    groupsModal.classList.remove("open");
    practiceModal.classList.remove("open");
    conflictsModal.classList.remove("open");
    diffModal.classList.remove("open");
    mcpModal.classList.remove("open");
    helpModal.classList.remove("open");
    customAppModal.classList.remove("open");
    ergoModal.classList.remove("open");
    cmdModal.classList.remove("open");
    closeAllMenus();
    practiceState.active = false;
    state.pinningIndex = null;
    state.rebindingIndex = null;
    state.selectedKey = null;
    render();
    return;
  }
  if (state.liveTest || practiceState.active || state.pinningIndex !== null || state.rebindingIndex !== null) return;
  if (e.defaultPrevented || e.isComposing) return;
  if (document.activeElement.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
  if (document.querySelector(".modal-backdrop.open")) {
    if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey) helpModal.classList.remove("open");
    return;
  }
  if (e.metaKey && e.shiftKey && !e.ctrlKey && !e.altKey) {
    if (e.code === "KeyM") { e.preventDefault(); document.querySelector("#modPills .active")?.focus(); return; }
    if (e.code === "Digit0") { e.preventDefault(); state.modFilter = "all"; render(); return; }
  }
  if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
    // Option changes event.key on macOS (e.g. Option+2 produces ™).
    if (e.code === "Digit1") { document.getElementById("mapModeBtn").click(); }
    else if (e.code === "Digit2") { document.getElementById("freeKeyBtn").click(); }
    else if (e.code === "Digit3") { document.getElementById("heatmapBtn").click(); }
    else if (e.code === "Digit4") { document.getElementById("strainBtn").click(); }
    else if (e.code === "KeyM") { document.querySelector("#modPills .active")?.focus(); }
    else if (e.code === "Digit0") { state.modFilter = "all"; render(); }
    else return;
    e.preventDefault();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  if (e.key === "/") { e.preventDefault(); document.getElementById("searchInput").focus(); }
  else if (e.key === "?") { helpModal.classList.toggle("open"); }
  else if (e.key === "f") { document.getElementById("freeKeyBtn").click(); }
  else if (e.key === "h") { document.getElementById("heatmapBtn").click(); }
  else if (e.key === "s") { document.getElementById("strainBtn").click(); }
  else if (e.key === "p") { document.getElementById("practiceBtn").click(); }
  else if (/^[1-9]$/.test(e.key)) {
    const ids = Object.keys(GROUPS);
    const id = ids[Number(e.key) - 1];
    if (id) {
      if (state.activeGroups.has(id)) state.activeGroups.delete(id);
      else state.activeGroups.add(id);
      render();
    }
  }
});

loadStateFromHash();
syncKeyboardControlLabels();
document.getElementById("dismissStarterBannerBtn").onclick = () => {
  const b = document.getElementById("starterBanner");
  b.dataset.dismissed = "1";
  b.classList.remove("show");
};
updateStarterIndicator();
render();
