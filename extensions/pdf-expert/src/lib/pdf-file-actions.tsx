import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  environment,
  Icon,
  Image,
  Keyboard,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { join } from "path";
import { useCallback, useState } from "react";
import { PdfFile, revealInFinder } from "./pdf-expert";
import {
  AIRDROP_SERVICE_ID,
  listSharingServices,
  shareFile,
  SharingService,
} from "./share";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function RevealInFinderAction({ path }: { path: string }) {
  return (
    <Action
      title="Reveal in Finder"
      icon={Icon.Finder}
      shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
      onAction={async () => {
        try {
          revealInFinder(path);
        } catch (err) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Could Not Reveal File",
            message: errorMessage(err),
          });
        }
      }}
    />
  );
}

export function CopyFileAction({ path }: { path: string }) {
  return (
    <Action
      title="Copy File to Clipboard"
      icon={Icon.Document}
      shortcut={Keyboard.Shortcut.Common.CopyName}
      onAction={async () => {
        try {
          await Clipboard.copy({ file: path });
          await showHUD("File copied");
        } catch (err) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Could Not Copy File",
            message: errorMessage(err),
          });
        }
      }}
    />
  );
}

const AIRDROP_APP =
  "/System/Library/CoreServices/Finder.app/Contents/Applications/AirDrop.app";
const SHARE_ICONS_DIR = join(environment.supportPath, "share-icons");

// The icon macOS shows for the service; AirDrop falls back to its system app
// icon so the entry looks right before the service list has loaded.
function serviceIcon(service: SharingService): Image.ImageLike {
  if (service.iconPath) return service.iconPath;
  if (service.id === AIRDROP_SERVICE_ID) return { fileIcon: AIRDROP_APP };
  return Icon.Upload;
}

function ShareWithServiceAction({
  path,
  service,
}: {
  path: string;
  service: SharingService;
}) {
  return (
    <Action
      title={service.title}
      icon={serviceIcon(service)}
      onAction={async () => {
        try {
          await shareFile(path, service.id);
          await closeMainWindow();
        } catch (err) {
          await showToast({
            style: Toast.Style.Failure,
            title: `Could Not Share with ${service.title}`,
            message: errorMessage(err),
          });
        }
      }}
    />
  );
}

/**
 * The system Share menu for a file. AirDrop is always the first entry, so
 * opening the submenu and pressing Return starts an AirDrop; the other
 * destinations macOS offers for the file are loaded when the submenu opens.
 */
export function ShareSubmenu({ path }: { path: string }) {
  const [services, setServices] = useState<SharingService[]>([]);
  const airDrop = services.find((s) => s.id === AIRDROP_SERVICE_ID) ?? {
    id: AIRDROP_SERVICE_ID,
    title: "AirDrop",
  };
  const others = services.filter((s) => s.id !== AIRDROP_SERVICE_ID);
  const [isLoading, setIsLoading] = useState(false);

  const loadServices = useCallback(async () => {
    setIsLoading(true);
    try {
      setServices(await listSharingServices(path, SHARE_ICONS_DIR));
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Load Share Destinations",
        message: errorMessage(err),
      });
    } finally {
      setIsLoading(false);
    }
  }, [path]);

  return (
    <ActionPanel.Submenu
      title="Share"
      icon={Icon.Upload}
      shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
      isLoading={isLoading}
      onOpen={loadServices}
    >
      <ShareWithServiceAction path={path} service={airDrop} />
      {others.map((service) => (
        <ShareWithServiceAction
          key={service.id}
          path={path}
          service={service}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

/**
 * The file actions every PDF list shares: reveal, copy, share, copy path and
 * name. Put it after a command's primary action so new lists get the same set.
 */
export function PdfFileActions({ file }: { file: PdfFile }) {
  return (
    <>
      {file.exists && <RevealInFinderAction path={file.path} />}
      {file.exists && <CopyFileAction path={file.path} />}
      {file.exists && <ShareSubmenu path={file.path} />}
      <Action
        title="Copy File Path"
        icon={Icon.Clipboard}
        shortcut={Keyboard.Shortcut.Common.Copy}
        onAction={async () => {
          await Clipboard.copy(file.path);
          await showHUD("Path copied");
        }}
      />
      <Action
        title="Copy File Name"
        icon={Icon.Clipboard}
        shortcut={{ modifiers: ["cmd"], key: "c" }}
        onAction={async () => {
          await Clipboard.copy(file.fullName);
          await showHUD("Name copied");
        }}
      />
    </>
  );
}
