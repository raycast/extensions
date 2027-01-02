import { Clipboard, getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ensureFarhopBackend } from "./farhop-backend";
import { readFarhopJson } from "./farhop-cli";
import type { ConnectionTarget } from "./launcher";
import type { RemoteProtocol } from "./protocols";

type Selection =
  | { source: "query"; query: string }
  | { source: "device"; device_id: string }
  | { source: "recent"; recent_id: string }
  | { source: "target"; target: Record<string, string | number | undefined> };

async function connect(selection: Selection, protocol?: RemoteProtocol): Promise<boolean> {
  const prefs = getPreferenceValues<Preferences>();
  try {
    await ensureFarhopBackend();
    const result = await readFarhopJson<{ plan?: unknown; history_warning?: string }>(
      "connect",
      JSON.stringify({
        ...selection,
        protocol,
        include_ssh_config: prefs.includeSshConfig !== false,
        rdp_folder: prefs.rdpFolder?.trim() || undefined,
        preferred_apps: {
          rdp: prefs.rdpApp?.path,
          ssh: prefs.sshApp?.path,
          vnc: prefs.vncApp?.path,
        },
        rustdesk_uri_style: prefs.rustdeskUriStyle === "connection-new" ? "connection_new" : prefs.rustdeskUriStyle,
      }),
    );
    if (!result?.plan) throw new Error("Farhop returned an invalid connection result.");
    if (result.history_warning) {
      await showFailureToast(new Error(result.history_warning), { title: "Could Not Update Recents" });
    }
    return true;
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Connect" });
    return false;
  }
}

export function connectFarhopQuery(query: string, protocol?: RemoteProtocol): Promise<boolean> {
  return connect({ source: "query", query }, protocol);
}

export function connectFarhopTarget(target: ConnectionTarget, protocol?: RemoteProtocol): Promise<boolean> {
  if (target.farhopId) return connect({ source: "device", device_id: target.farhopId }, protocol);
  if (target.recentId) return connect({ source: "recent", recent_id: target.recentId }, protocol);
  return connect(
    {
      source: "target",
      target: {
        label: target.label,
        protocol: target.protocol,
        host: target.host,
        port: target.port,
        username: target.username,
        rdp_file: target.rdpFile,
        rustdesk_id: target.rustdeskId,
        anydesk_id: target.anydeskId,
        custom_url: target.customUrl,
        ssh_alias: target.sshAlias,
      },
    },
    protocol,
  );
}

export async function copySshCommand(target: ConnectionTarget): Promise<void> {
  const host = target.sshAlias ?? target.host;
  if (!host) return;
  try {
    const command = await readFarhopJson<string>(
      "ssh-command",
      JSON.stringify({ host, username: target.username, port: target.port }),
    );
    await Clipboard.copy(command);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Copy SSH Command" });
  }
}
