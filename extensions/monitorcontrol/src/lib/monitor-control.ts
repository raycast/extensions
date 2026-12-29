import { execFile } from "node:child_process";
import { mkdir, open } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { environment } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

import {
  isAtLimit,
  MEDIA_KEYS,
  parsePressResult,
  parseStateResult,
  type ControlStateData,
  type FailureCode,
  type MediaKeyKind,
  type MediaKeyName,
  type PressResult,
  type StateResult,
} from "./media-keys";

export const MONITOR_CONTROL_BUNDLE_ID = "app.monitorcontrol.MonitorControl";

export const MONITOR_CONTROL_DOWNLOAD_URL = "https://github.com/MonitorControl/MonitorControl/releases/latest";

const LAUNCH_SETTLE_TIME_MS = 2500;

/**
 * Queries MonitorControl or sends standard media key events through macOS so MonitorControl can pick them up.
 * The request is passed as JSON so JXA can report preflight problems as data instead of throwing errors.
 */
const BRIDGE_SCRIPT = `
ObjC.import("AppKit");
ObjC.import("CoreGraphics");
ObjC.import("ApplicationServices");

function run(argv) {
  // Raycast can launch several command processes. Lock before the first read,
  // through final confirmation. macOS also releases the lock on process exit.
  ObjC.bindFunction("flock", ["int", ["int", "int"]]);
  var lock = $.NSFileHandle.fileHandleForReadingAtPath($(argv[1]));
  if (!lock || lock.isNil()) return JSON.stringify({ status: "busy" });
  try {
    var request = JSON.parse(argv[0]);
    var mode = request.action === "state" ? 1 : 2; // LOCK_SH for reads, LOCK_EX for adjustments
    if ($.flock(lock.fileDescriptor, mode | 4) !== 0) return JSON.stringify({ status: "busy" }); // LOCK_NB
    return handleRequest(request);
  } finally {
    lock.closeFile;
  }
}

function handleRequest(request) {
  var bundleId = "app.monitorcontrol.MonitorControl";
  var action = request.action === "state" ? "state" : "press";
  var kind = request.kind === "brightness" ? "brightness" : "volume";

  function fail(status) {
    return JSON.stringify({ status: status });
  }

  var workspace = $.NSWorkspace.sharedWorkspace;
  var appUrl = workspace.URLForApplicationWithBundleIdentifier(bundleId);
  if (!appUrl || appUrl.isNil()) return fail("not-installed");

  var running = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundleId);
  if (Number(running.count) === 0) return fail("not-running");

  function readPrefs() {
    var domain = $.NSUserDefaults.standardUserDefaults.persistentDomainForName(bundleId);
    return domain && !domain.isNil() ? domain : null;
  }

  function prefNumber(domain, key, fallback) {
    if (!domain) return fallback;
    var value = domain.objectForKey(key);
    if (!value || value.isNil()) return fallback;
    var number = Number(ObjC.unwrap(value));
    return isNaN(number) ? fallback : number;
  }

  var prefs = readPrefs();
  var modeKey = kind === "brightness" ? "keyboardBrightness" : "keyboardVolume";
  var mode = prefNumber(prefs, modeKey, 0);
  var mediaKeysEnabled = mode === 0 || mode === 2;
  var fineKey = kind === "brightness" ? "useFineScaleBrightness" : "useFineScaleVolume";
  var fine = prefNumber(prefs, fineKey, 0) !== 0;
  var step = fine ? 0.01 : 1 / 16;

  function resolveTarget(domain) {
    try {
      var mouse = $.NSEvent.mouseLocation;
      var screens = $.NSScreen.screens;
      var selection = prefNumber(domain, kind === "brightness" ? "multiKeyboardBrightness" : "multiKeyboardVolume", 0);
      var count = Number(screens.count);
      // Multi-display groups and focus are ambiguous across processes.
      if (selection !== 0 && (count !== 1 || (selection !== 1 && selection !== 2))) return null;
      for (var i = 0; i < Number(screens.count); i++) {
        var screen = screens.objectAtIndex(i);
        var frame = screen.frame;
        var inside =
          mouse.x >= frame.origin.x &&
          mouse.x < frame.origin.x + frame.size.width &&
          mouse.y >= frame.origin.y &&
          mouse.y < frame.origin.y + frame.size.height;
        if (inside || count === 1) {
          var id = Number(ObjC.unwrap(screen.deviceDescription.objectForKey("NSScreenNumber")));
          if (!id || $.CGDisplayIsBuiltin(id) || $.CGDisplayIsInMirrorSet(id) || $.CGDisplayIsInHWMirrorSet(id)) return null;
          var name = ObjC.unwrap(screen.localizedName);
          if (kind === "volume") {
            for (var j = 0; j < count; j++) {
              if (j !== i && ObjC.unwrap(screens.objectAtIndex(j).localizedName) === name) return null;
            }
          }
          return {
            id: id,
            name: name,
            suffix: String($.CGDisplayVendorNumber(id)) + $.CGDisplayModelNumber(id) + "@" + id + ")"
          };
        }
      }
    } catch (e) {}
    return null;
  }

  var targetDisplay = resolveTarget(prefs);
  if (!targetDisplay || (request.displayId && targetDisplay.id !== request.displayId)) return fail("unsafe-target");

  // Read only the default output, its transport and name. JXA has no bridge for
  // AudioObjectPropertyAddress (three UInt32 fields: selector, scope, element).
  function uint32(data) {
    var p = data.mutableBytes;
    return (p[0] | p[1] << 8 | p[2] << 16 | p[3] << 24) >>> 0;
  }

  function audioProperty(device, selector) {
    var address = $.NSMutableData.dataWithLength(12);
    var bytes = address.mutableBytes;
    for (var j = 0; j < 4; j++) {
      bytes[j] = selector.charCodeAt(3 - j);
      bytes[j + 4] = "glob".charCodeAt(3 - j);
    }
    var size = $.NSMutableData.dataWithLength(4);
    var capacity = selector === "name" ? 256 : 4;
    var result = $.NSMutableData.dataWithLength(capacity);
    size.mutableBytes[0] = capacity & 255;
    size.mutableBytes[1] = capacity >> 8;
    var status = $.AudioObjectGetPropertyData(device, address.mutableBytes, 0, null, size.mutableBytes, result.mutableBytes);
    var length = uint32(size);
    if (status !== 0 || !length || length > capacity) return null;
    if (selector !== "name") return length === 4 ? uint32(result) : null;
    if (result.mutableBytes[length - 1] !== 0) return null;
    result.length = length - 1;
    return ObjC.unwrap($.NSString.alloc.initWithDataEncoding(result, $.NSUTF8StringEncoding));
  }

  var outputId = null;
  if (kind === "volume") {
    try {
      $.NSBundle.bundleWithPath("/System/Library/Frameworks/CoreAudio.framework").load;
      ObjC.bindFunction("AudioObjectGetPropertyData", ["int", ["unsigned int", "void *", "unsigned int", "void *", "void *", "void *"]]);
      outputId = audioProperty(1, "dOut");
      if (!outputId) return fail("audio-output");
      var transport = audioProperty(outputId, "tran");
      // Core Audio transport codes: 'hdmi' and 'dprt'.
      if ((transport !== 0x68646d69 && transport !== 0x64707274) ||
          !targetDisplay.name || audioProperty(outputId, "name") !== targetDisplay.name) return fail("audio-output");
    } catch (e) {
      return fail("audio-output");
    }
  }
  var valuePrefix = kind === "brightness" ? "value16" : "value98";
  var suffix = targetDisplay.suffix;
  if (!prefs) return fail("unsafe-target");
  var keys = prefs.allKeys;
  var displayKey = null;
  for (var i = 0; i < Number(keys.count); i++) {
    var key = ObjC.unwrap(keys.objectAtIndex(i));
    if (key.indexOf(valuePrefix + "(") !== 0 || key.slice(-suffix.length) !== suffix) continue;
    if (displayKey !== null) return fail("unsafe-target");
    displayKey = key.slice(valuePrefix.length);
  }
  if (!displayKey || prefNumber(prefs, "isDisabled" + displayKey, 0) ||
      prefNumber(prefs, "unavailableDDC" + valuePrefix.slice(5) + displayKey, 0)) return fail("unsafe-target");
  function currentValue() {
    var level = prefNumber(readPrefs(), valuePrefix + displayKey, null);
    return level !== null && level >= 0 && level <= 1 ? level : null;
  }
  var beforeValue = currentValue();
  if (beforeValue === null) return fail("unsafe-target");

  if (action === "state") {
    return JSON.stringify({
      status: "ok",
      value: beforeValue,
      displayId: targetDisplay.id,
      step: step,
      fine: fine,
      displayName: targetDisplay ? targetDisplay.name : null,
      mediaKeysEnabled: mediaKeysEnabled,
      accessibility: $.AXIsProcessTrusted()
    });
  }

  if (!mediaKeysEnabled) return fail("media-keys-disabled");
  if (!$.AXIsProcessTrusted()) return fail("no-accessibility");

  var keyType = Number(request.keyType);
  var presses = Math.max(1, Math.min(100, Math.round(Number(request.presses) || 1)));

  var mute = keyType === 7;
  var increase = keyType === 0 || keyType === 2;
  var beforeMute = prefNumber(prefs, "value141" + displayKey, 2);
  if (mute) presses = 1;
  var position = $.NSMakePoint(0, 0);

  function post(isDown) {
    var flags = isDown ? 0xa00 : 0xb00;
    // Option + Shift inverts MonitorControl's current fine-scale preference.
    if (!mute && request.fine !== undefined && request.fine !== fine) flags |= 0xa0000;
    var data1 = (keyType << 16) | ((isDown ? 0xa : 0xb) << 8);
    var event = $.NSEvent.otherEventWithTypeLocationModifierFlagsTimestampWindowNumberContextSubtypeData1Data2(
      14,
      position,
      flags,
      0,
      0,
      0,
      8,
      data1,
      -1
    );
    // JXA's property bridge returns an unusable reference for NSEvent.CGEvent, so call the selector directly.
    $.CGEventPost(0, event.performSelector("CGEvent"));
  }

  var level = beforeValue;
  var sent = 0;
  var changed = false;
  for (var press = 0; press < presses; press++) {
    if (!mute && (increase ? level >= 1 : level <= 0)) break;
    var latest = readPrefs();
    if (!latest) return fail("unsafe-target");
    var active = resolveTarget(latest);
    if (!active || active.suffix !== suffix || active.name !== targetDisplay.name || running.objectAtIndex(0).terminated ||
        prefNumber(latest, modeKey, 0) !== mode ||
        (prefNumber(latest, fineKey, 0) !== 0) !== fine) return fail("unsafe-target");
    if (kind === "volume" && audioProperty(1, "dOut") !== outputId) return fail("audio-output");
    post(true);
    // Brightness acts on key-down. Release immediately so MonitorControl can
    // coalesce DDC writes. Volume keeps its original key-up and feedback timing.
    if (kind === "volume") $.NSThread.sleepForTimeInterval(0.03);
    post(false);
    sent++;
    // Observe only. Never replay a key when confirmation is delayed.
    var confirmed = false;
    var deadline = Date.now() + 500;
    var delay = kind === "brightness" ? 0 : 0.05;
    do {
      if (delay) $.NSThread.sleepForTimeInterval(delay);
      delay = Math.min(0.05, delay ? delay * 2 : 0.001);
      var next = currentValue();
      if (next === null) return fail("unsafe-target");
      confirmed = mute ? prefNumber(readPrefs(), "value141" + displayKey, null) === (beforeMute === 1 ? 2 : 1)
                       : (increase ? next > level : next < level);
      if (confirmed) {
        if (request.fine && Math.abs(next - level) > 0.011) return fail("no-response");
        level = next;
        break;
      }
    } while (Date.now() < deadline);
    if (!confirmed) return fail("no-response");
    changed = true;
  }

  return JSON.stringify({
    status: "sent",
    changed: changed,
    presses: sent,
    beforeValue: beforeValue,
    value: currentValue()
  });
}
`;

/**
 * Asks macOS to show its Accessibility permission prompt. Called through AppleScriptObjC because the JXA
 * bridge crashes when a bridged NSDictionary is passed to AXIsProcessTrustedWithOptions.
 */
const ACCESSIBILITY_PROMPT_SCRIPT = `
use framework "Foundation"
use framework "ApplicationServices"
set options to current application's NSDictionary's dictionaryWithObject:true forKey:"AXTrustedCheckOptionPrompt"
current application's AXIsProcessTrustedWithOptions(options)
`;

export class MonitorControlError extends Error {
  readonly code: FailureCode;
  readonly kind: MediaKeyKind;

  constructor(code: FailureCode, kind: MediaKeyKind) {
    super(`MonitorControl could not process the ${kind} key (${code}).`);
    this.name = "MonitorControlError";
    this.code = code;
    this.kind = kind;
  }
}

export interface PressOutcome {
  changed: boolean;
  presses: number;
  beforeValue: number | null;
  value: number | null;
}

export interface PressOptions {
  displayId?: number;
  presses?: number;
  fine?: boolean;
}

let accessibilityPromptRequested = false;

function exec(command: string, args: string[], timeout: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout, encoding: "utf8" }, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(stdout);
    });
  });
}

async function promptForAccessibility(): Promise<void> {
  if (accessibilityPromptRequested) {
    return;
  }
  accessibilityPromptRequested = true;
  try {
    await runAppleScript(ACCESSIBILITY_PROMPT_SCRIPT, { timeout: 5000 });
  } catch {
    // The system prompt is best effort; the failure toast still explains how to grant access.
    console.error("Failed to request Accessibility permission prompt");
  }
}

async function runBridge(payload: string, timeout: number): Promise<string> {
  const lockPath = join(environment.supportPath, "media-keys.lock");
  await mkdir(environment.supportPath, { recursive: true });
  // Never replace or unlink the file: every command must lock the same inode.
  const file = await open(lockPath, "a", 0o600);
  await file.close();
  return runAppleScript(BRIDGE_SCRIPT, [payload, lockPath], { language: "JavaScript", timeout });
}

async function runPressBridge(request: PressOptions & { keyType: number; kind: MediaKeyKind }): Promise<PressResult> {
  const payload = JSON.stringify({ action: "press", ...request });
  const stdout = await runBridge(payload, 12000);
  return parsePressResult(stdout);
}

async function runStateBridge(kind: MediaKeyKind): Promise<StateResult> {
  const payload = JSON.stringify({ action: "state", kind });
  const stdout = await runBridge(payload, 8000);
  return parseStateResult(stdout);
}

async function isMonitorControlRunning(): Promise<boolean> {
  try {
    await exec("/usr/bin/pgrep", ["-x", "MonitorControl"], 2000);
    return true;
  } catch (error) {
    if ((error as { code?: number | string | null }).code === 1) {
      return false;
    }
    throw error;
  }
}

async function launchMonitorControl(): Promise<boolean> {
  try {
    await exec("/usr/bin/open", ["-g", "-b", MONITOR_CONTROL_BUNDLE_ID], 5000);
  } catch {
    return false;
  }

  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    if (await isMonitorControlRunning()) {
      return true;
    }
    await sleep(150);
  }
  return false;
}

/** Opens MonitorControl in front so its menu bar controls and settings are reachable. */
export async function openMonitorControl(): Promise<void> {
  await exec("/usr/bin/open", ["-b", MONITOR_CONTROL_BUNDLE_ID], 5000);
}

export async function getControlState(kind: MediaKeyKind): Promise<ControlStateData> {
  let result = await runStateBridge(kind);
  if (result.status === "not-running") {
    const launched = await launchMonitorControl();
    if (!launched) {
      throw new MonitorControlError("not-running", kind);
    }
    // Give MonitorControl time to configure displays and write its per-display values.
    await sleep(LAUNCH_SETTLE_TIME_MS);
    result = await runStateBridge(kind);
  }

  if (result.status !== "ok") {
    throw new MonitorControlError(result.status, kind);
  }
  if (!result.accessibility) {
    await promptForAccessibility();
  }

  return {
    displayId: result.displayId,
    value: result.value,
    step: result.step,
    fine: result.fine,
    displayName: result.displayName,
    mediaKeysEnabled: result.mediaKeysEnabled,
    accessibility: result.accessibility,
  };
}

export async function sendMediaKey(name: MediaKeyName, options: PressOptions = {}): Promise<PressOutcome> {
  const { keyType, kind } = MEDIA_KEYS[name];
  const request = {
    keyType,
    kind,
    displayId: options.displayId,
    presses: options.presses,
    fine: options.fine,
  };
  let result = await runPressBridge(request);

  if (result.status === "not-running" && !options.displayId) {
    const launched = await launchMonitorControl();
    if (!launched) {
      throw new MonitorControlError("not-running", kind);
    }

    // "not-running" is returned before any key is posted.
    await sleep(LAUNCH_SETTLE_TIME_MS);
    result = await runPressBridge(request);
  }

  if (result.status === "no-accessibility") {
    await promptForAccessibility();
    throw new MonitorControlError("no-accessibility", kind);
  }
  if (result.status !== "sent") {
    throw new MonitorControlError(result.status, kind);
  }
  if (!result.changed && !isAtLimit(name, result.beforeValue)) {
    throw new MonitorControlError("no-response", kind);
  }

  return {
    changed: result.changed,
    presses: result.presses,
    beforeValue: result.beforeValue,
    value: result.value,
  };
}
