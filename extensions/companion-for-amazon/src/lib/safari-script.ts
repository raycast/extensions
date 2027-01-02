// Scripts that run in Safari, and the errors they can produce.

export type ProblemKind = "setup" | "automation" | "login" | "blocked" | "other";

export class AmazonError extends Error {
  kind: ProblemKind;
  /** Page where the problem can be solved in Safari */
  url?: string;
  /** Technical structure of the page for the report, without personal data */
  details?: string;
  constructor(kind: ProblemKind, message: string, url?: string) {
    super(message);
    this.name = "AmazonError";
    this.kind = kind;
    this.url = url;
  }
}

const STRIP = String.raw`.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, "")`;

/** Runs inside the Amazon page. Synchronous, because Safari cannot return async results to Apple Events. */
export function requestCode(request: { method: string; url: string; body?: string; binary: boolean }): string {
  return `(function (r) {
  try {
    var x = new XMLHttpRequest();
    x.open(r.method, r.url, false);
    if (r.binary) x.overrideMimeType("text/plain; charset=x-user-defined");
    if (r.body !== undefined) x.setRequestHeader("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");
    x.send(r.body === undefined ? null : r.body);
    var body = x.responseText;
    if (r.binary) {
      var parts = [];
      for (var i = 0; i < body.length; i += 8192) {
        var codes = [];
        for (var j = i; j < Math.min(i + 8192, body.length); j++) codes.push(body.charCodeAt(j) & 255);
        parts.push(String.fromCharCode.apply(null, codes));
      }
      body = btoa(parts.join(""));
    } else {
      body = body${STRIP};
    }
    return JSON.stringify({ status: x.status, url: x.responseURL || r.url, body: body });
  } catch (e) {
    return JSON.stringify({ error: String(e) });
  }
})(${JSON.stringify(request)})`;
}

export const RENDER_CODE = `JSON.stringify({ status: 200, url: location.href, body: document.documentElement.outerHTML${STRIP} })`;

export const JXA = String.raw`
function run(argv) {
  const job = JSON.parse(argv[0]);
  const safari = Application("Safari");
  if (!safari.running()) { safari.launch(); delay(1); }
  const js = (tab, code) => safari.doJavaScript(code, { in: tab });
  const hostOf = (url) => { const m = /^https:\/\/([^\/:?#]+)/.exec(url || ""); return m ? m[1] : ""; };

  const open = (url) => {
    const windows = safari.windows().filter((w) => { try { return w.tabs.length > 0; } catch (e) { return false; } });
    if (windows.length === 0) {
      safari.Document({ url: url }).make();
      delay(0.5);
      return safari.windows[0].tabs[0];
    }
    const window = windows[0];
    window.tabs.push(safari.Tab({ url: url }));
    return window.tabs[window.tabs.length - 1];
  };

  const ready = (tab, state) => {
    for (let i = 0; i < 60; i++) {
      delay(0.25);
      if (hostOf(tab.url()) !== job.host) continue;
      const current = js(tab, "document.readyState");
      if (current === "complete" || (state === "interactive" && current === "interactive")) return;
    }
    throw new Error("AMAZON_TIMEOUT");
  };

  if (job.mode === "render") {
    const tab = open(job.url);
    ready(tab, "complete");
    delay(1.5);
    const result = js(tab, job.code);
    // Tabs are addressed by position. Only close the tab if it still shows our page.
    if (tab.url() === JSON.parse(result).url) tab.close();
    return result;
  }

  let fallback = null;
  let target = null;
  for (const window of safari.windows()) {
    let tabs = [];
    let current = -1;
    try { tabs = window.tabs(); current = window.currentTab().index(); } catch (e) { continue; }
    for (const tab of tabs) {
      if (hostOf(tab.url()) !== job.host) continue;
      // PDF tabs and partially loaded tabs are not suitable.
      if (js(tab, "document.contentType + '|' + (document.readyState !== 'loading')") !== "text/html|true") continue;
      // Prefer a background tab so that the visible one does not stutter.
      if (tab.index() === current) fallback = fallback || tab;
      else { target = tab; break; }
    }
    if (target) break;
  }
  target = target || fallback;
  if (!target) { target = open(job.home); ready(target, "interactive"); }
  return js(target, job.code);
}
`;

export function explainScriptError(message: string): AmazonError {
  if (/-1743|not author|nicht berechtigt|nicht autorisiert/i.test(message)) {
    return new AmazonError("automation", "Raycast is not allowed to control Safari yet.");
  }
  if (/JavaScript (?:from|von|über|aus)|Apple[- ]Events?/i.test(message) && !/-1712/.test(message)) {
    return new AmazonError("setup", "Safari does not allow JavaScript from Apple Events yet.");
  }
  if (/AMAZON_TIMEOUT|-1712|timed out/i.test(message)) {
    return new AmazonError("other", "Amazon did not respond in Safari in time.");
  }
  return new AmazonError("other", `Safari error: ${message.trim().slice(0, 300)}`);
}
