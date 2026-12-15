// Pure, side-effect-free core logic for Raycast Hotkeys Map.
// Shared between the browser/WKWebView app (window.HotkeysCore) and Node.js unit tests (module.exports).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.HotkeysCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function escHtml(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeColor(c, fallback = "#888888") {
    return typeof c === "string" && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c.trim()) ? c.trim() : fallback;
  }

  function getCanonicalCombo(item) {
    if (!item || !item.key || item.key === "?" || item.cleared) return "";
    const mods = Array.isArray(item.mods) ? item.mods : [];
    const norm = ["ctrl", "opt", "shift", "cmd", "double"].filter((m) => mods.includes(m));
    return `${norm.join("+")}+${String(item.key).toUpperCase()}`;
  }

  function getExactModKey(h) {
    const mods = Array.isArray(h?.mods) ? h.mods : [];
    if (mods.includes("double")) return "double";
    if (mods.includes("hyper")) return "hyper";
    const base = ["ctrl", "opt", "shift", "cmd"].filter((m) => mods.includes(m));
    return base.join("");
  }

  function formatCombo(h, hyperIncludeShift = false) {
    const exact = getExactModKey(h);
    const keyLabel = String(h.combo || "").replace(/[⌃⌥⇧⌘]/g, "").trim();
    if (!hyperIncludeShift) {
      if (exact === "ctrloptcmd") return `✦${keyLabel}`;
      if (exact === "hyper") return `✦⇧${keyLabel}`;
    } else if (exact === "hyper") {
      return `✦${keyLabel}`;
    }
    return h.combo;
  }

  const EASY_REACH_KEYS = new Set([
    "A", "S", "D", "F", "G", "H", "J", "K", "L",
    "Q", "W", "E", "R", "T", "U", "I", "O", "P",
    "C", "V", "B", "N", "M", "Space"
  ]);
  const HOME_ROW_KEYS = new Set(["A", "S", "D", "F", "G", "H", "J", "K", "L"]);
  const SUGGESTION_KEYS = [
    "A", "S", "D", "F", "G", "H", "J", "K", "L",
    "Q", "W", "E", "R", "T", "U", "I", "O", "P",
    "C", "V", "B", "N", "M"
  ];

  const FINGER_DEFS = [
    { id: "LP", label: "L-Pinky",  color: "#f43f5e", keys: ["`", "§", "1", "Q", "A", "Z", "Tab", "Caps", "ShiftL", "Ctrl", "Escape"] },
    { id: "LR", label: "L-Ring",   color: "#fb923c", keys: ["2", "W", "S", "X"] },
    { id: "LM", label: "L-Middle", color: "#fbbf24", keys: ["3", "E", "D", "C"] },
    { id: "LI", label: "L-Index",  color: "#34d399", keys: ["4", "5", "R", "T", "F", "G", "V", "B"] },
    { id: "TH", label: "Thumbs",   color: "#38bdf8", keys: ["Space", "CmdL", "CmdR", "OptL", "OptR"] },
    { id: "RI", label: "R-Index",  color: "#10b981", keys: ["6", "7", "Y", "U", "H", "J", "N", "M"] },
    { id: "RM", label: "R-Middle", color: "#60a5fa", keys: ["8", "I", "K", ","] },
    { id: "RR", label: "R-Ring",   color: "#a78bfa", keys: ["9", "O", "L", "."] },
    { id: "RP", label: "R-Pinky",  color: "#ec4899", keys: ["0", "-", "=", "P", "[", "]", "\\", ";", "'", "/", "Enter", "Backspace", "ShiftR", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] }
  ];

  const KEY_TO_FINGER = (() => {
    const map = {};
    FINGER_DEFS.forEach((f) => f.keys.forEach((k) => { map[k] = f; }));
    return map;
  })();

  function getPhysicalKeyForKeymap(keyId, keymap = "QWERTY") {
    const rev = KEYMAP_REVERSE[keymap];
    return (rev && rev[keyId]) || keyId;
  }

  function getKeyFinger(keyId, keymap = "QWERTY") {
    return KEY_TO_FINGER[getPhysicalKeyForKeymap(keyId, keymap)] || null;
  }

  function getComfort(h, hyperIncludeShift = false) {
    const mods = Array.isArray(h?.mods) ? h.mods : [];
    if (mods.includes("double")) return { label: "Easy", cls: "badge-easy" };
    const isEasyKey = EASY_REACH_KEYS.has(h.key);
    const modCount = mods.filter((m) => !["hyper", "double"].includes(m)).length;
    if (modCount <= 2 && isEasyKey) return { label: "Easy", cls: "badge-easy" };
    if (mods.includes("ctrl") && mods.includes("opt") && mods.includes("cmd") && !mods.includes("shift") && !hyperIncludeShift && isEasyKey) {
      return { label: "Easy", cls: "badge-easy" };
    }
    if (mods.includes("hyper") && hyperIncludeShift && isEasyKey) {
      return { label: "Easy", cls: "badge-easy" };
    }
    if (modCount >= 4 && !isEasyKey) return { label: "Stretch", cls: "badge-hard" };
    return { label: "Medium", cls: "badge-med" };
  }

  function getSameHandStrain(h, { hyperKeyPhysical = "Caps", hyperIncludeShift = false, keymap = "QWERTY" } = {}) {
    if (!h || h.cleared || !h.key || h.key === "?" || h.mods.includes("double")) return null;
    const finger = getKeyFinger(h.key, keymap);
    const exact = getExactModKey(h);
    const usesLeftMod =
      h.mods.includes("ctrl") ||
      (h.mods.includes("ctrl") && h.mods.includes("opt")) ||
      (hyperKeyPhysical === "Caps" && (exact === "ctrloptcmd" || exact === "hyper"));
    const isLeftKey = finger && ["LP", "LR", "LM", "LI"].includes(finger.id);
    if (usesLeftMod && finger?.id === "LP") {
      return { level: "high", label: "Pinky strain", reason: `Same-finger left pinky (${h.key}) with left modifier` };
    }
    if (getComfort(h, hyperIncludeShift).cls === "badge-hard") {
      return { level: "high", label: "Stretch", reason: "High modifier count on far-reach key" };
    }
    if (usesLeftMod && isLeftKey) {
      return { level: "med", label: "Same-hand", reason: `Left-hand chord (${finger.label} + left modifier)` };
    }
    return null;
  }

  const KEYMAP_ORDER = ["QWERTY", "QWERTZ", "AZERTY", "Dvorak", "Colemak"];
  const KEYMAP_TABLES = {
    QWERTY: {},
    QWERTZ: { Y: "Z", Z: "Y" },
    AZERTY: { Q: "A", W: "Z", A: "Q", Z: "W", ";": "M", M: ",", ",": ";", ".": ":", "/": "!" },
    Dvorak: {
      "-": "[", "=": "]",
      Q: "'", W: ",", E: ".", R: "P", T: "Y", Y: "F", U: "G", I: "C", O: "R", P: "L", "[": "/", "]": "=",
      A: "A", S: "O", D: "E", F: "U", G: "I", H: "D", J: "H", K: "T", L: "N", ";": "S", "'": "-",
      Z: ";", X: "Q", C: "J", V: "K", B: "X", N: "B", M: "M", ",": "W", ".": "V", "/": "Z"
    },
    Colemak: {
      E: "F", R: "P", T: "G", Y: "J", U: "L", I: "U", O: "Y", P: ";",
      S: "R", D: "S", F: "T", G: "D", J: "N", K: "E", L: "I", ";": "O",
      N: "K"
    }
  };
  const KEYMAP_REVERSE = Object.fromEntries(
    Object.entries(KEYMAP_TABLES).map(([name, tbl]) => [
      name,
      Object.fromEntries(Object.entries(tbl).map(([phys, disp]) => [disp, phys]))
    ])
  );

  function mapKeyForKeymap(k, keymap = "QWERTY") {
    const tbl = KEYMAP_TABLES[keymap];
    if (!tbl || !tbl[k.id]) return k;
    const mapped = tbl[k.id];
    return { ...k, id: mapped, label: mapped, _physId: k.id };
  }

  function parseRaycastHotkeyValue(val) {
    if (!val || val === "(none)") return null;
    if (/double/i.test(val) || /×2/.test(val)) {
      const mods = [];
      if (val.includes("⌘")) mods.push("cmd", "double");
      else if (val.includes("⌥")) mods.push("opt", "double");
      else if (val.includes("⌃")) mods.push("ctrl", "double");
      else if (val.includes("⇧")) mods.push("shift", "double");
      const key = val.includes("⌘") ? "CmdL" : val.includes("⌥") ? "OptL" : val.includes("⌃") ? "Ctrl" : "ShiftL";
      return { key, mods };
    }
    const mods = [];
    if (val.includes("⌃")) mods.push("ctrl");
    if (val.includes("⌥")) mods.push("opt");
    if (val.includes("⇧")) mods.push("shift");
    if (val.includes("⌘")) mods.push("cmd");
    if (mods.includes("ctrl") && mods.includes("opt") && mods.includes("shift") && mods.includes("cmd")) mods.push("hyper");
    const rest = val.replace(/[⌃⌥⇧⌘]/g, "").trim();
    const keyMap = { "←": "ArrowLeft", "→": "ArrowRight", "↑": "ArrowUp", "↓": "ArrowDown", "↩": "Enter", "⌫": "Backspace", "⇥": "Tab", "⎋": "Escape", "Space": "Space" };
    const key = keyMap[rest] || (rest.length === 1 ? rest.toUpperCase() : rest || "?");
    return { key, mods };
  }

  function detectConflicts({ hotkeys, appLayers = {}, activeAppLayers = new Set(), ignoredConflicts = new Set(), macosConflictByCanon = {} }) {
    const results = [];
    const getConflictId = (h, reason) => `${h.title}::${h.combo}::${reason}`;
    const comboMap = {};
    hotkeys.forEach((h, idx) => {
      const canon = getCanonicalCombo(h);
      if (!canon) return;
      (comboMap[canon] ||= []).push({ h, idx });
    });

    Object.entries(comboMap).forEach(([, list]) => {
      if (list.length > 1) {
        list.forEach(({ h, idx }) => {
          const reason = `Duplicate Raycast combo (${list.map((x) => x.h.title).filter((t) => t !== h.title).join(", ")})`;
          const cid = getConflictId(h, "dup");
          if (!ignoredConflicts.has(cid)) results.push({ h, idx, reason, cid, severity: "high" });
        });
      }
    });

    hotkeys.forEach((h, idx) => {
      if (h.cleared || !h.key) return;
      if (h.mods.includes("double")) {
        const baseMod = h.mods.find((m) => ["cmd", "opt", "ctrl", "shift"].includes(m));
        const clash = hotkeys.find((other, oIdx) => oIdx !== idx && !other.cleared && other.mods.includes("single-tap") && other.mods.includes(baseMod));
        if (clash) {
          const cid = getConflictId(h, "coexist");
          if (!ignoredConflicts.has(cid)) results.push({ h, idx, reason: `Cannot coexist with single-tap ${clash.title}`, cid, severity: "high" });
        }
      }
      if (h.mods.includes("both-sides")) {
        const baseMod = h.mods.find((m) => ["cmd", "opt", "ctrl", "shift"].includes(m));
        const clash = hotkeys.find((other, oIdx) => oIdx !== idx && !other.cleared && other.mods.includes("single-tap") && other.mods.includes(baseMod));
        if (clash) {
          const cid = getConflictId(h, "coexist-both");
          if (!ignoredConflicts.has(cid)) results.push({ h, idx, reason: `Both-sided modifier clashes with ${clash.title}`, cid, severity: "high" });
        }
      }
    });

    const activeOverlays = [];
    Object.entries(appLayers).forEach(([layerId, layer]) => {
      if (layerId === "macos" || activeAppLayers.has(layerId)) {
        (layer.hotkeys || []).forEach((oh) => activeOverlays.push({ ...oh, _canon: getCanonicalCombo(oh), appName: layer.name }));
      }
    });

    hotkeys.forEach((h, idx) => {
      const canon = getCanonicalCombo(h);
      if (!canon) return;
      const hit = activeOverlays.find((oh) => oh._canon === canon);
      if (hit) {
        const reason = `Overlaps with ${hit.appName}: ${hit.title}`;
        const cid = getConflictId(h, hit.appName);
        if (!ignoredConflicts.has(cid)) results.push({ h, idx, reason, cid, severity: "med" });
      } else if (macosConflictByCanon[canon]) {
        const reason = `Overlaps with ${macosConflictByCanon[canon]}`;
        const cid = getConflictId(h, "macos");
        if (!ignoredConflicts.has(cid)) results.push({ h, idx, reason, cid, severity: "med" });
      }
    });

    return results;
  }

  function validateImportedHotkeys(parsed, groups) {
    if (!Array.isArray(parsed)) throw new Error("JSON must be an array of hotkey objects.");
    const fallbackGroup = groups.core ? "core" : Object.keys(groups)[0];
    return parsed.map((item, i) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new Error(`Entry #${i + 1} must be an object.`);
      }
      if (typeof item.title !== "string" || !item.title.trim()) {
        throw new Error(`Entry #${i + 1} is missing a valid string "title".`);
      }
      const isCleared = item.cleared === true;
      if (typeof item.combo !== "string" || !item.combo.trim()) {
        throw new Error(`Entry #${i + 1} ("${item.title}") is missing a valid string "combo".`);
      }
      if (!isCleared && (typeof item.key !== "string" || !item.key.trim())) {
        throw new Error(`Entry #${i + 1} ("${item.title}") is missing a valid string "key".`);
      }
      if (isCleared && item.key !== undefined && typeof item.key !== "string") {
        throw new Error(`Entry #${i + 1} ("${item.title}") has an invalid "key" value.`);
      }
      if (!Array.isArray(item.mods) || !item.mods.every((m) => typeof m === "string")) {
        throw new Error(`Entry #${i + 1} ("${item.title}") must have a string array "mods".`);
      }
      const group = typeof item.group === "string" && groups[item.group] ? item.group : fallbackGroup;
      return {
        ...item,
        title: item.title.trim(),
        sub: typeof item.sub === "string" ? item.sub : "Imported",
        group,
        combo: item.combo.trim(),
        key: isCleared ? "" : item.key.trim(),
        mods: [...item.mods]
      };
    });
  }

  return {
    escHtml,
    safeColor,
    getCanonicalCombo,
    getExactModKey,
    formatCombo,
    EASY_REACH_KEYS,
    HOME_ROW_KEYS,
    SUGGESTION_KEYS,
    FINGER_DEFS,
    KEY_TO_FINGER,
    getKeyFinger,
    getComfort,
    getSameHandStrain,
    KEYMAP_ORDER,
    KEYMAP_TABLES,
    getPhysicalKeyForKeymap,
    mapKeyForKeymap,
    parseRaycastHotkeyValue,
    detectConflicts,
    validateImportedHotkeys
  };
});
