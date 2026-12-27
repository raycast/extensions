/* global ObjC, $ */
ObjC.import("AppKit");
ObjC.import("CoreGraphics");

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- osascript entry point.
function run() {
  const raycast = $.NSRunningApplication.runningApplicationsWithBundleIdentifier("com.raycast.macos");
  const raycastPids = new Set();
  for (let i = 0; i < raycast.count; i++) {
    raycastPids.add(ObjC.unwrap(raycast.objectAtIndex(i).processIdentifier));
  }
  const raw = $.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, $.kCGNullWindowID);
  const windows = ObjC.deepUnwrap(ObjC.castRefToObject(raw));
  for (const window of windows) {
    if (window.kCGWindowLayer !== 0 || raycastPids.has(window.kCGWindowOwnerPID)) continue;
    const app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(window.kCGWindowOwnerPID);
    if (!app || app.isNil()) continue;
    const bundleId = ObjC.unwrap(app.bundleIdentifier);
    if (!bundleId) continue;
    return JSON.stringify({
      name: ObjC.unwrap(app.localizedName) || ObjC.unwrap(window.kCGWindowOwnerName),
      localizedName: ObjC.unwrap(app.localizedName) || undefined,
      bundleId,
      path: ObjC.unwrap(app.bundleURL.path),
    });
  }
  return "";
}
