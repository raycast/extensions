import { Action, ActionPanel, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { lstat } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { useRef, useState } from "react";
import { saveNextTo } from "../../lib/actions/dev-flows";
import { buildManifest, verifyManifest, type VerifyStatus } from "../../lib/dev/manifest";
import { showFailure } from "../../lib/feedback";
import type { Preferences } from "../../lib/prefs";

const STATUS: Record<VerifyStatus, { label: string; color: Color; icon: Icon }> = {
  ok: { label: "OK", color: Color.Green, icon: Icon.CheckCircle },
  changed: { label: "Changed", color: Color.Red, icon: Icon.XMarkCircle },
  missing: { label: "Missing", color: Color.Orange, icon: Icon.QuestionMarkCircle },
  unsafe: { label: "Unsafe path", color: Color.Red, icon: Icon.Warning },
};

function isManifest(path: string) {
  return /^(SHA256SUMS|sha256sums)(\s\d+)?(\.txt)?$|\.sha256$/.test(basename(path));
}

/** Verifies a selected SHA256SUMS file, or creates one for the selected files or folder. */
export function ManifestView({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const manifest = paths.length === 1 && isManifest(paths[0]) ? paths[0] : undefined;
  const [count, setCount] = useState(0);
  const abortable = useRef<AbortController>(null);
  const verify = usePromise((p: string) => verifyManifest(p, abortable.current?.signal), [manifest ?? ""], {
    execute: Boolean(manifest),
    abortable,
    onError: () => undefined,
  });

  async function create() {
    try {
      const single = paths.length === 1 ? await lstat(paths[0]) : undefined;
      const root = single?.isDirectory() ? paths[0] : dirname(paths[0]);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Hashing files…" });
      const text = await buildManifest(root, paths, undefined, (n) => {
        setCount(n);
        toast.message = `${n} files`;
      });
      await toast.hide();
      await saveNextTo(`${root}/SHA256SUMS`, "SHA256SUMS", text, prefs);
    } catch (e) {
      await showFailure(e);
    }
  }

  if (!manifest) {
    return (
      <List navigationTitle="Checksum Manifest">
        <List.Item
          title="Create SHA256SUMS"
          subtitle={`For ${paths.length === 1 ? basename(paths[0]) : `${paths.length} items`}${count ? ` · ${count} hashed` : ""}`}
          icon={{ source: "checksum-manifest.png" }}
          actions={
            <ActionPanel>
              <Action title="Create SHA256SUMS" icon={Icon.CheckCircle} onAction={create} />
            </ActionPanel>
          }
        />
        <List.Item title="Verify: select a SHA256SUMS file and run this again" icon={Icon.Info} />
      </List>
    );
  }
  const results = verify.data ?? [];
  const bad = results.filter((r) => r.status !== "ok").length;
  return (
    <List
      isLoading={verify.isLoading}
      navigationTitle={`Verify ${basename(manifest)}`}
      searchBarPlaceholder={
        verify.isLoading
          ? "Checking…"
          : bad
            ? `${bad} of ${results.length} don't match`
            : `All ${results.length} files match`
      }
    >
      {verify.error && (
        <List.EmptyView icon={Icon.Warning} title="Couldn't verify" description={verify.error.message} />
      )}
      {[...results]
        .sort((a, b) => (a.status === "ok" ? 1 : 0) - (b.status === "ok" ? 1 : 0))
        .map((r) => (
          <List.Item
            key={r.path}
            title={r.path}
            icon={{ source: STATUS[r.status].icon, tintColor: STATUS[r.status].color }}
            accessories={[{ tag: { value: STATUS[r.status].label, color: STATUS[r.status].color } }]}
          />
        ))}
    </List>
  );
}
