import { Action, ActionPanel, Detail, Icon, LaunchProps } from "@raycast/api";
import { createDeeplink, showFailureToast, usePromise } from "@raycast/utils";
import { TokenItem } from "./utils/list-from-object";
import { renderTokenSvgToString } from "./components/token-svg";
import { PleaseCopy } from "./components/please-copy";
import { ErrorDetail } from "./components/error-detail";
import { usePreferences } from "raycast-hooks";
import useDecodedJwt, { DecodedJwtState, useDecodedJwtValue } from "./utils/use-decoded-jwt";
import { forgetQuicklinkToken, readQuicklinkToken } from "./utils/jwt-quicklinks";
import { sampleJwt, sampleJwtId } from "./utils/sample-jwt";

interface JwtItemDetailProps {
  item: TokenItem;
}

function JwtMetadata({ item }: JwtItemDetailProps) {
  if (!item.row) {
    return null;
  }
  return <Detail.Metadata.Label title={item.key} text={item.row[1]} />;
}

function OpenSampleAction() {
  return <Action.Push title="Open Sample JWT" target={<SampleJwtView />} />;
}

function JwtDetails({
  decoded,
  sample = false,
  onForget,
}: {
  decoded: DecodedJwtState;
  sample?: boolean;
  onForget?: () => Promise<void>;
}) {
  const [{ showMetadata }, { update }] = usePreferences({ showMetadata: false });

  const sampleActions =
    !sample && !onForget ? (
      <ActionPanel>
        <OpenSampleAction />
      </ActionPanel>
    ) : undefined;
  if (decoded.status === "empty") return <PleaseCopy ready={decoded.ready} actions={sampleActions} />;
  if (decoded.status === "error") {
    return <ErrorDetail error={decoded.error} value={decoded.clipboard} actions={sampleActions} />;
  }
  const { ready, clipboard, header, data, headerItems: headItems, dataItems } = decoded;
  let tokenImg: string;
  try {
    tokenImg = `<img alt="view token" width="720" src="data:image/svg+xml,${encodeURIComponent(
      renderTokenSvgToString({ clipboard, showToken: !showMetadata, showDetail: true }),
    )}"/>`;
  } catch (e) {
    return <ErrorDetail error={e} value={clipboard} actions={sampleActions} />;
  }

  const metadata = showMetadata && (
    <Detail.Metadata>
      {headItems.map((item) => (
        <JwtMetadata key={item.key} item={item} />
      ))}
      {dataItems.map((item) => (
        <JwtMetadata key={item.key} item={item} />
      ))}
    </Detail.Metadata>
  );

  return (
    <Detail
      isLoading={!ready}
      markdown={sample ? `# Sample JWT (unsigned)\n\n${tokenImg}` : tokenImg}
      metadata={metadata}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title={`Copy PAYLOAD JSON`}
              content={JSON.stringify(data, null, 2)}
              concealed={Boolean(onForget)}
            />
            <Action.CopyToClipboard
              title={`Copy HEADER JSON`}
              content={JSON.stringify(header, null, 2)}
              concealed={Boolean(onForget)}
            />
            <Action
              icon={showMetadata ? Icon.List : Icon.Sidebar}
              title={`${showMetadata ? "Hide" : "Show"} Key`}
              onAction={() => update("showMetadata", !showMetadata)}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title={"PAYLOAD:DATA"}>
            {dataItems.map((item) => (
              <Action.CopyToClipboard
                key={item.key}
                title={`Copy ${item.key}${item.row ? ` (${item.row[1]})` : ""} Value`}
                content={item.value}
                concealed={Boolean(onForget)}
              />
            ))}
          </ActionPanel.Section>
          <ActionPanel.Section title={"HEADER:DATA"}>
            {headItems.map((item) => (
              <Action.CopyToClipboard
                key={item.key}
                title={`Copy ${item.key} Value`}
                content={item.value}
                concealed={Boolean(onForget)}
              />
            ))}
          </ActionPanel.Section>
          {!onForget && (
            <ActionPanel.Section title="Sample">
              {sample ? (
                <Action.CreateQuicklink
                  title="Create Sample JWT Quick Link"
                  quicklink={{
                    name: "Open Sample JWT",
                    link: createDeeplink({ command: "jwt-view", context: { sample: sampleJwtId } }),
                  }}
                />
              ) : (
                <OpenSampleAction />
              )}
            </ActionPanel.Section>
          )}
          {onForget && (
            <ActionPanel.Section>
              <Action
                title="Forget Saved Test Token"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={onForget}
              />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}

function SampleJwtView() {
  const decoded = useDecodedJwtValue(true, sampleJwt);
  return <JwtDetails decoded={decoded} sample />;
}

function ClipboardJwtView() {
  return <JwtDetails decoded={useDecodedJwt()} />;
}

function SavedJwtView({ savedJwtId }: { savedJwtId: string }) {
  const {
    data: token,
    error,
    isLoading,
    revalidate,
  } = usePromise(readQuicklinkToken, [savedJwtId], {
    onError: () => undefined,
  });
  const decoded = useDecodedJwtValue(!isLoading, token);

  async function forget() {
    try {
      if (await forgetQuicklinkToken(savedJwtId)) revalidate();
    } catch (error) {
      await showFailureToast(error, {
        title: "Could Not Forget the Test Token",
        message: "Try again to remove the saved value.",
      });
    }
  }

  if (isLoading) return <Detail isLoading />;
  if (error)
    return (
      <Detail
        markdown="Could not read the saved test token."
        actions={
          <ActionPanel>
            <Action icon={Icon.ArrowClockwise} title="Retry" onAction={revalidate} />
          </ActionPanel>
        }
      />
    );
  if (!token)
    return (
      <Detail markdown="This test token is unavailable on this device. Create a new JWT quicklink to save it here." />
    );

  return <JwtDetails decoded={decoded} onForget={forget} />;
}

export default function Command({
  launchContext,
}: LaunchProps<{ launchContext?: { savedJwtId?: unknown; sample?: unknown } }>) {
  const savedJwtId = launchContext?.savedJwtId;
  if (savedJwtId !== undefined) {
    if (typeof savedJwtId !== "string") return <Detail markdown="This JWT quicklink is invalid." />;
    return <SavedJwtView key={savedJwtId} savedJwtId={savedJwtId} />;
  }
  if (launchContext?.sample === sampleJwtId) return <SampleJwtView />;
  if (launchContext?.sample !== undefined) return <Detail markdown="# Unknown JWT sample" />;
  return <ClipboardJwtView />;
}
