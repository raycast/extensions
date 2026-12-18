ObjC.import("Cocoa");
ObjC.import("WebKit");
ObjC.import("CoreGraphics");

function run(argv) {
  const dir = argv[0];
  const page = argv[1];
  const fm = $.NSFileManager.defaultManager;
  const pidFile = dir + "/host.pid";
  const playerFile = dir + "/player.json";
  const statusFile = dir + "/status.json";
  const pid = String($.NSProcessInfo.processInfo.processIdentifier);
  const read = (path) => {
    const s = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null);
    return s.isNil() ? "" : ObjC.unwrap(s);
  };
  const write = (path, text) => $(text).writeToFileAtomicallyEncodingError(path, true, $.NSUTF8StringEncoding, null);

  write(pidFile, pid);

  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  const config = $.WKWebViewConfiguration.alloc.init;
  config.mediaTypesRequiringUserActionForPlayback = 0;
  const rect = $.NSMakeRect(0, 0, 320, 200);
  const view = $.WKWebView.alloc.initWithFrameConfiguration(rect, config);
  const win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(rect, 0, 2, false);
  win.setContentView(view);
  win.setAlphaValue(0);
  win.setIgnoresMouseEvents(true);
  win.setCollectionBehavior(1 | 16 | 64);
  win.orderFrontRegardless;
  view.loadHTMLStringBaseURL($(read(page)), $.NSURL.URLWithString("https://localhost/"));

  const done = function () {};
  let seen = "";
  let asleep = null;
  let idle = 0;
  let loaded = false;
  let n = 0;
  let live = false;
  for (;;) {
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.1));
    n++;
    if (read(pidFile).trim() !== pid) break;
    if (!loaded) {
      if (view.loading) continue;
      loaded = true;
    }
    const raw = read(playerFile);
    if (!raw) break;
    const sleeping = !!$.CGDisplayIsAsleep($.CGMainDisplayID());
    if (raw !== seen || sleeping !== asleep) {
      seen = raw;
      asleep = sleeping;
      let p = null;
      try {
        p = JSON.parse(raw);
      } catch (e) {
        p = null;
      }
      if (p) {
        p.away = !!p.pauseAway && sleeping;
        idle = p.playing ? 0 : idle || n;
        live = !!p.playing && !p.away;
        view.evaluateJavaScriptCompletionHandler("window.__amb(" + JSON.stringify(p) + ");0", done);
      }
    }
    if (live || n % 10 === 0) view.evaluateJavaScriptCompletionHandler("window.__pump();0", done);
    if (idle && n - idle > 3000) break;
    if (n % 10 === 0)
      write(statusFile, JSON.stringify({ pid: Number(pid), at: Date.now(), page: ObjC.unwrap(view.title) || "" }));
  }
  if (read(pidFile).trim() === pid) fm.removeItemAtPathError(pidFile, null);
  fm.removeItemAtPathError(statusFile, null);
}
