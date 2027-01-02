// ego lite only exposes the foreground Space to Apple Events. Its native
// Space picker is an AXScrollArea with one labelled card per Space. Look
// only in native groups, never inside web content or at screen coordinates.
export const egoSpaceFocus = String.raw`
function readAX(node, key) {
  var ref = Ref();
  if (!node || $.AXUIElementCopyAttributeValue(node, $(key), ref) !== 0) return;
  return ObjC.unwrap(ObjC.castRefToObject(ref[0]));
}

function children(node) {
  return readAX(node, "AXChildren") || [];
}

function role(node) {
  return readAX(node, "AXRole");
}

function cardLabels(node, depth, labels) {
  if (depth > 4) return;
  if (role(node) === "AXStaticText") labels.push(readAX(node, "AXValue"));
  else if (role(node) === "AXGroup")
    children(node).forEach(function(child) { cardLabels(child, depth + 1, labels); });
}

// The empty "new Space" tile shares the same button title with occupied
// cards. Require a separate caption and profile on the very same card.
function scanGrid(node, depth, target, results) {
  if (depth > 5) return;
  var parts = children(node);
  if (parts.length >= 2 && role(parts[0]) === "AXButton" && role(parts[1]) === "AXGroup") {
    var labels = [];
    cardLabels(parts[1], 0, labels);
    if (labels.length === 2 && labels[0] === target.label && labels[1] === target.profile)
      results.push(parts[0]);
    return;
  }
  for (var i = 0; i < parts.length; i++) {
    if (role(parts[i]) === "AXGroup") scanGrid(parts[i], depth + 1, target, results);
  }
}

function findSpaceCards(node, depth, target, results) {
  if (depth > 9) return;
  var nodes = children(node);
  for (var i = 0; i < nodes.length; i++) {
    var kind = role(nodes[i]);
    if (kind === "AXScrollArea") scanGrid(nodes[i], 0, target, results);
    else if (kind === "AXGroup") findSpaceCards(nodes[i], depth + 1, target, results);
  }
}

function revealEgoSpace(ego, bundle, target) {
  ObjC.import("AppKit");
  ObjC.import("ApplicationServices");
  if (!$.AXIsProcessTrusted()) throw new Error("EGO_ACCESSIBILITY_REQUIRED");
  var apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundle);
  if (Number(apps.count) !== 1) throw new Error("EGO_SPACE_UNAVAILABLE");
  var app = $.AXUIElementCreateApplication(apps.objectAtIndex(0).processIdentifier);
  ego.activate();
  var cards = [];
  var windows = readAX(app, "AXWindows") || [];
  for (var i = 0; i < windows.length; i++) {
    if (readAX(windows[i], "AXSubrole") === "AXStandardWindow")
      findSpaceCards(windows[i], 0, target, cards);
  }
  if (cards.length !== 1 || !readAX(cards[0], "AXEnabled"))
    throw new Error("EGO_SPACE_UNAVAILABLE");
  if ($.AXUIElementPerformAction(cards[0], $("AXPress")) !== 0)
    throw new Error("EGO_SPACE_UNAVAILABLE");

  // Wait for the exact window. A successful AXPress alone proves nothing.
  for (var attempt = 0; attempt < 40; attempt++) {
    var front = ego.windows()[0];
    if (front && String(front.id()) === target.windowId) return;
    delay(0.05);
  }
  throw new Error("EGO_SPACE_NOT_FOCUSED");
}
`;
