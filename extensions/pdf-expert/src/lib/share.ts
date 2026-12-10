import { execFile, spawn } from "child_process";
import { existsSync, mkdirSync } from "fs";

export const AIRDROP_SERVICE_ID = "com.apple.share.AirDrop.send";

export interface SharingService {
  id: string;
  title: string;
  /** PNG of the icon macOS shows for the service in its Share menu. */
  iconPath?: string;
}

const LIST_SCRIPT = String.raw`
ObjC.import('Cocoa');

// Writes the service's icon to <iconDir>/<id>.png (once) and returns the path.
function exportIcon(service, id, iconDir) {
  var path = iconDir + '/' + id.replace(/[^A-Za-z0-9._-]/g, '_') + '.png';
  if ($.NSFileManager.defaultManager.fileExistsAtPath(path)) return path;
  var image = service.image;
  if (image.isNil()) return null;
  var tiff = image.TIFFRepresentation;
  if (tiff.isNil()) return null;
  var bitmap = $.NSBitmapImageRep.imageRepWithData(tiff);
  if (bitmap.isNil()) return null;
  var png = bitmap.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $());
  return !png.isNil() && png.writeToFileAtomically(path, true) ? path : null;
}

function run(argv) {
  var iconDir = argv[1] || null;
  var items = $.NSMutableArray.alloc.init;
  items.addObject($.NSURL.fileURLWithPath(argv[0]));
  var services = $.NSSharingService.sharingServicesForItems(items);
  var out = [];
  for (var i = 0; i < services.count; i++) {
    var service = services.objectAtIndex(i);
    var name = service.valueForKey('name');
    var id = name.isNil() ? null : ObjC.unwrap(name);
    out.push({
      id: id,
      title: ObjC.unwrap(service.title),
      iconPath: id && iconDir ? exportIcon(service, id, iconDir) : null
    });
  }
  return JSON.stringify(out);
}
`;

// Runs the share sheet in its own Cocoa run loop. It prints "started" once the
// service has been handed the file, then stays alive until the person finishes
// or cancels, so the sheet outlives the Raycast command that launched it.
const SHARE_SCRIPT = String.raw`
ObjC.import('Cocoa');

// NSApp.stop: only takes effect after the next event, so post a dummy one.
function stopApp() {
  $.NSApp.stop(null);
  var event = $.NSEvent.otherEventWithTypeLocationModifierFlagsTimestampWindowNumberContextSubtypeData1Data2(
    14, $.NSMakePoint(0, 0), 0, 0, 0, null, 0, 0, 0
  );
  $.NSApp.postEventAtStart(event, true);
}

if (!$.PEShareDelegate) {
  ObjC.registerSubclass({
    name: 'PEShareDelegate',
    superclass: 'NSObject',
    properties: { sourceWindow: 'id' },
    methods: {
      'sharingService:didShareItems:': {
        types: ['void', ['id', 'id']],
        implementation: function () { stopApp(); }
      },
      'sharingService:didFailToShareItems:error:': {
        types: ['void', ['id', 'id', 'id']],
        implementation: function () { stopApp(); }
      },
      'sharingService:sourceWindowForShareItems:sharingContentScope:': {
        types: ['id', ['id', 'id', 'long long']],
        implementation: function () { return this.sourceWindow; }
      }
    }
  });
}

function findService(items, serviceId) {
  var services = $.NSSharingService.sharingServicesForItems(items);
  for (var i = 0; i < services.count; i++) {
    var service = services.objectAtIndex(i);
    var name = service.valueForKey('name');
    if (!name.isNil() && ObjC.unwrap(name) === serviceId) return service;
  }
  return null;
}

function run(argv) {
  var path = argv[0], serviceId = argv[1];
  var items = $.NSMutableArray.alloc.init;
  items.addObject($.NSURL.fileURLWithPath(path));

  var service = findService(items, serviceId);
  if (!service) throw new Error('Sharing service is not available: ' + serviceId);
  if (!service.canPerformWithItems(items)) throw new Error('This file cannot be shared with ' + ObjC.unwrap(service.title));

  var app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  // -[NSApplication activate] was added in macOS 14; fall back on older systems.
  if (app.respondsToSelector('activate')) {
    app.activate;
  } else {
    app.activateIgnoringOtherApps(true);
  }

  // Anchor window: keeps the sheet centered and gives the service a source window.
  var window = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(0, 0, 1, 1), 0, 2, false);
  window.center;
  window.level = 101;
  window.makeKeyAndOrderFront(null);

  var delegate = $.PEShareDelegate.alloc.init;
  delegate.sourceWindow = window;
  service.delegate = delegate;

  // Safety cap: quit after 5 minutes if the delegate never fires.
  $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(300, $.NSApp, 'stop:', null, false);

  service.performWithItems(items);
  $.NSFileHandle.fileHandleWithStandardOutput.writeData($('started\n').dataUsingEncoding($.NSUTF8StringEncoding));
  app.run;
  return 'done';
}
`;

const START_TIMEOUT_MS = 15000;

export function parseSharingServices(json: string): SharingService[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const services: SharingService[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const { id, title, iconPath } = entry as {
      id?: unknown;
      title?: unknown;
      iconPath?: unknown;
    };
    if (typeof id !== "string" || typeof title !== "string") continue;
    if (id.length === 0 || title.length === 0 || seen.has(id)) continue;
    seen.add(id);
    services.push(
      typeof iconPath === "string" && iconPath.length > 0
        ? { id, title, iconPath }
        : { id, title },
    );
  }
  return services;
}

/** AirDrop first, everything else in the order macOS reports it. */
export function sortSharingServices(
  services: SharingService[],
): SharingService[] {
  const airDrop = services.filter((s) => s.id === AIRDROP_SERVICE_ID);
  const others = services.filter((s) => s.id !== AIRDROP_SERVICE_ID);
  return [...airDrop, ...others];
}

/** osascript reports thrown errors as "execution error: Error: Error: message (-2700)". */
function scriptErrorMessage(stderr: string, fallback: string): string {
  const lines = stderr
    .split("\n")
    .filter((line) => line.includes("execution error"));
  const match = lines
    .pop()
    ?.match(/execution error: (?:Error: )*(.*?)(?: \(-?\d+\))?$/);
  return match?.[1] || stderr.trim() || fallback;
}

/**
 * The share destinations macOS offers for this file (same list as the system
 * Share menu). With an icon directory, each service's icon is saved there as PNG.
 */
export function listSharingServices(
  filePath: string,
  iconDir?: string,
): Promise<SharingService[]> {
  if (iconDir) mkdirSync(iconDir, { recursive: true });
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/osascript",
      [
        "-l",
        "JavaScript",
        "-e",
        LIST_SCRIPT,
        "--",
        filePath,
        ...(iconDir ? [iconDir] : []),
      ],
      { timeout: START_TIMEOUT_MS },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(scriptErrorMessage(String(stderr), error.message)));
          return;
        }
        resolve(sortSharingServices(parseSharingServices(String(stdout))));
      },
    );
  });
}

/**
 * Opens the share sheet of one sharing service for the file. Resolves as soon as
 * the sheet is up; the helper process keeps running on its own until it closes.
 */
export function shareFile(filePath: string, serviceId: string): Promise<void> {
  if (!existsSync(filePath)) {
    return Promise.reject(new Error(`File not found: ${filePath}`));
  }

  return new Promise((resolve, reject) => {
    const child = spawn(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", SHARE_SCRIPT, "--", filePath, serviceId],
      {
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    let settled = false;
    let stderr = "";

    const release = () => {
      clearTimeout(timer);
      child.stdout.destroy();
      child.stderr.destroy();
      child.unref();
    };
    const succeed = () => {
      if (settled) return;
      settled = true;
      release();
      resolve();
    };
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      release();
      reject(new Error(message));
    };

    const timer = setTimeout(() => {
      child.kill();
      fail("The share sheet did not open in time");
    }, START_TIMEOUT_MS);

    child.stdout.on("data", (chunk) => {
      if (String(chunk).includes("started")) succeed();
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (error) => fail(error.message));
    child.on("close", (code) => {
      if (code === 0) succeed();
      else
        fail(scriptErrorMessage(stderr, `Sharing failed (exit code ${code})`));
    });
  });
}
