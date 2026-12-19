const keyboardMap = (() => {
  const NUMPAD_KEYS = [
    { id: "NumClear", col: 0, row: 0, label: "⌧", small: true },
    { id: "NumEqual", col: 1, row: 0, label: "=" },
    { id: "NumDivide", col: 2, row: 0, label: "/" },
    { id: "NumMultiply", col: 3, row: 0, label: "*" },
    { id: "Num7", col: 0, row: 1, label: "7" },
    { id: "Num8", col: 1, row: 1, label: "8" },
    { id: "Num9", col: 2, row: 1, label: "9" },
    { id: "NumAdd", col: 3, row: 1, label: "+", cls: "num-plus" },
    { id: "Num4", col: 0, row: 2, label: "4" },
    { id: "Num5", col: 1, row: 2, label: "5" },
    { id: "Num6", col: 2, row: 2, label: "6" },
    { id: "Num1", col: 0, row: 3, label: "1" },
    { id: "Num2", col: 1, row: 3, label: "2" },
    { id: "Num3", col: 2, row: 3, label: "3" },
    { id: "NumEnter", col: 3, row: 3, label: "⌤", small: true, cls: "num-enter" },
    { id: "Num0", col: 0, row: 4, label: "0", cls: "num-zero" },
    { id: "NumDecimal", col: 2, row: 4, label: "." },
  ];

  const FN_ROW = [
    { id: "Escape", label: "esc", w: 1.3, small: true },
    { id: "F1", label: "F1", small: true },
    { id: "F2", label: "F2", small: true },
    { id: "F3", label: "F3", small: true },
    { id: "F4", label: "F4", small: true },
    { id: "F5", label: "F5", small: true },
    { id: "F6", label: "F6", small: true },
    { id: "F7", label: "F7", small: true },
    { id: "F8", label: "F8", small: true },
    { id: "F9", label: "F9", small: true },
    { id: "F10", label: "F10", small: true },
    { id: "F11", label: "F11", small: true },
    { id: "F12", label: "F12", small: true },
  ];

  const ROWS_ANSI = [
    [
      { id: "`", label: "`", w: 1 },
      { id: "1", label: "1" },
      { id: "2", label: "2" },
      { id: "3", label: "3" },
      { id: "4", label: "4" },
      { id: "5", label: "5" },
      { id: "6", label: "6" },
      { id: "7", label: "7" },
      { id: "8", label: "8" },
      { id: "9", label: "9" },
      { id: "0", label: "0" },
      { id: "-", label: "-" },
      { id: "=", label: "=" },
      { id: "Backspace", label: "⌫", w: 1.8, small: true },
    ],
    [
      { id: "Tab", label: "⇥", w: 1.5, small: true },
      { id: "Q", label: "Q" },
      { id: "W", label: "W" },
      { id: "E", label: "E" },
      { id: "R", label: "R" },
      { id: "T", label: "T" },
      { id: "Y", label: "Y" },
      { id: "U", label: "U" },
      { id: "I", label: "I" },
      { id: "O", label: "O" },
      { id: "P", label: "P" },
      { id: "[", label: "[" },
      { id: "]", label: "]" },
      { id: "\\", label: "\\", w: 1.3 },
    ],
    [
      { id: "Caps", label: "⇪ Hyper", w: 1.8, small: true },
      { id: "A", label: "A" },
      { id: "S", label: "S" },
      { id: "D", label: "D" },
      { id: "F", label: "F" },
      { id: "G", label: "G" },
      { id: "H", label: "H" },
      { id: "J", label: "J" },
      { id: "K", label: "K" },
      { id: "L", label: "L" },
      { id: ";", label: ";" },
      { id: "'", label: "'" },
      { id: "Enter", label: "↵", w: 2.0, small: true },
    ],
    [
      { id: "ShiftL", label: "⇧", w: 2.3, small: true },
      { id: "Z", label: "Z" },
      { id: "X", label: "X" },
      { id: "C", label: "C" },
      { id: "V", label: "V" },
      { id: "B", label: "B" },
      { id: "N", label: "N" },
      { id: "M", label: "M" },
      { id: ",", label: "," },
      { id: ".", label: "." },
      { id: "/", label: "/" },
      { id: "ShiftR", label: "⇧", w: 2.5, small: true },
    ],
    [
      { id: "fn", label: "fn", w: 1.1, small: true },
      { id: "Ctrl", label: "⌃", w: 1.15, small: true },
      { id: "OptL", label: "⌥", w: 1.15, small: true },
      { id: "CmdL", label: "⌘", w: 1.4, small: true },
      { id: "Space", label: "Space", w: 5.0, small: true },
      { id: "CmdR", label: "⌘", w: 1.4, small: true },
      { id: "OptR", label: "⌥", w: 1.15, small: true },
      { id: "ARROWS", type: "arrows" },
    ],
  ];

  const ROWS_ISO = [
    [
      { id: "§", label: "§", w: 1 },
      { id: "1", label: "1" },
      { id: "2", label: "2" },
      { id: "3", label: "3" },
      { id: "4", label: "4" },
      { id: "5", label: "5" },
      { id: "6", label: "6" },
      { id: "7", label: "7" },
      { id: "8", label: "8" },
      { id: "9", label: "9" },
      { id: "0", label: "0" },
      { id: "-", label: "-" },
      { id: "=", label: "=" },
      { id: "Backspace", label: "⌫", w: 1.8, small: true },
    ],
    [
      { id: "Tab", label: "⇥", w: 1.5, small: true },
      { id: "Q", label: "Q" },
      { id: "W", label: "W" },
      { id: "E", label: "E" },
      { id: "R", label: "R" },
      { id: "T", label: "T" },
      { id: "Y", label: "Y" },
      { id: "U", label: "U" },
      { id: "I", label: "I" },
      { id: "O", label: "O" },
      { id: "P", label: "P" },
      { id: "[", label: "[" },
      { id: "]", label: "]" },
      { id: "Enter", label: "↵", w: 1.3, small: true },
    ],
    [
      { id: "Caps", label: "⇪ Hyper", w: 1.8, small: true },
      { id: "A", label: "A" },
      { id: "S", label: "S" },
      { id: "D", label: "D" },
      { id: "F", label: "F" },
      { id: "G", label: "G" },
      { id: "H", label: "H" },
      { id: "J", label: "J" },
      { id: "K", label: "K" },
      { id: "L", label: "L" },
      { id: ";", label: ";" },
      { id: "'", label: "'" },
      { id: "\\", label: "\\" },
      { id: "Enter2", label: "↵", w: 1.0, small: true },
    ],
    [
      { id: "ShiftL", label: "⇧", w: 1.3, small: true },
      { id: "`", label: "`", w: 1.0 },
      { id: "Z", label: "Z" },
      { id: "X", label: "X" },
      { id: "C", label: "C" },
      { id: "V", label: "V" },
      { id: "B", label: "B" },
      { id: "N", label: "N" },
      { id: "M", label: "M" },
      { id: ",", label: "," },
      { id: ".", label: "." },
      { id: "/", label: "/" },
      { id: "ShiftR", label: "⇧", w: 2.5, small: true },
    ],
    [
      { id: "fn", label: "fn", w: 1.1, small: true },
      { id: "Ctrl", label: "⌃", w: 1.15, small: true },
      { id: "OptL", label: "⌥", w: 1.15, small: true },
      { id: "CmdL", label: "⌘", w: 1.4, small: true },
      { id: "Space", label: "Space", w: 5.0, small: true },
      { id: "CmdR", label: "⌘", w: 1.4, small: true },
      { id: "OptR", label: "⌥", w: 1.15, small: true },
      { id: "ARROWS", type: "arrows" },
    ],
  ];

  const NON_BINDABLE = new Set(["fn", "Caps", "ShiftL", "ShiftR", "CmdR", "OptR", "Enter2"]);

  const ARROW_KEYS = [
    { id: "ArrowUp", label: "↑", cls: "arrow-up" },
    { id: "ArrowLeft", label: "←", cls: "arrow-left" },
    { id: "ArrowDown", label: "↓", cls: "arrow-down" },
    { id: "ArrowRight", label: "→", cls: "arrow-right" },
  ];
  function modFilters(hyperIncludeShift) {
    if (hyperIncludeShift) {
      return [
        { id: "all", label: "All Combos" },
        { id: "hyper", label: "✦ Hyper (⌃⌥⇧⌘)" },
        { id: "ctrloptcmd", label: "⌃⌥⌘" },
        { id: "ctrlopt", label: "⌃⌥" },
        { id: "shiftcmd", label: "⇧⌘" },
        { id: "optcmd", label: "⌥⌘" },
        { id: "optshift", label: "⇧⌥" },
        { id: "cmd", label: "⌘ only" },
        { id: "opt", label: "⌥ only" },
        { id: "ctrl", label: "⌃ only" },
        { id: "double", label: "Double-Tap (×2)" },
      ];
    }
    return [
      { id: "all", label: "All Combos" },
      { id: "ctrloptcmd", label: "✦ Hyper (⌃⌥⌘)" },
      { id: "hyper", label: "✦⇧ Hyper+Shift" },
      { id: "ctrlopt", label: "⌃⌥" },
      { id: "shiftcmd", label: "⇧⌘" },
      { id: "optcmd", label: "⌥⌘" },
      { id: "optshift", label: "⇧⌥" },
      { id: "cmd", label: "⌘ only" },
      { id: "opt", label: "⌥ only" },
      { id: "ctrl", label: "⌃ only" },
      { id: "double", label: "Double-Tap (×2)" },
    ];
  }

  function heldKeys(filterId, { modSide = "any", hyperKeyPhysical = "Caps", hyperIncludeShift = false } = {}) {
    const side = modSide; // "any" | "left" | "right"
    const pick = (l, r) => (side === "left" ? [l] : side === "right" ? [r] : [l, r]);
    const hkKey = hyperKeyPhysical;
    const baseHyper = ["Ctrl", ...pick("OptL", "OptR"), ...pick("CmdL", "CmdR")];
    const baseHyperShift = [...baseHyper, ...pick("ShiftL", "ShiftR")];
    const map = {
      hyper: hyperIncludeShift
        ? { primary: [hkKey], base: baseHyperShift }
        : { primary: [hkKey, ...pick("ShiftL", "ShiftR")], base: baseHyper },
      ctrloptcmd: hyperIncludeShift ? { primary: baseHyper, base: [] } : { primary: [hkKey], base: baseHyper },
      ctrlopt: { primary: ["Ctrl", ...pick("OptL", "OptR")], base: [] },
      shiftcmd: { primary: [...pick("ShiftL", "ShiftR"), ...pick("CmdL", "CmdR")], base: [] },
      optcmd: { primary: [...pick("OptL", "OptR"), ...pick("CmdL", "CmdR")], base: [] },
      optshift: { primary: [...pick("OptL", "OptR"), ...pick("ShiftL", "ShiftR")], base: [] },
      cmd: { primary: pick("CmdL", "CmdR"), base: [] },
      opt: { primary: pick("OptL", "OptR"), base: [] },
      ctrl: { primary: ["Ctrl"], base: [] },
      double: { primary: ["Ctrl", ...pick("OptL", "OptR"), ...pick("CmdL", "CmdR")], base: [] },
    };
    return map[filterId] || { primary: [], base: [] };
  }

  function getExactModKey(h) {
    if (h.mods.includes("double")) return "double";
    if (h.mods.includes("hyper")) return "hyper";
    const base = ["ctrl", "opt", "shift", "cmd"].filter((m) => h.mods.includes(m));
    return base.join("");
  }

  function matchesModFilter(h, modFilter) {
    if (modFilter === "all") return true;
    return getExactModKey(h) === modFilter;
  }

  function getCanonicalCombo(item) {
    if (!item || !item.key || item.key === "?" || item.cleared) return "";
    const mods = Array.isArray(item.mods) ? item.mods : [];
    const norm = ["ctrl", "opt", "shift", "cmd", "double"].filter((m) => mods.includes(m));
    return `${norm.join("+")}+${String(item.key).toUpperCase()}`;
  }

  const modifierNames = {
    "⌘": "cmd",
    cmd: "cmd",
    command: "cmd",
    "⌥": "opt",
    opt: "opt",
    option: "opt",
    alt: "opt",
    "⇧": "shift",
    shift: "shift",
    "⌃": "ctrl",
    ctrl: "ctrl",
    control: "ctrl",
    hyper: "hyper",
    "✦": "hyper",
  };
  const keyNames = new Map(
    [...ROWS_ANSI.flat(), ...ROWS_ISO.flat(), ...FN_ROW, ...NUMPAD_KEYS, ...ARROW_KEYS]
      .filter((key) => !key.type)
      .map((key) => [key.id.toLowerCase(), key.id]),
  );
  for (const [alias, id] of Object.entries({
    "←": "ArrowLeft",
    left: "ArrowLeft",
    "→": "ArrowRight",
    right: "ArrowRight",
    "↑": "ArrowUp",
    up: "ArrowUp",
    "↓": "ArrowDown",
    down: "ArrowDown",
    "↩": "Enter",
    "↵": "Enter",
    return: "Enter",
    "⇥": "Tab",
    "⌫": "Backspace",
    "⎋": "Escape",
    esc: "Escape",
  }))
    keyNames.set(alias, id);

  // Leave names such as “Command Palette” to ordinary text search.
  function parseComboQuery(query, hyperIncludeShift) {
    let rest = query.trim().toLowerCase();
    const mods = [];
    const prefix = /^(⌘|⌥|⇧|⌃|✦|(?:command|cmd|option|opt|alt|shift|control|ctrl|hyper)(?=[+\s]))\s*(?:\+\s*)?/;
    let match;
    while ((match = rest.match(prefix))) {
      const mod = modifierNames[match[1]];
      if (mod === "hyper") {
        mods.push("ctrl", "opt", "cmd");
        if (hyperIncludeShift) mods.push("shift");
      } else mods.push(mod);
      rest = rest.slice(match[0].length);
    }
    const key = keyNames.get(rest.replace(/^arrow (left|right|up|down)$/, "arrow$1"));
    return key && mods.length ? getCanonicalCombo({ key, mods }) : undefined;
  }

  const MACOS_CONFLICT_ENTRIES = [
    { key: "Space", mods: ["cmd"], label: "macOS: Spotlight" },
    { key: "T", mods: ["cmd"], label: "Browsers: New Tab" },
    { key: "I", mods: ["cmd"], label: "Apps: Italic / Get Info" },
    { key: "3", mods: ["shift", "cmd"], label: "macOS: Screenshot Full" },
    { key: "4", mods: ["shift", "cmd"], label: "macOS: Screenshot Area" },
    { key: "5", mods: ["shift", "cmd"], label: "macOS: Screenshot UI" },
  ];
  const MACOS_CONFLICT_BY_CANON = Object.fromEntries(
    MACOS_CONFLICT_ENTRIES.map((e) => [getCanonicalCombo(e), e.label]),
  );

  function getConflictId(h, reason) {
    return `${h.title}::${h.combo}::${reason}`;
  }

  function findConflicts(hotkeys, layers, ignoredConflicts = new Set()) {
    const results = [];
    const comboMap = {};
    hotkeys.forEach((h, idx) => {
      const canon = getCanonicalCombo(h);
      if (!canon) return;
      (comboMap[canon] ||= []).push({ h, idx });
    });

    // 1. Exact Raycast duplicates
    Object.entries(comboMap).forEach(([, list]) => {
      if (list.length > 1) {
        list.forEach(({ h, idx }) => {
          const reason = `Duplicate Raycast combo (${list
            .filter((x) => x.idx !== idx)
            .map((x) => x.h.title)
            .join(", ")})`;
          const cid = getConflictId(h, "dup");
          if (!ignoredConflicts.has(cid)) results.push({ h, idx, reason, cid, severity: "high" });
        });
      }
    });

    // 1b. Raycast Coexistence Conflicts (single-tap vs double-tap / both-sides)
    hotkeys.forEach((h, idx) => {
      if (h.cleared || !h.key) return;
      if (h.mods.includes("double")) {
        const baseMod = h.mods.find((m) => ["cmd", "opt", "ctrl", "shift"].includes(m));
        const clash = hotkeys.find(
          (other, oIdx) =>
            oIdx !== idx && !other.cleared && other.mods.includes("single-tap") && other.mods.includes(baseMod),
        );
        if (clash) {
          const cid = getConflictId(h, "coexist");
          if (!ignoredConflicts.has(cid))
            results.push({ h, idx, reason: `Cannot coexist with single-tap ${clash.title}`, cid, severity: "high" });
        }
      }
      if (h.mods.includes("both-sides")) {
        const baseMod = h.mods.find((m) => ["cmd", "opt", "ctrl", "shift"].includes(m));
        const clash = hotkeys.find(
          (other, oIdx) =>
            oIdx !== idx && !other.cleared && other.mods.includes("single-tap") && other.mods.includes(baseMod),
        );
        if (clash) {
          const cid = getConflictId(h, "coexist-both");
          if (!ignoredConflicts.has(cid))
            results.push({ h, idx, reason: `Both-sided modifier clashes with ${clash.title}`, cid, severity: "high" });
        }
      }
    });

    // 2. macOS / App Layer overlaps (using actual APP_LAYERS keys & canonical combo comparison)
    const activeOverlays = layers.flatMap((layer) =>
      layer.hotkeys.map((h) => ({ ...h, _canon: getCanonicalCombo(h), appName: layer.name })),
    );

    hotkeys.forEach((h, idx) => {
      const canon = getCanonicalCombo(h);
      if (!canon) return;
      const hit = activeOverlays.find((oh) => oh._canon === canon);
      if (hit) {
        const reason = `Overlaps with ${hit.appName}: ${hit.title}`;
        const cid = getConflictId(h, hit.appName);
        if (!ignoredConflicts.has(cid)) results.push({ h, idx, reason, cid, severity: "med" });
      } else if (MACOS_CONFLICT_BY_CANON[canon]) {
        const reason = `Overlaps with ${MACOS_CONFLICT_BY_CANON[canon]}`;
        const cid = getConflictId(h, "macos");
        if (!ignoredConflicts.has(cid)) results.push({ h, idx, reason, cid, severity: "med" });
      }
    });

    return results;
  }

  const macosLayer = {
    name: "macOS",
    color: "#94a3b8",
    hotkeys: [
      { title: "Spotlight", sub: "macOS", combo: "⌘Space", key: "Space", mods: ["cmd"] },
      { title: "App Switcher", sub: "macOS", combo: "⌘⇥", key: "Tab", mods: ["cmd"] },
      { title: "Screenshot Full", sub: "macOS", combo: "⇧⌘3", key: "3", mods: ["shift", "cmd"] },
      { title: "Screenshot Area", sub: "macOS", combo: "⇧⌘4", key: "4", mods: ["shift", "cmd"] },
      { title: "Screenshot UI", sub: "macOS", combo: "⇧⌘5", key: "5", mods: ["shift", "cmd"] },
      { title: "Lock Screen", sub: "macOS", combo: "⌃⌘Q", key: "Q", mods: ["ctrl", "cmd"] },
      { title: "Force Quit", sub: "macOS", combo: "⌥⌘Esc", key: "Escape", mods: ["opt", "cmd"] },
    ],
  };

  function escapeXml(text) {
    return String(text)
      .replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  }

  // Work in OKLCH, then serialize sRGB for SVG readers that only accept hex paint.
  function svgColor(lightness, chroma, hue) {
    const radians = (hue * Math.PI) / 180;
    for (;;) {
      const a = chroma * Math.cos(radians),
        b = chroma * Math.sin(radians);
      const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
      const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
      const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
      const rgb = [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
      ];
      if (rgb.every((v) => v >= 0 && v <= 1)) {
        return (
          "#" +
          rgb
            .map((v) =>
              Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
                .toString(16)
                .padStart(2, "0"),
            )
            .join("")
        );
      }
      chroma *= 0.95;
    }
  }

  function groupTone(hex) {
    if (typeof hex !== "string" || !/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(hex)) return { hue: 260, chroma: 0.025 };
    const digits = hex.length === 4 ? hex.slice(1).replace(/./g, "$&$&") : hex.slice(1);
    const [r, g, b] = digits.match(/../g).map((pair) => {
      const v = parseInt(pair, 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const blue = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { hue: (Math.atan2(blue, a) * 180) / Math.PI, chroma: Math.hypot(a, blue) };
  }

  const MODE_NAMES = { map: "Keyboard Map", free: "Free Keys", heatmap: "Heatmap" };
  const PROFILE_NAMES = { macbook: "MacBook", tkl: "TKL", full: "Full" };
  const KEYMAP_ORDER = ["QWERTY", "QWERTZ", "AZERTY", "Dvorak", "Colemak"];
  const KEYMAP_TABLES = {
    QWERTY: {},
    QWERTZ: { Y: "Z", Z: "Y" },
    AZERTY: { Q: "A", W: "Z", A: "Q", Z: "W", ";": "M", M: ",", ",": ";", ".": ":", "/": "!" },
    Dvorak: {
      "-": "[", "=": "]",
      Q: "'", W: ",", E: ".", R: "P", T: "Y", Y: "F", U: "G", I: "C", O: "R", P: "L", "[": "/", "]": "=",
      A: "A", S: "O", D: "E", F: "U", G: "I", H: "D", J: "H", K: "T", L: "N", ";": "S", "'": "-",
      Z: ";", X: "Q", C: "J", V: "K", B: "X", N: "B", M: "M", ",": "W", ".": "V", "/": "Z",
    },
    Colemak: {
      E: "F", R: "P", T: "G", Y: "J", U: "L", I: "U", O: "Y", P: ";",
      S: "R", D: "S", F: "T", G: "D", J: "N", K: "E", L: "I", ";": "O",
      N: "K",
    },
  };

  function mapKeyForKeymap(key, keymap = "QWERTY") {
    const tbl = KEYMAP_TABLES[keymap];
    if (!tbl || !tbl[key.id]) return key;
    const mapped = tbl[key.id];
    return { ...key, id: mapped, label: mapped };
  }

  function renderKeyboardSvg({
    layout = "ANSI",
    keymap = "QWERTY",
    profile = "macbook",
    mode = "map",
    theme = "dark",
    compact = false,
    hotkeys,
    groups,
    held = { primary: [], base: [] },
    occupied,
    selectedKey,
    conflictKeys = [],
    overlays = [],
  }) {
    const light = theme === "light";
    const neutral = (darkL, lightL) => svgColor(light ? lightL : darkL, 0.012, 255);
    const board = neutral(0.165, 0.955);
    const boardEdge = neutral(0.28, 0.85);
    const capTop = neutral(0.295, 0.995);
    const capBottom = neutral(0.245, 0.96);
    const capShadow = neutral(0.11, 0.82);
    const edge = neutral(0.36, 0.8);
    const ink = neutral(0.97, 0.21);
    const secondary = neutral(0.76, 0.44);
    const warning = svgColor(light ? 0.45 : 0.84, 0.16, 72);
    function accent(hue, chroma) {
      return {
        fill: svgColor(light ? 0.915 : 0.31, Math.min(chroma, light ? 0.055 : 0.085), hue),
        border: svgColor(light ? 0.68 : 0.56, Math.min(chroma, light ? 0.11 : 0.14), hue),
        mark: svgColor(light ? 0.46 : 0.78, Math.min(chroma, 0.17), hue),
      };
    }
    const groupPaint = new Map();
    function paint(color) {
      if (!groupPaint.has(color)) {
        const { hue, chroma } = groupTone(color);
        groupPaint.set(color, accent(hue, chroma));
      }
      return groupPaint.get(color);
    }

    const byKey = new Map();
    const visibleGroups = new Set();
    let count = 0;
    for (const h of hotkeys) {
      if (h.cleared || !h.key) continue;
      if (!byKey.has(h.key)) byKey.set(h.key, []);
      byKey.get(h.key).push(h);
      visibleGroups.add(h.group);
      count++;
    }
    const used = new Set(occupied ?? byKey.keys());
    const conflicts = new Set(conflictKeys);
    const layerColors = new Map(overlays.map((h) => [h.key, h.color]));
    const maxCount = Math.max(1, ...Array.from(byKey.values(), (entries) => entries.length));
    const available = accent(160, 0.15),
      modifier = accent(287, 0.16);
    const rawRows = layout === "ISO" ? ROWS_ISO : ROWS_ANSI;
    const baseRows =
      keymap && keymap !== "QWERTY"
        ? rawRows.map((row) => row.map((key) => (key.type === "arrows" ? key : mapKeyForKeymap(key, keymap))))
        : rawRows;
    const functionRow = profile !== "macbook";
    const gap = 7,
      pad = compact ? 10 : 18,
      rowHeight = 64,
      boardWidth = 1040,
      padUnit = 54;
    const width = boardWidth + 2 * pad + (profile === "full" ? 18 + 4 * padUnit + 3 * gap : 0);
    const top = compact ? pad : 56;
    const mainTop = top + (functionRow ? 40 + 12 : 0);
    const keysBottom = mainTop + baseRows.length * (rowHeight + gap) - gap;
    const legend = mode === "map" && !compact ? Object.keys(groups).filter((id) => visibleGroups.has(id)) : [];
    const columns = Math.max(1, Math.floor((width - 2 * pad) / 195));
    const legendRows = Math.ceil(legend.length / columns);
    const height = keysBottom + pad + (legendRows ? 14 + 28 * legendRows : 0);
    const gradId = light ? "capGradLight" : "capGradDark";
    const summary = `${layout} · ${PROFILE_NAMES[profile]} · ${count} ${count === 1 ? "shortcut" : "shortcuts"}`;
    const description = escapeXml(`${MODE_NAMES[mode]} · ${summary}`);
    const parts = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${description}"><title>${description}</title><defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${capTop}"/><stop offset="100%" stop-color="${capBottom}"/></linearGradient></defs><rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="18" fill="${board}" stroke="${boardEdge}" stroke-width="1"/><g font-family="-apple-system,BlinkMacSystemFont,Helvetica Neue,Arial,sans-serif" fill="${ink}">`,
    ];
    function text(x, y, value, size, attrs = "") {
      parts.push(
        `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" ${attrs}>${escapeXml(value)}</text>`,
      );
    }
    function drawKey(key, x, y, w, h) {
      const entries = byKey.get(key.id) || [];
      const free = mode === "free" && !used.has(key.id) && !NON_BINDABLE.has(key.id);
      const dimmed = mode === "free" && !free && !held.primary.includes(key.id) && !held.base.includes(key.id);
      const selected = key.id === selectedKey;
      const primary = held.primary.includes(key.id);
      const base = !primary && held.base.includes(key.id);
      const swatches = [...new Set(entries.map((entry) => paint(groups[entry.group]?.color).mark))];
      let fill = `url(#${gradId})`;
      let stroke = edge;
      let strokeWidth = 1.1;
      if (mode === "map") {
        if (entries.length) {
          const p = paint(groups[entries[0].group]?.color);
          fill = p.fill;
          stroke = p.border;
          strokeWidth = 1.4;
        } else if (layerColors.has(key.id)) {
          const p = paint(layerColors.get(key.id));
          fill = p.fill;
          stroke = p.border;
          strokeWidth = 1.25;
        }
      } else if (free) {
        fill = available.fill;
        stroke = available.border;
        strokeWidth = 1.4;
      } else if (mode === "heatmap" && entries.length) {
        const density = entries.length / maxCount;
        fill = svgColor(light ? 0.93 - 0.24 * density : 0.31 + 0.21 * density, 0.08 + 0.13 * density, 22);
        stroke = svgColor(light ? 0.66 - 0.14 * density : 0.54 + 0.16 * density, 0.13 + 0.09 * density, 22);
        strokeWidth = 1.45;
      }
      if (primary || base) {
        fill = modifier.fill;
        stroke = modifier.mark;
        strokeWidth = 2.4;
      }
      if (selected) {
        fill = ink;
        stroke = ink;
        strokeWidth = 2;
      }
      const keyInk = selected ? board : ink;
      const marker = [
        entries.length > 1 || (mode === "heatmap" && entries.length) ? entries.length : "",
        conflicts.has(key.id) ? "!" : "",
      ].join("");
      const label = key.id === "Caps" ? "⇪" : key.label;
      const short = h < rowHeight;
      const rx = short ? 6 : 9;
      const size = h < 32 ? 19 : short ? 18 : compact ? 27 : 24;
      const title = [
        key.label,
        ...(entries.length > 1 ? [entries.length + " shortcuts"] : []),
        ...entries.map((e) => e.title),
        ...(free ? ["Free"] : []),
        ...(conflicts.has(key.id) ? ["Shortcut conflict"] : []),
      ].join(" · ");
      parts.push(`<g data-key="${escapeXml(key.id)}"${dimmed ? ' opacity="0.42"' : ""}><title>${escapeXml(title)}</title>`);
      if (!selected && !short) {
        parts.push(
          `<rect x="${x.toFixed(1)}" y="${(y + 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="${rx}" fill="${capShadow}"/>`,
        );
      }
      parts.push(
        `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"${base ? ' stroke-dasharray="4 3"' : ""}/>`,
      );
      const inlineBadge = short && marker;
      const labelX = x + w / 2 - (inlineBadge ? 8 : 0);
      const labelOffsetY = !short && ((mode === "map" && swatches.length) || free) ? -2 : 0;
      text(
        labelX,
        y + h / 2 + size * 0.34 + labelOffsetY,
        label,
        size,
        `text-anchor="middle" font-weight="600" fill="${keyInk}"`,
      );
      if (marker) {
        text(
          x + w - (short ? 5 : 7),
          y + (short ? h / 2 + 4.5 : 16),
          marker,
          short ? 12 : 13,
          `text-anchor="end" font-weight="700" fill="${selected ? board : conflicts.has(key.id) ? warning : ink}"`,
        );
      }
      if (mode === "map" && !selected && swatches.length) {
        const dotR = short ? 2.2 : 3.3;
        const dotGap = short ? 6.5 : 10;
        const visible = swatches.slice(0, Math.max(1, Math.floor((w - 14) / dotGap)));
        const totalW = (visible.length - 1) * dotGap;
        const startX = x + w / 2 - totalW / 2;
        const dotY = y + h - (short ? 4.5 : 10);
        visible.forEach((color, i) =>
          parts.push(`<circle cx="${(startX + i * dotGap).toFixed(1)}" cy="${dotY.toFixed(1)}" r="${dotR}" fill="${color}"/>`),
        );
      } else if (free && !selected) {
        parts.push(
          `<circle cx="${(short ? x + 6 : x + w / 2).toFixed(1)}" cy="${(short ? y + 6 : y + h - 10).toFixed(1)}" r="${short ? 2.4 : 3.2}" fill="${available.mark}"/>`,
        );
      }
      parts.push("</g>");
    }

    if (!compact) {
      text(pad, 36, MODE_NAMES[mode], 25, 'font-weight="700"');
      text(width - pad, 35, summary, 16, `text-anchor="end" fill="${secondary}"`);
    }
    function drawRow(row, y, height) {
      const units = (key) => (key.type === "arrows" ? 3 : key.w || 1);
      const unit = (boardWidth - (row.length - 1) * gap) / row.reduce((sum, key) => sum + units(key), 0);
      let x = pad;
      for (const key of row) {
        const w = units(key) * unit;
        if (key.type === "arrows") {
          const aw = (w - 2 * gap) / 3,
            ah = (height - gap) / 2;
          ARROW_KEYS.forEach((arrow, i) =>
            drawKey(arrow, x + (i === 0 ? 1 : i - 1) * (aw + gap), y + (i === 0 ? 0 : ah + gap), aw, ah),
          );
        } else drawKey(key, x, y, w, height);
        x += w + gap;
      }
    }
    if (functionRow) drawRow(FN_ROW, top, 40);
    baseRows.forEach((row, r) => drawRow(row, mainTop + r * (rowHeight + gap), rowHeight));
    if (profile === "full") {
      for (const key of NUMPAD_KEYS)
        drawKey(
          key,
          pad + boardWidth + 18 + key.col * (padUnit + gap),
          mainTop + key.row * (rowHeight + gap),
          key.cls === "num-zero" ? 2 * padUnit + gap : padUnit,
          key.cls === "num-enter" || key.cls === "num-plus" ? 2 * rowHeight + gap : rowHeight,
        );
    }
    const cell = (width - 2 * pad) / columns;
    legend.forEach((id, i) => {
      const group = groups[id],
        x = pad + (i % columns) * cell,
        y = keysBottom + 32 + Math.floor(i / columns) * 28;
      const name = String(group.name);
      // Reserve the full name in exported SVGs even if its legend cell is narrow.
      const length = Math.floor((cell - 24) / 16);
      const chars = Array.from(name);
      const label =
        chars.length * 16 <= cell - 24 || (/^[\u0020-\u007e]+$/.test(name) && chars.length * 10 < cell - 24)
          ? name
          : chars.slice(0, length - 1).join("") + "…";
      parts.push(
        `<g><title>${escapeXml(name)}</title><circle cx="${x + 6}" cy="${y - 5}" r="5.5" fill="${paint(group.color).mark}"/>`,
      );
      text(x + 20, y, label, 16, `fill="${secondary}"`);
      parts.push("</g>");
    });
    parts.push("</g></svg>");
    return parts.join("");
  }

  return {
    NUMPAD_KEYS,
    FN_ROW,
    ROWS_ANSI,
    ROWS_ISO,
    ARROW_KEYS,
    NON_BINDABLE,
    getCanonicalCombo,
    parseComboQuery,
    MACOS_CONFLICT_BY_CANON,
    findConflicts,
    macosLayer,
    getExactModKey,
    matchesModFilter,
    modFilters,
    heldKeys,
    renderKeyboardSvg,
    MODE_NAMES,
    PROFILE_NAMES,
    KEYMAP_ORDER,
  };
})();
if (typeof module !== "undefined") module.exports = keyboardMap;
