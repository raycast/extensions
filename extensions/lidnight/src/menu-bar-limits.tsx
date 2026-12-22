import { Icon, MenuBarExtra, Toast, open, showToast } from "@raycast/api";
import { PROVIDER_FIELDS, formatMenuBarTitle, isLidnightInstalled, readLidnightStatus } from "./status.ts";
import { APP_TAGLINE, DOWNLOAD_URL, KEEP_AWAKE_PRESETS, OPEN_URL, STOP_URL } from "./urls.ts";

async function openLidnightUrl(url: string) {
  try {
    await open(url);
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could Not Open Lidnight",
      message: APP_TAGLINE,
      primaryAction: {
        title: "Download Lidnight",
        onAction: async (toast) => {
          await open(DOWNLOAD_URL);
          await toast.hide();
        },
      },
    });
  }
}

export default function MenuBarLimitsCommand() {
  const installed = isLidnightInstalled();
  const status = readLidnightStatus();

  if (!installed && status.kind === "missing") {
    return (
      <MenuBarExtra icon={Icon.Moon} title="Lidnight" tooltip={APP_TAGLINE}>
        <MenuBarExtra.Item title={APP_TAGLINE} />
        <MenuBarExtra.Separator />
        <MenuBarExtra.Item title="Download Lidnight" icon={Icon.Download} onAction={() => open(DOWNLOAD_URL)} />
      </MenuBarExtra>
    );
  }

  const title = formatMenuBarTitle(status);
  const tooltip =
    status.kind === "ok"
      ? `Lidnight · ${title}`
      : status.kind === "corrupt"
        ? "Lidnight · Could not read status.json"
        : "Lidnight · No AI limits recorded yet";

  return (
    <MenuBarExtra icon={Icon.Moon} title={title} tooltip={tooltip}>
      {status.kind === "ok" ? (
        PROVIDER_FIELDS.map(({ key, label }) => {
          const items = status.limits.filter((l) => l.provider === key);
          if (items.length === 0) return null;
          return (
            <MenuBarExtra.Section key={key} title={label}>
              {items.map((limit, idx) => (
                <MenuBarExtra.Item
                  key={`${key}-${limit.window}-${idx}`}
                  title={`${limit.window} — ${limit.detailText}`}
                  onAction={() => openLidnightUrl(OPEN_URL)}
                />
              ))}
            </MenuBarExtra.Section>
          );
        })
      ) : (
        <MenuBarExtra.Section title="AI Limits">
          <MenuBarExtra.Item
            title={
              status.kind === "corrupt"
                ? "status.json is invalid — open Lidnight to refresh"
                : "No AI limits recorded yet"
            }
            onAction={() => openLidnightUrl(OPEN_URL)}
          />
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section title="Keep Awake">
        {KEEP_AWAKE_PRESETS.map((preset) => (
          <MenuBarExtra.Item
            key={preset.id}
            title={preset.title}
            icon={preset.id === "auto" ? Icon.Stars : Icon.Clock}
            onAction={() => openLidnightUrl(preset.url)}
          />
        ))}
        <MenuBarExtra.Item title="Stop Keep Awake" icon={Icon.Stop} onAction={() => openLidnightUrl(STOP_URL)} />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Lidnight" icon={Icon.AppWindow} onAction={() => openLidnightUrl(OPEN_URL)} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
