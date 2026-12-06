// Glow Timer: one background process per timer.
// Runs with:
//   osascript -l JavaScript rim-glow.js <hex> <lineWidth> <seconds> <pulse> <label> <title> <endsAt> <entry> <sound>
//   hex            e.g. "#30D158"
//   lineWidth      width of the rim line in points
//   seconds        how long the glow shows; 0 means "until dismissed"
//   pulse          "true" to pulse softly, "false" to hold steady
//   label          text in a small pill near the top of the main screen (e.g. "Time’s up")
//   title          the timer name, shown on its menu bar entry
//   endsAt         epoch seconds when the timer ends; 0 = glow right away (preview)
//   entry          "none" when the shared menu bar item (menubar.js) handles this timer,
//                  "self" to show its own clickable menu bar entry (used by Preview)
//   sound          macOS system sound name (e.g. "Glass"), or "none"
//
// Dismissing: the process stops (cancel while counting down, fade out while glowing)
// when its entry is clicked or when the file in $RIM_STOP_FILE appears; menubar.js
// creates that file when a timer is clicked in its dropdown.
//
// Design intent: quiet and minimal. A thin line with rounded corners that traces the
// display, with a short soft falloff inside it, pulsing gently in and out.
// Drawn with NSBox (AppKit draws the rounded strokes itself), one window per screen.
// No Core Animation layers or CGColor bridging, which can kill osascript.

ObjC.import("Cocoa");

var STYLE_BORDERLESS = 0;
var BACKING_BUFFERED = 2;
var LEVEL_SCREEN_SAVER = 1000; // above menu bar, Dock and full-screen apps
var BEHAVIOR = 1 | 16 | 64 | 256; // all Spaces, stationary, skip Cmd-`, over full-screen apps
var ACTIVATION_ACCESSORY = 1; // no Dock icon, never steals focus
var NSBOX_CUSTOM = 4;
var NSBOX_NO_TITLE = 0;
var FONT_WEIGHT_MEDIUM = 0.23;
var VARIABLE_LENGTH = -1;
var IMAGE_LEFT = 2;
var EVENT_MASK_ANY = Number.MAX_SAFE_INTEGER;
var DEFAULT_MODE = "kCFRunLoopDefaultMode";

// Look
var EDGE_INSET = 1; // keep the line just inside the physical edge
var CORNER_RADIUS = 14; // matches the rounded corners of Mac displays
var LINE_ALPHA = 0.9;
var HALO = [0.32, 0.17, 0.08, 0.035]; // short soft falloff inside the line

// Motion
var PULSE_PERIOD = 2.6; // seconds per pulse
var PULSE_FLOOR = 0.06; // fades almost to nothing between pulses
var FADE_OUT = 1.0;
var DISMISS_FADE = 0.35;
var FPS = 30; // smooth enough for a slow pulse, half the CPU of 60

var state = { clicked: false };

var fm = $.NSFileManager.defaultManager;
function envVar(name) {
  try {
    var v = $.NSProcessInfo.processInfo.environment.objectForKey(name);
    return v && !v.isNil() ? ObjC.unwrap(v) : "";
  } catch (e) {
    return "";
  }
}
var STOP_FILE = envVar("RIM_STOP_FILE"); // appears when the timer should stop
var RIM_ID = envVar("RIM_ID"); // the shell's pid, used to tag log lines

function stopRequested() {
  return state.clicked || (STOP_FILE !== "" && fm.fileExistsAtPath(STOP_FILE));
}

ObjC.registerSubclass({
  name: "RimEntryTarget",
  superclass: "NSObject",
  methods: {
    "entryClicked:": {
      types: ["void", ["id"]],
      implementation: function () {
        state.clicked = true;
      },
    },
  },
});

function log(msg) {
  console.log("[rim-glow " + RIM_ID + "] " + msg); // stderr, captured in glow.log
}

function parseHex(hex) {
  var h = String(hex || "").replace(/^#/, "");
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (!/^[0-9a-fA-F]{6}$/.test(h)) h = "30D158";
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}

function nscolor(rgb, alpha) {
  return $.NSColor.colorWithCalibratedRedGreenBlueAlpha(rgb[0], rgb[1], rgb[2], alpha);
}

function gray(v, alpha) {
  return $.NSColor.colorWithCalibratedWhiteAlpha(v, alpha);
}

function smooth(v) {
  v = Math.max(0, Math.min(1, v));
  return v * v * (3 - 2 * v);
}

function rect(x, y, w, h) {
  return { origin: { x: x, y: y }, size: { width: w, height: h } };
}

function makeWindow(r) {
  var win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(r, STYLE_BORDERLESS, BACKING_BUFFERED, false);
  win.setOpaque(false);
  win.setBackgroundColor($.NSColor.clearColor);
  win.setIgnoresMouseEvents(true);
  win.setHasShadow(false);
  win.setLevel(LEVEL_SCREEN_SAVER);
  win.setCollectionBehavior(BEHAVIOR);
  win.setReleasedWhenClosed(false);
  win.setAlphaValue(0);
  win.orderFrontRegardless;
  return win;
}

// A rounded-rectangle outline inset from the window edge.
function roundedOutline(view, w, h, inset, lineWidth, radius, color) {
  var box = $.NSBox.alloc.initWithFrame(rect(inset, inset, w - 2 * inset, h - 2 * inset));
  box.setBoxType(NSBOX_CUSTOM);
  box.setTitlePosition(NSBOX_NO_TITLE);
  box.setFillColor($.NSColor.clearColor);
  box.setBorderColor(color);
  box.setBorderWidth(lineWidth);
  box.setCornerRadius(Math.max(2, radius));
  view.addSubview(box);
}

function makeRim(f, rgb, line) {
  var w = f.size.width;
  var h = f.size.height;
  var win = makeWindow(rect(f.origin.x, f.origin.y, w, h));
  var view = win.contentView;
  var step = Math.max(1.5, line * 0.8);
  for (var i = HALO.length - 1; i >= 0; i--) {
    var inset = EDGE_INSET + line + i * step;
    roundedOutline(view, w, h, inset, step, CORNER_RADIUS - (line + i * step), nscolor(rgb, HALO[i]));
  }
  roundedOutline(view, w, h, EDGE_INSET, line, CORNER_RADIUS, nscolor(rgb, LINE_ALPHA));
  return win;
}

// Small, quiet pill.
function makeLabel(f, text, rgb) {
  var field = $.NSTextField.labelWithString(text);
  field.setFont($.NSFont.systemFontOfSizeWeight(14, FONT_WEIGHT_MEDIUM));
  field.setTextColor(gray(1, 0.9));
  field.sizeToFit;
  var fs = field.frame.size;
  var padX = 16;
  var padY = 7;
  var w = Math.ceil(fs.width + padX * 2);
  var h = Math.ceil(fs.height + padY * 2);
  var win = makeWindow(rect(f.origin.x + (f.size.width - w) / 2, f.origin.y + f.size.height - h - 56, w, h));
  var box = $.NSBox.alloc.initWithFrame(rect(0, 0, w, h));
  box.setBoxType(NSBOX_CUSTOM);
  box.setTitlePosition(NSBOX_NO_TITLE);
  box.setCornerRadius(h / 2);
  box.setBorderWidth(1);
  box.setFillColor(gray(0.1, 0.6));
  box.setBorderColor(nscolor(rgb, 0.35));
  win.contentView.addSubview(box);
  field.setFrameOrigin({ x: padX, y: padY });
  win.contentView.addSubview(field);
  return win;
}

function fmt(sec) {
  sec = Math.max(0, Math.ceil(sec));
  var h = Math.floor(sec / 3600);
  var m = Math.floor((sec % 3600) / 60);
  var s = sec % 60;
  var mm = h > 0 && m < 10 ? "0" + m : String(m);
  return (h > 0 ? h + ":" : "") + mm + ":" + (s < 10 ? "0" + s : s);
}

function symbol(name, desc) {
  try {
    var img = $.NSImage.imageWithSystemSymbolNameAccessibilityDescription(name, desc);
    return img && !img.isNil() ? img : null;
  } catch (e) {
    log("no symbol " + name + ": " + e);
    return null;
  }
}

// Pre-colored symbol (no contentTintColor needed); falls back to monochrome.
function coloredSymbol(name, desc, color) {
  var img = symbol(name, desc);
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

// The timer's single menu bar entry. Its look changes per phase; a click always
// sets state.clicked, and each phase decides what a click means.
function makeEntry() {
  var bar = $.NSStatusBar.systemStatusBar;
  var item = bar.statusItemWithLength(VARIABLE_LENGTH);
  var btn = item.button;
  btn.setFont($.NSFont.monospacedDigitSystemFontOfSizeWeight($.NSFont.systemFontSize, 0));
  btn.setImagePosition(IMAGE_LEFT);
  var target = $.RimEntryTarget.alloc.init;
  btn.setTarget(target);
  btn.setAction("entryClicked:");
  return { bar: bar, item: item, btn: btn, target: target };
}

function showCountdownLook(entry, title) {
  var img = symbol("timer", "Timer");
  if (img) {
    img.setTemplate(true); // follows light/dark menu bar like system icons
    entry.btn.setImage(img);
  }
  entry.btn.setToolTip((title ? title + " · " : "") + "Click to cancel");
}

function showDoneLook(entry, title, rgb) {
  var img = coloredSymbol("checkmark.circle.fill", "Done", nscolor(rgb, 1));
  if (img) entry.btn.setImage(img);
  var short = title.length > 18 ? title.slice(0, 17) + "…" : title;
  entry.btn.setTitle(" " + (short || "Time’s up"));
  entry.btn.setToolTip("Click to dismiss");
}

function removeEntry(entry) {
  if (entry) entry.bar.removeStatusItem(entry.item);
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

function playSound(name) {
  if (!name || name === "none") return;
  try {
    var snd = $.NSSound.soundNamed(name);
    if (snd && !snd.isNil()) snd.play;
  } catch (e) {
    log("sound failed: " + e);
  }
}

function run(argv) {
  var rgb = parseHex(argv[0]);
  var line = Math.max(1, Number(argv[1]) || 3);
  var seconds = Number(argv[2]);
  if (!isFinite(seconds) || seconds < 0) seconds = 10;
  var pulse = argv[3] !== "false";
  var label = argv[4] || "";
  var title = argv[5] || ""; // empty when the timer has no label
  var endsAt = Number(argv[6]) * 1000 || 0;
  var entryMode = argv[7] === "none" ? "none" : "self";
  var sound = argv[8] || "none";
  log("start title=" + title + " endsAt=" + (endsAt ? new Date(endsAt).toISOString() : "now"));

  var app = $.NSApplication.sharedApplication;
  app.setActivationPolicy(ACTIVATION_ACCESSORY);
  app.finishLaunching;

  var entry = null;

  // Phase 1: count down. Waits on the wall clock, so it is still on time after sleep.
  if (endsAt > Date.now()) {
    if (entryMode === "self") {
      entry = makeEntry();
      showCountdownLook(entry, title);
    }
    var last = "";
    while (true) {
      var left = (endsAt - Date.now()) / 1000;
      if (left <= 0) break;
      if (stopRequested()) {
        removeEntry(entry);
        log("cancelled");
        return "cancelled";
      }
      if (entry) {
        var text = " " + fmt(left);
        if (text !== last) {
          entry.btn.setTitle(text);
          last = text;
        }
      }
      pump(app, 0.25);
    }
  }

  // Phase 2: time is up. The entry (if any) turns into a green ✓; the edge glows.
  state.clicked = false;
  playSound(sound);
  var rims = [];
  var labels = [];
  var screens = $.NSScreen.screens;
  for (var i = 0; i < screens.count; i++) {
    var f = screens.objectAtIndex(i).frame;
    rims.push(makeRim(f, rgb, line));
    if (i === 0 && label) {
      try {
        labels.push(makeLabel(f, label, rgb));
      } catch (e) {
        log("label skipped: " + e);
      }
    }
  }
  try {
    if (entryMode === "self") {
      if (!entry) entry = makeEntry();
      showDoneLook(entry, title, rgb);
    }
  } catch (e) {
    log("menu bar entry skipped: " + e);
  }
  log("glow shown on " + rims.length + " screen(s)");

  var frame = 1 / FPS;
  var start = Date.now();
  var dismissAt = null;
  var dismissFrom = 1;
  var lastOut = 1;

  while (true) {
    var t = (Date.now() - start) / 1000;
    if (dismissAt === null && stopRequested()) {
      dismissAt = t;
      dismissFrom = lastOut;
      removeEntry(entry);
      entry = null;
      log("dismissed");
    }
    var out;
    if (dismissAt !== null) {
      if (t - dismissAt >= DISMISS_FADE) break;
      out = smooth(1 - (t - dismissAt) / DISMISS_FADE) * dismissFrom;
    } else {
      if (seconds > 0 && t >= seconds) break;
      out = seconds > 0 ? smooth((seconds - t) / FADE_OUT) : 1;
      lastOut = out;
    }

    var rimA = pulse
      ? PULSE_FLOOR + (1 - PULSE_FLOOR) * (0.5 - 0.5 * Math.cos((t * 2 * Math.PI) / PULSE_PERIOD))
      : smooth(t / 0.8);
    for (var j = 0; j < rims.length; j++) rims[j].setAlphaValue(rimA * out);
    var labelA = smooth(t / 0.6) * out;
    for (var k = 0; k < labels.length; k++) labels[k].setAlphaValue(labelA);

    pump(app, frame);
  }

  rims.concat(labels).forEach(function (w) {
    w.orderOut($());
  });
  removeEntry(entry);
  log("done");
  return "done";
}
