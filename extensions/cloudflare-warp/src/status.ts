import { Color, getPreferenceValues, Icon } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { getWarpStatus, json, runCli } from "./lib";
import { connectionMode } from "./modes";
import { parseTrace } from "./parse";

type Interface = { name: string; address: string; kind: string; ssid?: string; gateway?: string };
type Network = {
  v4_iface?: Interface;
  v6_iface?: Interface;
  dns_servers?: string[];
  captive_portal_detected?: boolean;
};
type Settings = {
  settings: {
    operation_mode?: string;
    warp_tunnel_protocol?: string;
    split_tunnel_mode?: string;
    organization?: string;
    config_name?: string;
    always_on?: boolean;
    switch_locked?: boolean;
  };
};

async function trace() {
  const response = await fetch("https://www.cloudflare.com/cdn-cgi/trace", {
    signal: AbortSignal.timeout(5000),
    redirect: "error",
  });
  if (!response.ok) throw new Error(`Cloudflare returned HTTP ${response.status}`);
  return parseTrace(await response.text());
}

export type Row = { label: string; value: string; section: string };
async function snapshot(details: boolean) {
  const rows: Row[] = [];
  const add = (section: string, label: string, value?: string | boolean) => {
    if (value != undefined && value !== "")
      rows.push({ section, label, value: typeof value === "boolean" ? (value ? "Yes" : "No") : value });
  };
  const [state, network, settings] = await Promise.allSettled([
    getWarpStatus(),
    json<Network>("debug", "network"),
    json<Settings>("settings", "list"),
  ]);
  const status = state.status === "fulfilled" ? state.value.status : "Unavailable";
  const mode = connectionMode(settings.status === "fulfilled" ? settings.value.settings?.operation_mode : undefined);
  add("Connection", "Status", status);
  add("Connection", "Reason", state.status === "fulfilled" ? state.value.reason : String(state.reason));
  if (settings.status === "fulfilled" && settings.value.settings) {
    const s = settings.value.settings;
    add("Connection", "Mode", mode?.label);
    add("Connection", "Preferred protocol", s.warp_tunnel_protocol);
    add("Connection", "Organization", s.organization);
    add("Connection", "Profile", s.config_name);
    add("Settings", "Split tunnel", s.split_tunnel_mode);
    add("Settings", "Always on", s.always_on);
    add("Settings", "Switch locked", s.switch_locked);
  } else if (settings.status === "rejected") add("Settings", "Settings unavailable", String(settings.reason));
  if (network.status === "fulfilled") {
    const n = network.value;
    for (const [family, iface] of [
      ["IPv4", n.v4_iface],
      ["IPv6", n.v6_iface],
    ] as const) {
      if (!iface) continue;
      add("Network", `Local ${family}`, iface.address);
      add("Network", `${family} interface`, [iface.name, iface.kind, iface.ssid].filter(Boolean).join(" · "));
      add("Network", `${family} gateway`, iface.gateway);
    }
    add("Network", "DNS servers", n.dns_servers?.join(", "));
    add("Network", "Captive portal", n.captive_portal_detected);
  } else add("Network", "Network unavailable", String(network.reason));
  if (details) {
    const [external, tunnel, version] = await Promise.allSettled([
      getPreferenceValues<Preferences>().publicIp ? trace() : undefined,
      status === "Connected" ? runCli(["tunnel", "stats"]) : undefined,
      runCli(["--version"]),
    ]);
    if (external.status === "fulfilled" && external.value) {
      const t = external.value;
      add("Cloudflare trace", "Public IP", t.ip);
      add("Cloudflare trace", "Country", t.location);
      add("Cloudflare trace", "Data center", t.colo);
      add("Cloudflare trace", "WARP", t.warp);
      add("Cloudflare trace", "Gateway", t.gateway);
    } else if (external.status === "rejected")
      add("Cloudflare trace", "Public IP unavailable", String(external.reason));
    if (tunnel.status === "fulfilled") {
      for (const line of tunnel.value?.split("\n") ?? []) {
        const i = line.indexOf(":");
        add("Tunnel", i > 0 ? line.slice(0, i).trim() : "Statistics", line.slice(i + 1).trim());
      }
    } else add("Tunnel", "Statistics unavailable", String(tunnel.reason));
    if (version.status === "fulfilled") add("Settings", "CLI", version.value.split("\n")[0]);
  }
  return { status, rows, mode };
}

export function useStatus(details = false) {
  const [data, setData] = useState<{ status: string; rows: Row[]; mode?: ReturnType<typeof connectionMode> }>({
    status: "Loading",
    rows: [],
  });
  const [loading, setLoading] = useState(true);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    setLoading(true);
    try {
      const next = await snapshot(details);
      if (id === sequence.current) setData(next);
    } catch (error) {
      if (id === sequence.current)
        setData({ status: "Unavailable", rows: [{ section: "Connection", label: "Error", value: String(error) }] });
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }, [details]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  let tintColor: Color.ColorLike = Color.Orange;
  if (data.status === "Connected") tintColor = data.mode?.color ?? Color.PrimaryText;
  if (data.status === "Disconnected") tintColor = Color.SecondaryText;
  return { ...data, loading, refresh, icon: { source: Icon.Shield, tintColor } };
}
