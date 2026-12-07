// Shows text in large type over the screen, similar to Alfred's "Large Type".
//
// macOS only. Run with JavaScript for Automation (JXA):
//   osascript -l JavaScript large-type.js "Text to show"
//
// The panel is centred on the screen under the mouse pointer, and the text is made as
// large as it can be while still fitting. Text too long to fit even at the smallest size
// scrolls instead. Pressing any key, clicking or switching to another app closes it.

ObjC.import("Cocoa");

const MAX_FONT_SIZE = 160;
const MIN_FONT_SIZE = 12;
// Space between the panel and the edges of the screen
const SCREEN_MARGIN = 20;
// Space between the text and the edges of the panel
const PANEL_PADDING = 40;
const CORNER_RADIUS = 24;
// NSTextField insets its text by a couple of points, so leave a little extra room
const TEXT_FIELD_SLACK = 8;

const NSStringDrawingUsesLineFragmentOrigin = 1 << 0;
const NSWindowStyleMaskBorderless = 0;
const NSWindowStyleMaskNonactivatingPanel = 1 << 7;
const NSBackingStoreBuffered = 2;
const NSApplicationActivationPolicyAccessory = 1;
// Left-aligned, or right-aligned for right-to-left languages
const NSTextAlignmentNatural = 4;
const NSLineBreakByWordWrapping = 0;
const NSBoxCustom = 4;
const NSNoBorder = 0;
const NSControlSizeRegular = 0;
const NSScrollerKnobStyleLight = 2;
const NSEventMaskLeftMouseDown = 1 << 1;
const NSEventMaskRightMouseDown = 1 << 3;
// Above normal windows and the menu bar
const NSPopUpMenuWindowLevel = 101;
const NSWindowCollectionBehaviorCanJoinAllSpaces = 1 << 0;
const NSWindowCollectionBehaviorFullScreenAuxiliary = 1 << 8;

function close() {
  $.NSApp.terminate($());
}

// A non-activating panel can take key presses without activating this app (macOS won't
// let a background process steal focus), the same way Spotlight's window does. A borderless
// window can't become the key window by default, so allow it.
ObjC.registerSubclass({
  name: "LargeTypePanel",
  superclass: "NSPanel",
  methods: {
    canBecomeKeyWindow: { types: ["bool", []], implementation: () => true },
    "keyDown:": { types: ["void", ["id"]], implementation: close },
    "mouseDown:": { types: ["void", ["id"]], implementation: close },
    "rightMouseDown:": { types: ["void", ["id"]], implementation: close },
  },
});

// Close when another window takes the focus
ObjC.registerSubclass({
  name: "LargeTypePanelDelegate",
  superclass: "NSObject",
  protocols: ["NSWindowDelegate"],
  methods: {
    "windowDidResignKey:": { types: ["void", ["id"]], implementation: close },
  },
});

function screenUnderMouse() {
  const mouse = $.NSEvent.mouseLocation;
  const screens = $.NSScreen.screens;
  for (let i = 0; i < screens.count; i++) {
    const screen = screens.objectAtIndex(i);
    if ($.NSPointInRect(mouse, screen.frame)) {
      return screen;
    }
  }
  return $.NSScreen.mainScreen;
}

function textAttributes(fontSize) {
  const paragraphStyle = $.NSMutableParagraphStyle.alloc.init;
  paragraphStyle.alignment = NSTextAlignmentNatural;
  paragraphStyle.lineBreakMode = NSLineBreakByWordWrapping;
  return $.NSDictionary.dictionaryWithObjectsForKeys(
    $([font(fontSize), paragraphStyle]),
    $([$.NSFontAttributeName, $.NSParagraphStyleAttributeName]),
  );
}

function font(size) {
  return $.NSFont.systemFontOfSize(size);
}

function measure(text, fontSize, maxWidth) {
  const rect = $(text).boundingRectWithSizeOptionsAttributesContext(
    $.NSMakeSize(maxWidth, Number.MAX_VALUE),
    NSStringDrawingUsesLineFragmentOrigin,
    textAttributes(fontSize),
    $(),
  );
  return { width: Math.ceil(rect.size.width), height: Math.ceil(rect.size.height) };
}

// Finds the largest font size at which the text fits in the given space, or the smallest
// size if it doesn't fit at all.
function fitText(text, maxWidth, maxHeight) {
  const fits = (fontSize) => measure(text, fontSize, maxWidth).height <= maxHeight;
  if (!fits(MIN_FONT_SIZE)) {
    return { fontSize: MIN_FONT_SIZE, size: measure(text, MIN_FONT_SIZE, maxWidth), fits: false };
  }
  let low = MIN_FONT_SIZE;
  let high = MAX_FONT_SIZE;
  if (fits(high)) {
    low = high;
  }
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (fits(mid)) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return { fontSize: low, size: measure(text, low, maxWidth), fits: true };
}

function run(argv) {
  const text = (argv[0] || "").trim();
  if (!text) {
    return;
  }

  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy(NSApplicationActivationPolicyAccessory);

  const screenFrame = screenUnderMouse().visibleFrame;
  const maxTextWidth = screenFrame.size.width - 2 * (SCREEN_MARGIN + PANEL_PADDING) - TEXT_FIELD_SLACK;
  const maxTextHeight = screenFrame.size.height - 2 * (SCREEN_MARGIN + PANEL_PADDING);
  let { fontSize, size, fits } = fitText(text, maxTextWidth, maxTextHeight);
  // Text that doesn't fit scrolls, so leave room for the scroller (zero for overlay scrollers)
  const scrollerWidth = fits
    ? 0
    : $.NSScroller.scrollerWidthForControlSizeScrollerStyle(NSControlSizeRegular, $.NSScroller.preferredScrollerStyle);
  if (scrollerWidth > 0) {
    size = measure(text, fontSize, maxTextWidth - scrollerWidth);
  }

  const fieldWidth = size.width + TEXT_FIELD_SLACK;
  const textHeight = Math.min(size.height, maxTextHeight);
  const panelWidth = fieldWidth + scrollerWidth + 2 * PANEL_PADDING;
  const panelHeight = textHeight + 2 * PANEL_PADDING;
  const panelFrame = $.NSMakeRect(
    screenFrame.origin.x + (screenFrame.size.width - panelWidth) / 2,
    screenFrame.origin.y + (screenFrame.size.height - panelHeight) / 2,
    panelWidth,
    panelHeight,
  );

  const window = $.LargeTypePanel.alloc.initWithContentRectStyleMaskBackingDefer(
    panelFrame,
    NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel,
    NSBackingStoreBuffered,
    false,
  );
  const delegate = $.LargeTypePanelDelegate.alloc.init;
  window.delegate = delegate;
  window.opaque = false;
  window.backgroundColor = $.NSColor.clearColor;
  window.hasShadow = true;
  window.level = NSPopUpMenuWindowLevel;
  window.collectionBehavior =
    NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;

  // A custom NSBox draws the rounded background (setting a CALayer's CGColor hangs the JXA bridge)
  const content = $.NSBox.alloc.initWithFrame(window.contentView.frame);
  content.boxType = NSBoxCustom;
  content.borderWidth = 0;
  content.cornerRadius = CORNER_RADIUS;
  content.fillColor = $.NSColor.colorWithWhiteAlpha(0, 0.8);
  content.contentViewMargins = $.NSMakeSize(0, 0);
  window.contentView = content;

  const field = $.NSTextField.wrappingLabelWithString($(text));
  field.font = font(fontSize);
  field.textColor = $.NSColor.whiteColor;
  field.alignment = NSTextAlignmentNatural;
  field.selectable = false;
  let scrollView;
  if (fits) {
    field.frame = $.NSMakeRect(PANEL_PADDING, PANEL_PADDING, fieldWidth, size.height);
    content.addSubview(field);
  } else {
    field.frame = $.NSMakeRect(0, 0, fieldWidth, size.height);
    scrollView = $.NSScrollView.alloc.initWithFrame(
      $.NSMakeRect(PANEL_PADDING, PANEL_PADDING, fieldWidth + scrollerWidth, textHeight),
    );
    scrollView.hasVerticalScroller = true;
    scrollView.borderType = NSNoBorder;
    scrollView.drawsBackground = false;
    scrollView.contentView.drawsBackground = false;
    // Light, so it shows up on the dark background
    scrollView.scrollerKnobStyle = NSScrollerKnobStyleLight;
    scrollView.documentView = field;
    // The document view isn't flipped, so start scrolled to the top of the text
    scrollView.contentView.scrollToPoint($.NSMakePoint(0, size.height - textHeight));
    scrollView.reflectScrolledClipView(scrollView.contentView);
    content.addSubview(scrollView);
  }

  // Close when clicking anywhere else, even if the window never became active
  $.NSEvent.addGlobalMonitorForEventsMatchingMaskHandler(NSEventMaskLeftMouseDown | NSEventMaskRightMouseDown, close);

  window.makeKeyAndOrderFront($());
  // Show that the text scrolls, since overlay scrollers are hidden until used
  if (scrollView) {
    scrollView.flashScrollers;
  }
  app.run;
}
