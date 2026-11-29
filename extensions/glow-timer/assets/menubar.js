// Glow Timer: one menu bar item for all timers.
// Runs with: osascript -l JavaScript menubar.js <supportPath>
//
// The item shows the countdown of the timer ending soonest (plus "+N" when more
// exist), or a green ✓ "Time’s up" when one has finished. Clicking it opens a
// dropdown listing every timer; clicking a timer there dismisses it (cancels it if
// still counting down, fades out its glow if finished). "Dismiss All" when there are several.
//
// Data: timers.json (written by Raycast) plus the live/ folder, where each timer's
// process keeps a marker file named after its pid while it runs. To dismiss a timer
// this writes live/<pid>.stop, which that timer process watches for.
//
// Only one copy runs at a time: it holds the menubar.lock folder (created atomically)
// and refreshes a heartbeat inside it. Raycast starts a copy whenever a timer starts;
// extra copies see a fresh heartbeat and quit at once. When no timers are left it
// waits a little, releases the lock, checks one last time, then quits.

ObjC.import("Cocoa");

var VARIABLE_LENGTH = -1; // NSVariableStatusItemLength
var IMAGE_LEFT = 2; // NSImageLeft
var ACTIVATION_ACCESSORY = 1; // no Dock icon, never steals focus
var EVENT_MASK_ANY = Number.MAX_SAFE_INTEGER;
var DEFAULT_MODE = "kCFRunLoopDefaultMode";
var UTF8 = 4; // NSUTF8StringEncoding

var TICK = 0.25; // seconds between updates
var HEARTBEAT_EVERY_MS = 1000;
var HEARTBEAT_STALE_MS = 5000; // a lock older than this belongs to a crashed copy
var STARTUP_GRACE_MS = 5000; // show a new timer even before its marker file appears
var IDLE_EXIT_MS = 10000; // quit this long after the last timer is gone

var fm = $.NSFileManager.defaultManager;
var state = { requests: [] };

ObjC.registerSubclass({
  name: "RimMenuTarget",
  superclass: "NSObject",
  methods: {
    "timerClicked:": {
      types: ["void", ["id"]],
      implementation: function (sender) {
        state.requests.push(String(sender.tag));
      },
    },
    "dismissAll:": {
      types: ["void", ["id"]],
      implementation: function () {
        state.requests.push("*");
      },
    },
  },
});

function log(msg) {
  console.log("[menubar] " + msg);
}

function parseHex(hex) {
  var h = String(hex || "").replace(/^#/, "");
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (!/^[0-9a-fA-F]{6}$/.test(h)) h = "30D158";
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}

function fmt(sec) {
  sec = Math.max(0, Math.ceil(sec));
  var h = Math.floor(sec / 3600);
  var m = Math.floor((sec % 3600) / 60);
  var s = sec % 60;
  var mm = h > 0 && m < 10 ? "0" + m : String(m);
  return (h > 0 ? h + ":" : "") + mm + ":" + (s < 10 ? "0" + s : s);
}

/* ---------- files ---------- */

function readText(file) {
  try {
    var s = $.NSString.stringWithContentsOfFileEncodingError(file, UTF8, $());
    return s && !s.isNil() ? ObjC.unwrap(s) : "";
  } catch (e) {
    return "";
  }
}

function writeText(file, text) {
  try {
    $(text).writeToFileAtomicallyEncodingError(file, true, UTF8, $());
  } catch (e) {
    log("could not write " + file + ": " + e);
  }
}

function readTimers(file) {
  try {
    var list = JSON.parse(readText(file) || "[]");
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return []; // mid-write or corrupt: try again next tick
  }
}

function livePids(dir) {
  var out = {};
  try {
    var names = fm.contentsOfDirectoryAtPathError(dir, $());
    if (!names || names.isNil()) return out;
    for (var i = 0; i < names.count; i++) {
      var n = ObjC.unwrap(names.objectAtIndex(i));
      if (/^\d+$/.test(n)) out[n] = true;
    }
  } catch (e) {
    // folder not there yet
  }
  return out;
}

/* ---------- single-instance lock ---------- */

function mkdirAtomic(dir) {
  return fm.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(dir, false, $(), $());
}

function beat(lockDir) {
  writeText(lockDir + "/heartbeat", String(Date.now()));
}

function tryLock(lockDir) {
  if (mkdirAtomic(lockDir)) {
    beat(lockDir);
    return true;
  }
  var last = Number(readText(lockDir + "/heartbeat"));
  if (!last) {
    // The owner may have just created the folder and not written its heartbeat yet.
    try {
      var attrs = fm.attributesOfItemAtPathError(lockDir, $());
      last = attrs.fileModificationDate.timeIntervalSince1970 * 1000;
    } catch (e) {
      last = Date.now();
    }
  }
  if (Date.now() - last < HEARTBEAT_STALE_MS) return false; // another copy is alive
  log("taking over a stale lock");
  fm.removeItemAtPathError(lockDir, $());
  if (mkdirAtomic(lockDir)) {
    beat(lockDir);
    return true;
  }
  return false;
}

function unlock(lockDir) {
  fm.removeItemAtPathError(lockDir, $());
}

/* ---------- UI ---------- */

function symbol(name) {
  try {
    var img = $.NSImage.imageWithSystemSymbolNameAccessibilityDescription(name, name);
    return img && !img.isNil() ? img : null;
  } catch (e) {
    return null;
  }
}

function templateIcon(name) {
  var img = symbol(name);
  if (img) img.setTemplate(true); // follows light/dark menu bar like system icons
  return img;
}

// Pre-colored symbol (no contentTintColor needed); falls back to monochrome.
function coloredIcon(name, color) {
  var img = symbol(name);
  if (!img) return null;
  try {
    var conf = $.NSImageSymbolConfiguration.configurationWithPaletteColors($.NSArray.arrayWithObject(color));
    var colored = img.imageWithSymbolConfiguration(conf);
    if (colored && !colored.isNil()) {
      colored.setTemplate(false);
      return colored;
    }
  } catch (e) {
    log("colored icon unavailable: " + e);
  }
  img.setTemplate(true);
  return img;
}

function pump(app, seconds) {
  var ev = app.nextEventMatchingMaskUntilDateInModeDequeue(
    EVENT_MASK_ANY,
    $.NSDate.dateWithTimeIntervalSinceNow(seconds),
    DEFAULT_MODE,
    true,
  );
  if (ev && !ev.isNil()) app.sendEvent(ev);
}

function infoItem(title) {
  var mi = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(title, "noop:", "") // disabled, never fires;
  mi.setEnabled(false);
  return mi;
}

function actionItem(title, action, target) {
  var mi = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(title, action, "");
  mi.setTarget(target);
  mi.setEnabled(true);
  return mi;
}

// Created fresh when timers appear and removed when none are left (never hidden
// with isVisible, which macOS remembers and can leave stuck hidden).
function makeItem(bar) {
  var item = bar.statusItemWithLength(VARIABLE_LENGTH);
  try {
    item.setAutosaveName("GlowTimer"); // macOS keeps the spot you Cmd-drag it to
    item.setVisible(true);
  } catch (e) {
    // older macOS
  }
  var btn = item.button;
  btn.setFont($.NSFont.monospacedDigitSystemFontOfSizeWeight($.NSFont.systemFontSize, 0));
  btn.setImagePosition(IMAGE_LEFT);
  var menu = $.NSMenu.alloc.init;
  menu.setAutoenablesItems(false);
  item.setMenu(menu);
  log("menu bar item shown");
  return { item: item, btn: btn, menu: menu, lastImage: null, lastTitle: null };
}

/* ---------- main ---------- */

function run(argv) {
  var support = argv[0];
  if (!support) {
    log("missing support path");
    return;
  }
  var store = support + "/timers.json";
  var liveDir = support + "/live";
  var lockDir = support + "/menubar.lock";
  fm.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(liveDir, true, $(), $());

  if (!tryLock(lockDir)) {
    log("already running, exiting");
    return;
  }
  log("started");

  var app = $.NSApplication.sharedApplication;
  app.setActivationPolicy(ACTIVATION_ACCESSORY);
  app.finishLaunching;

  var bar = $.NSStatusBar.systemStatusBar;
  var target = $.RimMenuTarget.alloc.init;
  var timerIcon = templateIcon("timer");
  var doneIcons = {}; // colored ✓ per color

  var ui = null;
  var hidden = {}; // pids already asked to stop: hide them right away
  var idleSince = null;
  var lastBeat = Date.now();

  function currentTimers(now) {
    var live = livePids(liveDir);
    var candidates = readTimers(store).filter(function (t) {
      return t && t.pid && (live[String(t.pid)] || now - t.startedAt < STARTUP_GRACE_MS);
    });
    // Forget hidden pids once they are fully gone.
    var known = {};
    candidates.forEach(function (t) {
      known[String(t.pid)] = true;
    });
    for (var pid in hidden) if (!known[pid]) delete hidden[pid];
    return candidates
      .filter(function (t) {
        return !hidden[String(t.pid)];
      })
      .sort(function (a, b) {
        return a.endsAt - b.endsAt;
      });
  }

  function doneIcon(hex) {
    if (!(hex in doneIcons)) {
      var rgb = parseHex(hex);
      doneIcons[hex] = coloredIcon(
        "checkmark.circle.fill",
        $.NSColor.colorWithCalibratedRedGreenBlueAlpha(rgb[0], rgb[1], rgb[2], 1),
      );
    }
    return doneIcons[hex];
  }

  while (true) {
    var now = Date.now();
    if (now - lastBeat >= HEARTBEAT_EVERY_MS) {
      beat(lockDir);
      lastBeat = now;
    }
    var timers = currentTimers(now);

    // Clicks from the dropdown.
    while (state.requests.length) {
      var req = state.requests.shift();
      var pids =
        req === "*"
          ? timers.map(function (t) {
              return String(t.pid);
            })
          : [req];
      pids.forEach(function (pid) {
        writeText(liveDir + "/" + pid + ".stop", "stop");
        hidden[pid] = true;
        log("dismiss requested for " + pid);
      });
      timers = timers.filter(function (t) {
        return !hidden[String(t.pid)];
      });
    }

    // Nothing left: remove the item; after a while, release the lock and quit.
    if (!timers.length) {
      if (ui) {
        bar.removeStatusItem(ui.item);
        ui = null;
      }
      if (idleSince === null) idleSince = now;
      if (now - idleSince >= IDLE_EXIT_MS) {
        unlock(lockDir);
        // A timer may have started while we were leaving, and the copy Raycast
        // launched for it may have quit because we still held the lock.
        if (currentTimers(Date.now()).length && tryLock(lockDir)) {
          log("new timer arrived while exiting, staying");
          idleSince = null;
          lastBeat = Date.now();
          continue;
        }
        break;
      }
      pump(app, TICK);
      continue;
    }
    idleSince = null;
    if (!ui) ui = makeItem(bar);

    var running = timers.filter(function (t) {
      return t.endsAt > now;
    });
    var finished = timers.filter(function (t) {
      return t.endsAt <= now;
    });
    var lead = finished.length ? finished[0] : running[0];
    var show = lead.showCountdown !== false;

    // Menu bar: green ✓ when a timer has finished, otherwise the timer icon + countdown.
    var image = finished.length ? doneIcon(lead.color) : timerIcon;
    if (image !== ui.lastImage) {
      ui.btn.setImage(image);
      ui.lastImage = image;
    }
    var title = "";
    if (finished.length) title = " Time’s up";
    else if (show) title = " " + fmt((running[0].endsAt - now) / 1000);
    if (timers.length > 1) title += "  +" + (timers.length - 1);
    if (title !== ui.lastTitle) {
      ui.btn.setTitle(title);
      ui.lastTitle = title;
    }

    // Dropdown: one row per timer, click to dismiss.
    var menu = ui.menu;
    menu.removeAllItems;
    timers.forEach(function (t) {
      var done = t.endsAt <= now;
      var row = actionItem(
        (t.label || "Timer") + "  ·  " + (done ? "Time’s up" : fmt((t.endsAt - now) / 1000)),
        "timerClicked:",
        target,
      );
      row.setTag(Number(t.pid));
      var icon = done ? doneIcon(t.color) : timerIcon;
      if (icon) row.setImage(icon);
      menu.addItem(row);
    });
    menu.addItem($.NSMenuItem.separatorItem);
    menu.addItem(infoItem("Click a timer to dismiss it"));
    if (timers.length > 1) menu.addItem(actionItem("Dismiss All", "dismissAll:", target));

    pump(app, TICK);
  }

  if (ui) bar.removeStatusItem(ui.item);
  log("no timers left, exiting");
}
