import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  Toast,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { useEffect } from "react";
import { TOKEN_PAGE, nordConfig } from "./providers/nord";
import { APP, KEY_PAGE } from "./providers/proton";
import { Setup, installHelper, installTools } from "./vpn";

const KEY_STEPS = `
1. Give it any name, such as *Raycast*, and pick **macOS**.
2. Click **Create**, then **Download**.

Any server works: the key connects to every server, and the extension picks the fastest one each time. Proton's other defaults are already right. Set **NetShield** to *Block malware, ads and trackers* if you want ad blocking too.

The extension finds the file in Downloads and deletes it once your key is stored.`;

const TOKEN_STEPS = `
1. Under **Access token**, click **Generate new token**.
2. Pick **Doesn't expire** so you only do this once, then copy the token.

The extension trades the token for your WireGuard (NordLynx) key once, and keeps only the key. It never sees your NordVPN password.

New NordVPN account? Connect once in the NordVPN app with the NordLynx protocol first: until then, Nord's servers ignore the key.`;

const done = { source: Icon.CheckCircle, tintColor: Color.Green };
const todo = { source: Icon.Circle, tintColor: Color.SecondaryText };

export function SetupView({
  setup,
  recheck,
}: {
  setup: Setup;
  recheck: () => void;
}) {
  // Pick up the signed-in app and the downloaded key as they appear.
  useEffect(() => {
    const timer = setInterval(recheck, 2000);
    return () => clearInterval(timer);
  }, [recheck]);

  const nord = setup.provider === "nord";
  const keyReady = setup.installed || !!setup.config;
  const helperReady = setup.installed && !setup.outdated;
  const next = !setup.app ? "app" : !keyReady ? "key" : "install";
  const tools = setup.tools || !!setup.brew;
  const canInstall = setup.app && (keyReady || nord) && tools;

  // One prompt does the rest: WireGuard tools from Homebrew if missing, then the helper and key.
  const install = async (conf?: string, download?: string) => {
    if (!setup.tools && !(await installTools(setup.brew!))) return false;
    const installed = await installHelper(conf, download);
    recheck();
    return installed;
  };
  // NordVPN's key comes from an access token, which installs the helper with it.
  const tokenForm = (
    <Action.Push
      title="Enter Access Token"
      icon={Icon.Key}
      target={<TokenForm install={install} />}
    />
  );
  const switchProvider = (
    <Action
      title={`Use ${nord ? "Proton VPN" : "NordVPN"} Instead`}
      icon={Icon.Switch}
      onAction={openExtensionPreferences}
    />
  );

  return (
    <List
      searchBarPlaceholder="Setup steps"
      isShowingDetail
      selectedItemId={next}
    >
      {nord ? (
        <List.Item
          id="key"
          title="NordVPN access token"
          icon={setup.installed ? done : todo}
          detail={
            <List.Item.Detail
              markdown={
                setup.installed
                  ? "Your key is installed."
                  : `Open the manual setup page in Nord Account:\n${TOKEN_STEPS}`
              }
            />
          }
          actions={
            <ActionPanel>
              {!setup.installed && (
                <Action.OpenInBrowser
                  title="Open Nord Account"
                  url={TOKEN_PAGE}
                />
              )}
              {!setup.installed && tools && tokenForm}
              {switchProvider}
            </ActionPanel>
          }
        />
      ) : (
        <>
          <List.Item
            id="app"
            title="Proton VPN app"
            icon={setup.app ? done : todo}
            detail={
              <List.Item.Detail markdown="The Proton VPN app supplies the server list, with loads and scores. Install it and sign in once; it never has to connect. Opening it now and then keeps the loads current." />
            }
            actions={
              <ActionPanel>
                {setup.app ? (
                  <Action.Open title="Open Proton VPN" target={APP} />
                ) : (
                  <Action.OpenInBrowser
                    title="Download Proton VPN"
                    url="https://protonvpn.com/download-macos"
                  />
                )}
                {switchProvider}
              </ActionPanel>
            }
          />
          <List.Item
            id="key"
            title="WireGuard key"
            subtitle={setup.config ? basename(setup.config) : undefined}
            icon={keyReady ? done : todo}
            detail={
              <List.Item.Detail
                markdown={
                  setup.installed
                    ? "Your key is installed."
                    : setup.config
                      ? `Found **${basename(setup.config)}** in Downloads.`
                      : `Open Proton's WireGuard page:\n${KEY_STEPS}`
                }
              />
            }
            actions={
              <ActionPanel>
                {!setup.installed && (
                  <Action.OpenInBrowser
                    title="Open Proton's WireGuard Page"
                    url={KEY_PAGE}
                  />
                )}
                {switchProvider}
              </ActionPanel>
            }
          />
        </>
      )}
      <List.Item
        id="install"
        title={setup.outdated ? "Update VPN helper" : "Install VPN helper"}
        icon={helperReady ? done : todo}
        detail={
          <List.Item.Detail
            markdown={`Asks for your Mac password once.${setup.tools ? "" : " First it installs `wireguard-tools` with Homebrew."} It stores your key so only root can read it, and installs a small helper that connects without asking again. The helper accepts only a server address and key, and runs only root-owned programs.${!tools ? "\n\nThis needs [Homebrew](https://brew.sh)." : ""}`}
          />
        }
        actions={
          !helperReady && (
            <ActionPanel>
              {canInstall &&
                (nord && !setup.installed ? (
                  tokenForm
                ) : (
                  <Action
                    title={setup.outdated ? "Update Helper" : "Install Helper"}
                    icon={Icon.Lock}
                    onAction={() =>
                      // Root can't read ~/Downloads (macOS privacy protection), so hand over only the key section.
                      setup.config
                        ? install(
                            readFileSync(setup.config, "utf8").split(
                              /^\[Peer\]/m,
                            )[0],
                            setup.config,
                          )
                        : install()
                    }
                  />
                ))}
              {!tools && (
                <Action.OpenInBrowser
                  title="Get Homebrew"
                  url="https://brew.sh"
                />
              )}
            </ActionPanel>
          )
        }
      />
    </List>
  );
}

function TokenForm({
  install,
}: {
  install: (conf: string) => Promise<boolean>;
}) {
  const { pop } = useNavigation();
  const submit = async ({ token }: { token: string }) => {
    let conf: string;
    try {
      conf = await nordConfig(token);
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't get your key",
        message: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    if (await install(conf)) pop();
  };
  return (
    <Form
      navigationTitle="NordVPN Access Token"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Install Helper"
            icon={Icon.Lock}
            onSubmit={submit}
          />
          <Action.OpenInBrowser title="Open Nord Account" url={TOKEN_PAGE} />
        </ActionPanel>
      }
    >
      <Form.PasswordField
        id="token"
        title="Access Token"
        placeholder="From Nord Account's manual setup page"
      />
      <Form.Description text={TOKEN_STEPS.trim()} />
    </Form>
  );
}
