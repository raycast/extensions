import { List, ActionPanel, Action, Alert, confirmAlert, showToast, Toast, environment } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import si from "systeminformation";
import { groupByApp, killAll, type App } from "./apps";
import { getUsage } from "./usage";
import { usePolling } from "./use-polling";
import { createWindowsProcessReader, type Proc } from "./windows-processes";

export default function Command() {
  const [markdown, setMarkdown] = useState("");
  const [apps, setApps] = useState<App[]>();
  const [searchText, setSearchText] = useState("");
  const latestApps = useRef<App[]>([]);
  const windowsReader = useRef<ReturnType<typeof createWindowsProcessReader>>(undefined);

  usePolling(async () => {
    try {
      const { cores, memUsed, memTotal } = await getUsage();
      const rows = cores.map((value, i) => ({ name: `CPU${i}`, value }));
      const svg = buildFullSvg(
        [{ name: "Mem", value: (memUsed / memTotal) * 100 }, ...rows],
        environment.appearance === "dark",
      );
      setMarkdown(`![](data:image/svg+xml;utf8,${encodeURIComponent(svg)})`);
    } catch (error) {
      showLoadError(error);
    }
  }, 2000);

  usePolling(async () => {
    try {
      latestApps.current = groupByApp(await readProcesses()).sort((a, b) => b.cpu - a.cpu);
      setApps(latestApps.current);
    } catch (error) {
      setApps((current) => current ?? []);
      showLoadError(error);
    }
  }, 2000);

  useEffect(
    () => () => {
      windowsReader.current?.stop();
      windowsReader.current = undefined;
    },
    [],
  );

  async function readProcesses(): Promise<Proc[]> {
    if (process.platform !== "win32") {
      const { list } = await si.processes();
      return list.map(({ pid, parentPid, name, cpu, mem }) => ({ pid, parentPid, started: 0, name, cpu, mem }));
    }
    windowsReader.current ??= createWindowsProcessReader();
    return windowsReader.current.read();
  }

  async function killApp({ pid, started, name, description, pids }: App) {
    const title = description ?? name;
    const isGroup = pids.length > 1;
    const confirmed = await confirmAlert({
      title: `Kill ${title}?`,
      message: `${isGroup ? `All ${pids.length} processes of ${name}` : `${name} (PID ${pid})`} will be closed immediately. Unsaved changes will be lost.`,
      primaryAction: { title: isGroup ? "Kill App" : "Kill Process", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    // The app may have opened or closed processes while the alert was open.
    const current = latestApps.current.find((app) => app.pid === pid && app.started === started);
    const errors = killAll(current?.pids ?? []);
    await showToast(
      errors.length === 0
        ? { style: Toast.Style.Success, title: `Killed ${title}` }
        : { style: Toast.Style.Failure, title: `Failed to kill ${title}`, message: errors[0] },
    );
  }

  const words = searchText.toLowerCase().split(/\s+/).filter(Boolean);
  const isSearching = words.length > 0;
  const visibleApps = isSearching
    ? apps?.filter((app) => {
        const text = `${app.description ?? ""} ${app.name} ${app.pids.join(" ")}`.toLowerCase();
        return words.every((word) => text.includes(word));
      })
    : apps?.slice(0, 10);

  return (
    <List
      isLoading={!apps}
      isShowingDetail
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search all apps and processes by name or PID"
    >
      {!isSearching && <List.Item title="System Stats" detail={<List.Item.Detail markdown={markdown} />} />}

      <List.Section title={isSearching ? "Results" : "Top Apps and Processes"}>
        {visibleApps?.map((app) => (
          <List.Item
            key={app.pid}
            title={app.description ?? app.name}
            accessories={[{ text: app.cpu.toFixed(1) + " %" }]}
            detail={
              <List.Item.Detail
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Process" text={app.name} />
                    <List.Item.Detail.Metadata.Label title="Running Processes" text={app.pids.length.toString()} />
                    <List.Item.Detail.Metadata.Label
                      title={app.pids.length > 1 ? "Main PID" : "PID"}
                      text={app.pid.toString()}
                    />
                    <List.Item.Detail.Metadata.Label title="CPU" text={`${app.cpu.toFixed(1)} %`} />
                    <List.Item.Detail.Metadata.Label title="Memory" text={`${app.mem.toFixed(1)} %`} />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action
                  title={app.pids.length > 1 ? "Kill App" : "Kill Process"}
                  style={Action.Style.Destructive}
                  onAction={() => killApp(app)}
                />
                <Action.CopyToClipboard title="Copy PID" content={app.pid.toString()} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

function showLoadError(error: unknown) {
  showToast({
    style: Toast.Style.Failure,
    title: "Failed to load system information",
    message: error instanceof Error ? error.message : String(error),
  });
}

function buildFullSvg(allItems: { name: string; value: number }[], isDark: boolean) {
  const width = 400;
  const rowHeight = 26;
  const rowGap = 2;

  // layout columns
  const labelW = 65; // space for "CPU0"
  const pctW = 55; // space for "100%"
  const sidePad = 0; // no padding on sides to maximize bar space

  // bar configuration
  const blocks = 15;
  const spacing = 2;

  // calculate bar dimensions
  const availableWidth = width - labelW - pctW - sidePad * 2;
  const totalSpacing = (blocks - 1) * spacing;
  const blockW = (availableWidth - totalSpacing) / blocks;
  const barH = 18;

  // colors
  const bg = "transparent";
  const filledColor = isDark ? "#a78bfa" : "#7c3aed"; // violet
  const emptyColor = isDark ? "#333333" : "#e5e7eb"; // dark gray / light gray
  const textColor = isDark ? "#ffffff" : "#000000"; // high contrast text

  // generate content
  const rowsCount = allItems.length;
  const fontSize = 16;
  const contentHeight = rowsCount * rowHeight + (rowsCount - 1) * rowGap;
  const minPadding = fontSize / 2;
  const verticalPadding = minPadding;
  const totalHeight = contentHeight + verticalPadding * 2;

  const makeBar = (val: number, xOff: number, yOff: number) => {
    const filled = Math.round((val / 100) * blocks);
    const barY = yOff + (rowHeight - barH) / 2;
    let s = "";
    for (let i = 0; i < blocks; i++) {
      const x = xOff + i * (blockW + spacing);
      s += `<rect x="${x}" y="${barY}" width="${blockW}" height="${barH}" rx="2" fill="${
        i < filled ? filledColor : emptyColor
      }"/>`;
    }
    return s;
  };

  let content = "";
  for (let r = 0; r < rowsCount; r++) {
    const y = verticalPadding + r * (rowHeight + rowGap);
    const item = allItems[r];
    const barY = y + (rowHeight - barH) / 2;
    const barCenterY = barY + barH / 2;
    const textY = barCenterY + 5;

    const labelX = sidePad + labelW / 2;
    const barX = sidePad + labelW;
    const pctX = width - sidePad;

    content += `
      <!-- Label -->
      <text x="${labelX}" y="${textY}" class="lbl" text-anchor="middle">${item.name}</text>
      <!-- Bar -->
      ${makeBar(item.value, barX, y)}
      <!-- Percent -->
      <text x="${pctX}" y="${textY}" class="pct" text-anchor="end">${item.value.toFixed(0)}%</text>
    `;
  }

  const displayWidth = 360;
  const aspectRatio = totalHeight / width;
  const baseDisplayHeight = displayWidth * aspectRatio;
  const extraVerticalSpace = 100;
  const displayHeight = baseDisplayHeight + extraVerticalSpace;
  const viewBoxY = -extraVerticalSpace / 2;
  const viewBoxHeight = totalHeight + extraVerticalSpace;
  return `
  <svg xmlns="http://www.w3.org/2000/svg" width="${displayWidth}" height="${displayHeight}" viewBox="0 ${viewBoxY} ${width} ${viewBoxHeight}" preserveAspectRatio="xMidYMid meet" style="display: block; margin: 0 auto; max-width: 100%;">
    <style>
      .lbl, .pct {
        font-family: monospace;
        font-weight: bold;
        font-size: ${fontSize}px; 
        fill: ${textColor};
        dominant-baseline: middle;
        text-anchor: middle;
      }
      .pct {
        text-anchor: end;
      }
    </style>
    <rect width="100%" height="100%" fill="${bg}"/>
    ${content}
  </svg>`;
}
