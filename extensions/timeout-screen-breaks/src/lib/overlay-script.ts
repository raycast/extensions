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
//   breakId, durationSeconds, startDelaySeconds, resultPath (or null),
//   snoozeLabel (string or null), skipLabel (string or null), playSound (bool),
//   screen: colors, opacity, font and the elements to draw (ScreenSpec in break-screen.ts)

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
var NS_BOX_CUSTOM = 4;
var NS_LINE_CAP_STYLE_ROUND = 1;
var FONT_DESIGNS = {
  rounded: "NSCTFontUIFontDesignRounded",
  serif: "NSCTFontUIFontDesignSerif",
  monospaced: "NSCTFontUIFontDesignMonospaced",
};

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

function hexColor(hex, alpha) {
  var part = function (start) {
    return parseInt(hex.substr(start, 2), 16) / 255;
  };
  return $.NSColor.colorWithSRGBRedGreenBlueAlpha(part(1), part(3), part(5), alpha);
}

function makeFont(size, weight, design, monospacedDigits) {
  var font = monospacedDigits
    ? $.NSFont.monospacedDigitSystemFontOfSizeWeight(size, weight)
    : $.NSFont.systemFontOfSizeWeight(size, weight);
  if (!FONT_DESIGNS[design]) return font;
  var descriptor = font.fontDescriptor.fontDescriptorWithDesign(FONT_DESIGNS[design]);
  if (!descriptor || descriptor.isNil()) return font;
  var designed = $.NSFont.fontWithDescriptorSize(descriptor, size);
  return designed && !designed.isNil() ? designed : font;
}

function makeLabel(text, rect, font, color, wrapping) {
  var label = wrapping ? $.NSTextField.wrappingLabelWithString(text) : $.NSTextField.labelWithString(text);
  label.setFrame(rect);
  label.setAlignment(NS_TEXT_ALIGNMENT_CENTER);
  label.setTextColor(color);
  label.setFont(font);
  return label;
}

function makeRoundedBox(rect, color) {
  var box = $.NSBox.alloc.initWithFrame(rect);
  box.setBoxType(NS_BOX_CUSTOM);
  box.setBorderWidth(0);
  box.setCornerRadius(rect.size.height / 2);
  box.setFillColor(color);
  return box;
}

function strokeArc(size, lineWidth, fraction, color) {
  var path = $.NSBezierPath.bezierPath;
  var center = $.NSMakePoint(size / 2, size / 2);
  path.appendBezierPathWithArcWithCenterRadiusStartAngleEndAngleClockwise(
    center,
    (size - lineWidth) / 2,
    90,
    90 - 360 * fraction,
    true,
  );
  path.setLineWidth(lineWidth);
  path.setLineCapStyle(NS_LINE_CAP_STYLE_ROUND);
  color.setStroke;
  path.stroke;
}

function drawRing(size, fraction, trackColor, color) {
  var lineWidth = size * 0.04;
  var image = $.NSImage.alloc.initWithSize($.NSMakeSize(size, size));
  image.lockFocus;
  strokeArc(size, lineWidth, 1, trackColor);
  if (fraction > 0) strokeArc(size, lineWidth, Math.min(1, fraction), color);
  image.unlockFocus;
  return image;
}

function drawGradient(size, topColor, bottomColor) {
  var image = $.NSImage.alloc.initWithSize(size);
  image.lockFocus;
  $.NSGradient.alloc
    .initWithStartingColorEndingColor(topColor, bottomColor)
    .drawInRectAngle($.NSMakeRect(0, 0, size.width, size.height), -90);
  image.unlockFocus;
  return image;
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
  // Functions that show how much of the break has passed (0..1).
  var progressUpdaters = [];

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
    var fraction = Math.min(1, Math.max(0, 1 - (endAt - Date.now()) / 1000 / duration));
    for (var j = 0; j < progressUpdaters.length; j++) progressUpdaters[j](fraction);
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

  var screen = cfg.screen;
  var background = hexColor(screen.background, screen.opacity);
  var trackColor = hexColor(screen.text, 0.2);
  var accentColor = screen.accent ? hexColor(screen.accent, 1) : $.NSColor.controlAccentColor;
  var appearance = $.NSAppearance.appearanceNamed(
    screen.dark ? "NSAppearanceNameDarkAqua" : "NSAppearanceNameAqua",
  );

  function addProgressBar(content, rect) {
    content.addSubview(makeRoundedBox(rect, trackColor));
    var fill = makeRoundedBox(rect, accentColor);
    content.addSubview(fill);
    progressUpdaters.push(function (fraction) {
      fill.setHidden(fraction <= 0);
      fill.setFrameSize($.NSMakeSize(Math.max(rect.size.height, rect.size.width * fraction), rect.size.height));
    });
  }

  function addProgressRing(content, rect) {
    var ring = $.NSImageView.alloc.initWithFrame(rect);
    content.addSubview(ring);
    progressUpdaters.push(function (fraction) {
      ring.setImage(drawRing(rect.size.width, fraction, trackColor, accentColor));
    });
  }

  function addButtons(content, centerX, y, height) {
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
      button.setFrame($.NSMakeRect(centerX - totalWidth / 2 + b * (buttonWidth + gap), y, buttonWidth, height));
      content.addSubview(button);
    }
  }

  function addItem(content, item, w, h) {
    var width = Math.min(item.width, w - 80);
    var y = h / 2 + item.y;
    var rect = $.NSMakeRect((w - width) / 2, y, width, item.height);
    var font;
    if (item.kind === "name") {
      font = makeFont(item.fontSize, FONT_WEIGHT_SEMIBOLD, screen.font, false);
      content.addSubview(makeLabel(item.text, rect, font, hexColor(screen.text, 0.95), false));
    } else if (item.kind === "message") {
      font = makeFont(item.fontSize, FONT_WEIGHT_REGULAR, screen.font, false);
      content.addSubview(makeLabel(item.text, rect, font, hexColor(screen.text, 0.7), true));
    } else if (item.kind === "countdown") {
      font = makeFont(item.fontSize, FONT_WEIGHT_LIGHT, screen.font, true);
      var countdown = makeLabel(formatClock(duration), rect, font, hexColor(screen.text, 1), false);
      content.addSubview(countdown);
      countdowns.push(countdown);
    } else if (item.kind === "bar") {
      addProgressBar(content, rect);
    } else if (item.kind === "ring") {
      addProgressRing(content, rect);
    } else if (item.kind === "buttons") {
      addButtons(content, w / 2, y, item.height);
    }
  }

  var screens = $.NSScreen.screens;
  var screenCount = screens.count;

  for (var i = 0; i < screenCount; i++) {
    var frame = screens.objectAtIndex(i).frame;
    var w = frame.size.width;
    var h = frame.size.height;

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
    win.setAppearance(appearance);
    win.setBackgroundColor(screen.backgroundEnd ? $.NSColor.clearColor : background);
    win.setCollectionBehavior(NS_COLLECTION_BEHAVIOR);
    win.setFrameDisplay(frame, true);

    var content = win.contentView;
    if (screen.backgroundEnd) {
      var gradient = $.NSImageView.alloc.initWithFrame($.NSMakeRect(0, 0, w, h));
      gradient.setImage(drawGradient(frame.size, background, hexColor(screen.backgroundEnd, screen.opacity)));
      content.addSubview(gradient);
    }
    for (var n = 0; n < screen.items.length; n++) addItem(content, screen.items[n], w, h);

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
