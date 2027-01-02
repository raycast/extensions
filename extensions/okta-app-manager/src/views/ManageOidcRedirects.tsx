import { Action, ActionPanel, Form, Icon, Toast, showToast } from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import {
  getApp,
  getOidcRedirectUris,
  getOidcPostLogoutRedirectUris,
  putApp,
  setOidcRedirectUris,
  setOidcPostLogoutRedirectUris,
} from "../okta";

type Props = {
  appId: string;
  kind?: "signIn" | "signOut";
};

export default function ManageOidcRedirects({ appId, kind }: Props) {
  const [loading, setLoading] = useState(true);
  const [rawUris, setRawUris] = useState<string>("");
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      setHasLoaded(false);
      try {
        const app = await getApp(appId);
        if (!alive) return;

        if (app.signOnMode !== "OPENID_CONNECT") {
          setRawUris("");
          await showToast({
            style: Toast.Style.Failure,
            title: "Not an OIDC app",
            message: `signOnMode ${app.signOnMode || "Unknown"}`,
          });
          return;
        }

        const uris = kind === "signOut" ? getOidcPostLogoutRedirectUris(app) : getOidcRedirectUris(app);
        setRawUris(uris.join("\n"));
        setHasLoaded(true);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } catch (e: any) {
        if (!alive) return;
        await showToast({ style: Toast.Style.Failure, title: "Load failed", message: e?.message || "Unknown error" });
      } finally {
        if (alive) setLoading(false);
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, [appId, kind, loadAttempt]);

  const normalized = useMemo(() => {
    return rawUris
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  }, [rawUris]);

  async function save() {
    if (!hasLoaded) {
      await showToast({ style: Toast.Style.Failure, title: "Load redirect URIs before saving" });
      return;
    }
    try {
      await showToast({ style: Toast.Style.Animated, title: "Saving" });

      const app = await getApp(appId);
      if (app.signOnMode !== "OPENID_CONNECT") {
        await showToast({ style: Toast.Style.Failure, title: "Not an OIDC app" });
        return;
      }

      const unique = Array.from(new Set(normalized));
      const updated =
        kind === "signOut" ? setOidcPostLogoutRedirectUris(app, unique) : setOidcRedirectUris(app, unique);
      await putApp(appId, updated);

      await showToast({ style: Toast.Style.Success, title: "Saved", message: `${unique.length} redirect URIs` });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      await showToast({ style: Toast.Style.Failure, title: "Save failed", message: e?.message || "Unknown error" });
    }
  }

  return (
    <Form
      isLoading={loading}
      actions={
        <ActionPanel>
          {hasLoaded ? (
            <Action title="Save" icon={Icon.Check} onAction={save} />
          ) : (
            <Action title="Retry Load" onAction={() => setLoadAttempt((attempt) => attempt + 1)} />
          )}
        </ActionPanel>
      }
    >
      <Form.Description title="App ID" text={appId} />
      {hasLoaded ? (
        <Form.TextArea
          id="redirectUris"
          title={kind === "signOut" ? "Sign-out Redirect URIs" : "Sign-in Redirect URIs"}
          placeholder="One URI per line"
          value={rawUris}
          onChange={setRawUris}
        />
      ) : (
        <Form.Description title="Unable to load" text="Retry loading before editing redirect URIs." />
      )}
      <Form.Description title="Notes" text="This overwrites the redirect URI list with what you enter here" />
    </Form>
  );
}
