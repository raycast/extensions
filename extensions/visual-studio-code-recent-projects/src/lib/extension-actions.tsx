import { Action, Alert, confirmAlert, Icon, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Shortcut } from "./shortcuts";
import { getBuildNamePreference, getBuildScheme, getExtensionsGalleryItemUrl, getVSCodeCLI } from "./vscode";
import { getErrorMessage } from "./utils";
import { getEditorApplication } from "../utils/editor";

export function InstallExtensionByIDAction(props: { extensionID: string; afterInstall?: () => void }) {
  const handle = async () => {
    try {
      await showToast({ style: Toast.Style.Animated, title: "Install Extension" });
      const cli = getVSCodeCLI();
      cli.installExtensionByIDSync(props.extensionID);
      await showToast({ style: Toast.Style.Success, title: "Install Successful" });
      if (props.afterInstall) {
        props.afterInstall();
      }
    } catch (error) {
      showToast({ style: Toast.Style.Failure, title: "Error", message: getErrorMessage(error) });
    }
  };
  return <Action onAction={handle} title="Install Extension" icon={{ source: Icon.Plus }} />;
}

export function UninstallExtensionByIDAction(props: {
  extensionID: string;
  extensionName?: string;
  afterUninstall?: () => void;
}) {
  const handle = async () => {
    try {
      if (
        await confirmAlert({
          title: props.extensionName ? `Uninstall "${props.extensionName}" extension?` : "Uninstall extension?",
          icon: Icon.Trash,
          primaryAction: { style: Alert.ActionStyle.Destructive, title: "Uninstall" },
        })
      ) {
        await showToast({ style: Toast.Style.Animated, title: "Uninstall Extension" });
        const cli = getVSCodeCLI();
        cli.uninstallExtensionByIDSync(props.extensionID);
        await showToast({ style: Toast.Style.Success, title: "Uninstall Successful" });
        if (props.afterUninstall) {
          props.afterUninstall();
        }
      }
    } catch (error) {
      showToast({ style: Toast.Style.Failure, title: "Error", message: getErrorMessage(error) });
    }
  };
  return (
    <Action
      onAction={handle}
      title="Uninstall Extension"
      style={Action.Style.Destructive}
      icon={Icon.Trash}
      shortcut={Shortcut.Remove}
    />
  );
}

export function OpenExtensionByIDInVSCodeAction(props: { extensionID: string; onOpen?: (url: string) => void }) {
  const buildName = getBuildNamePreference();

  const { data: editorApp } = usePromise(async () => {
    return getEditorApplication(buildName);
  });

  const url = `${getBuildScheme()}:extension/${props.extensionID}`;
  const title = `Open in ${buildName}`;

  return (
    <Action.Open
      title={title}
      target={url}
      application={editorApp}
      icon={editorApp ? { fileIcon: editorApp.path } : "icon.png"}
    />
  );
}

export function OpenExtensionByIDInBrowserAction(props: { extensionID: string }) {
  const url = getExtensionsGalleryItemUrl(props.extensionID);
  return <Action.OpenInBrowser title="Open in Browser" url={url} shortcut={Shortcut.OpenInBrowser} />;
}
