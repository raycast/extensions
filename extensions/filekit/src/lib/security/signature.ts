import { basename } from "node:path";
import { extensionOf } from "../filesystem/names";
import { runFile } from "../shell/run";

export interface SignatureReport {
  signed: boolean;
  /** Gatekeeper's verdict, when it applies (apps, tools, installers). */
  gatekeeper?: "accepted" | "rejected";
  source?: string;
  authority: string[];
  teamId?: string;
  identifier?: string;
  notarized?: boolean;
  detail: string;
}

async function out(file: string, args: string[]): Promise<{ ok: boolean; text: string }> {
  try {
    const r = await runFile(file, args, { timeoutMs: 30_000 });
    return { ok: true, text: `${r.stdout}\n${r.stderr}` };
  } catch (error) {
    const e = error as { stderr?: string; message?: string };
    return { ok: false, text: e.stderr ?? e.message ?? "" };
  }
}

/** Code signature, Gatekeeper assessment and notarization of an app, tool, disk image or installer. */
export async function inspectSignature(path: string): Promise<SignatureReport> {
  const ext = extensionOf(basename(path));
  if (ext === "pkg" || ext === "mpkg") {
    const r = await out("/usr/sbin/pkgutil", ["--check-signature", path]);
    const signed = /Status: signed/i.test(r.text);
    const authority = [...r.text.matchAll(/^\s*\d+\.\s+(.+)$/gm)].map((m) => m[1].trim());
    const gk = await out("/usr/sbin/spctl", ["--assess", "--type", "install", "-vv", path]);
    return {
      signed,
      authority,
      notarized: /notarized/i.test(r.text) || /Notarized Developer ID/i.test(gk.text),
      gatekeeper: gk.ok ? "accepted" : "rejected",
      source: /source=(.+)/.exec(gk.text)?.[1]?.trim(),
      detail: r.text.trim(),
    };
  }
  const cs = await out("/usr/bin/codesign", ["-dv", "--verbose=2", path]);
  const signed = cs.ok && !/not signed/i.test(cs.text);
  const type = ext === "dmg" ? "open" : "execute";
  const gk = await out("/usr/sbin/spctl", [
    "--assess",
    "--type",
    type,
    ...(type === "open" ? ["--context", "context:primary-signature"] : []),
    "-vv",
    path,
  ]);
  const source = /source=(.+)/.exec(gk.text)?.[1]?.trim();
  return {
    signed,
    authority: [...cs.text.matchAll(/^Authority=(.+)$/gm)].map((m) => m[1].trim()),
    teamId: /^TeamIdentifier=(.+)$/m.exec(cs.text)?.[1]?.trim(),
    identifier: /^Identifier=(.+)$/m.exec(cs.text)?.[1]?.trim(),
    gatekeeper: /accepted/.test(gk.text) ? "accepted" : /rejected/.test(gk.text) ? "rejected" : undefined,
    source,
    notarized: source ? /Notarized/i.test(source) : undefined,
    detail: cs.text.trim(),
  };
}
