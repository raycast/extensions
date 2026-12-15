/**
 * The fullscreen break screen: a JavaScript for Automation (JXA) script that `osascript` runs as its own process.
 *
 * It is kept here as a string rather than as a file in `assets/`; `overlay.ts` writes it into the extension's
 * support folder before launching it. It contains no backticks, `${` or backslashes, so it can stay verbatim
 * inside this template literal; keep it that way when editing.
 */
export const OVERLAY_SCRIPT = `// Fullscreen break overlay for the Timeout Raycast extension.
//
// Runs as a standalone JavaScript for Automation (JXA) script:
//   osascript -l JavaScript overlay.js '<json config>'
//
// It covers every display with a dimmed window that shows the break countdown plus optional snooze and skip
// buttons. When the break ends (or the user snoozes / skips) it writes a small JSON result file that the
// extension's scheduler picks up, then quits.
//
// Config (JSON, first argument):
//   breakId, title, message, durationSeconds, startDelaySeconds, resultPath,
//   snoozeLabel (string or null), skipLabel (string or null), playSound (bool), opacity (0..1)

ObjC.import("Cocoa");

var NS_ACTIVATION_POLICY_ACCESSORY = 1;
var NS_WINDOW_STYLE_BORDERLESS = 0;
var NS_BACKING_STORE_BUFFERED = 2;
var NS_SCREEN_SAVER_WINDOW_LEVEL = 1000;
// NSTextAlignmentCenter is 1 on Apple Silicon (which uses the iOS values) and 2 on Intel Macs.
var NS_BUNDLE_EXECUTABLE_ARCHITECTURE_X86_64 = 0x01000007;
var NS_TEXT_ALIGNMENT_CENTER =
  $.NSRunningApplication.currentApplication.executableArchitecture === NS_BUNDLE_EXECUTABLE_ARCHITECTURE_X86_64 ? 2 : 1;
var NS_UTF8_STRING_ENCODING = 4;
var NS_BEZEL_STYLE_ROUNDED = 1;
// canJoinAllSpaces | stationary | fullScreenAuxiliary | ignoresCycle
var NS_COLLECTION_BEHAVIOR = 1 | 16 | 256 | 64;
var FONT_WEIGHT_LIGHT = -0.4;
var FONT_WEIGHT_REGULAR = 0;
var FONT_WEIGHT_SEMIBOLD = 0.3;

function pad(n) {
  return n < 10 ? "0" + n : "" + n;
}

function formatClock(totalSeconds) {
  var s = Math.max(0, Math.round(totalSeconds));
  var h = Math.floor(s / 3600);
  var m = Math.floor((s % 3600) / 60);
  var sec = s % 60;
  return h > 0 ? h + ":" + pad(m) + ":" + pad(sec) : m + ":" + pad(sec);
}

function white(alpha) {
  return $.NSColor.colorWithSRGBRedGreenBlueAlpha(1, 1, 1, alpha);
}

function makeLabel(text, rect, size, weight, alpha, options) {
  options = options || {};
  var label = options.wrapping ? $.NSTextField.wrappingLabelWithString(text) : $.NSTextField.labelWithString(text);
  label.setFrame(rect);
  label.setAlignment(NS_TEXT_ALIGNMENT_CENTER);
  label.setTextColor(white(alpha));
  label.setFont(
    options.monospaced
      ? $.NSFont.monospacedDigitSystemFontOfSizeWeight(size, weight)
      : $.NSFont.systemFontOfSizeWeight(size, weight),
  );
  return label;
}

function run(argv) {
  var cfg = JSON.parse(argv[0]);
  var duration = Math.max(1, Number(cfg.durationSeconds) || 1);

  if (cfg.startDelaySeconds && cfg.startDelaySeconds > 0) {
    delay(cfg.startDelaySeconds);
  }

  var app = $.NSApplication.sharedApplication;
  app.setActivationPolicy(NS_ACTIVATION_POLICY_ACCESSORY);

  var endAt = Date.now() + duration * 1000;
  var finished = false;
  var windows = [];
  var countdowns = [];
  var progressBars = [];

  function writeResult(action) {
    if (!cfg.resultPath) return;
    var json = JSON.stringify({ breakId: cfg.breakId, action: action, at: Date.now() });
    $.NSString.alloc
      .initWithUTF8String(json)
      .writeToFileAtomicallyEncodingError(cfg.resultPath, true, NS_UTF8_STRING_ENCODING, null);
  }

  function finish(action) {
    if (finished) return;
    finished = true;
    writeResult(action);
    for (var i = 0; i < windows.length; i++) windows[i].orderOut(null);

    var quitDelay = 0.05;
    if (action === "completed" && cfg.playSound) {
      var sound = $.NSSound.soundNamed("Glass");
      if (sound && !sound.isNil()) {
        sound.play;
        quitDelay = 1.5;
      }
    }
    controller.performSelectorWithObjectAfterDelay("quit:", null, quitDelay);
  }

  function tick() {
    if (finished) return;
    var remaining = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
    var text = formatClock(remaining);
    for (var i = 0; i < countdowns.length; i++) countdowns[i].setStringValue(text);
    for (var j = 0; j < progressBars.length; j++) progressBars[j].setDoubleValue(duration - remaining);
    if (remaining <= 0) finish("completed");
  }

  ObjC.registerSubclass({
    name: "TimeoutOverlayController",
    methods: {
      "tick:": {
        types: ["void", ["id"]],
        implementation: function () {
          tick();
        },
      },
      "snooze:": {
        types: ["void", ["id"]],
        implementation: function () {
          finish("snoozed");
        },
      },
      "skip:": {
        types: ["void", ["id"]],
        implementation: function () {
          finish("skipped");
        },
      },
      "quit:": {
        types: ["void", ["id"]],
        implementation: function () {
          $.NSApplication.sharedApplication.terminate(null);
        },
      },
    },
  });
  var controller = $.TimeoutOverlayController.alloc.init;

  // Borderless windows refuse to become key by default, which makes the first click on a button get lost.
  var WindowClass = $.NSWindow;
  try {
    ObjC.registerSubclass({
      name: "TimeoutOverlayWindow",
      superclass: "NSWindow",
      methods: {
        canBecomeKeyWindow: {
          types: ["bool", []],
          implementation: function () {
            return true;
          },
        },
        canBecomeMainWindow: {
          types: ["bool", []],
          implementation: function () {
            return true;
          },
        },
      },
    });
    WindowClass = $.TimeoutOverlayWindow;
  } catch (e) {
    WindowClass = $.NSWindow;
  }

  var background = $.NSColor.colorWithSRGBRedGreenBlueAlpha(0.05, 0.06, 0.08, Number(cfg.opacity) || 0.92);
  var screens = $.NSScreen.screens;
  var screenCount = screens.count;

  for (var i = 0; i < screenCount; i++) {
    var frame = screens.objectAtIndex(i).frame;
    var w = frame.size.width;
    var h = frame.size.height;
    var cx = w / 2;
    var cy = h / 2;

    var win = WindowClass.alloc.initWithContentRectStyleMaskBackingDefer(
      frame,
      NS_WINDOW_STYLE_BORDERLESS,
      NS_BACKING_STORE_BUFFERED,
      false,
    );
    win.setReleasedWhenClosed(false);
    win.setLevel(NS_SCREEN_SAVER_WINDOW_LEVEL);
    win.setOpaque(false);
    win.setHasShadow(false);
    win.setBackgroundColor(background);
    win.setCollectionBehavior(NS_COLLECTION_BEHAVIOR);
    win.setFrameDisplay(frame, true);

    var content = win.contentView;
    var textWidth = Math.min(900, w - 80);

    content.addSubview(
      makeLabel(
        cfg.title || "Time for a break",
        $.NSMakeRect(cx - textWidth / 2, cy + 150, textWidth, 50),
        36,
        FONT_WEIGHT_SEMIBOLD,
        0.95,
      ),
    );

    if (cfg.message) {
      content.addSubview(
        makeLabel(cfg.message, $.NSMakeRect(cx - textWidth / 2, cy + 80, textWidth, 64), 20, FONT_WEIGHT_REGULAR, 0.7, {
          wrapping: true,
        }),
      );
    }

    var countdown = makeLabel(
      formatClock(duration),
      $.NSMakeRect(cx - 300, cy - 70, 600, 150),
      120,
      FONT_WEIGHT_LIGHT,
      1,
      {
        monospaced: true,
      },
    );
    content.addSubview(countdown);
    countdowns.push(countdown);

    var bar = $.NSProgressIndicator.alloc.initWithFrame($.NSMakeRect(cx - 220, cy - 100, 440, 20));
    bar.setIndeterminate(false);
    bar.setMinValue(0);
    bar.setMaxValue(duration);
    bar.setDoubleValue(0);
    content.addSubview(bar);
    progressBars.push(bar);

    var buttons = [];
    if (cfg.snoozeLabel) buttons.push([cfg.snoozeLabel, "snooze:"]);
    if (cfg.skipLabel) buttons.push([cfg.skipLabel, "skip:"]);
    var buttonWidth = 200;
    var gap = 20;
    var totalWidth = buttons.length * buttonWidth + Math.max(0, buttons.length - 1) * gap;
    for (var b = 0; b < buttons.length; b++) {
      var button = $.NSButton.buttonWithTitleTargetAction(buttons[b][0], controller, buttons[b][1]);
      button.setBezelStyle(NS_BEZEL_STYLE_ROUNDED);
      button.setFont($.NSFont.systemFontOfSizeWeight(15, FONT_WEIGHT_REGULAR));
      button.setFrame($.NSMakeRect(cx - totalWidth / 2 + b * (buttonWidth + gap), cy - 170, buttonWidth, 36));
      content.addSubview(button);
    }

    windows.push(win);
  }

  app.activateIgnoringOtherApps(true);
  for (var k = 0; k < windows.length; k++) {
    windows[k].makeKeyAndOrderFront(null);
    windows[k].orderFrontRegardless;
  }

  $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(0.25, controller, "tick:", null, true);
  tick();

  app.run;
}
`;
