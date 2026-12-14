import { Action, ActionPanel, Detail, Icon, LaunchProps } from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import { TokenItem } from "./utils/list-from-object";
import { renderTokenSvgToString } from "./components/token-svg";
import { PleaseCopy } from "./components/please-copy";
import { ErrorDetail } from "./components/error-detail";
import { usePreferences } from "raycast-hooks";
import useDecodedJwt, { DecodedJwtState, useDecodedJwtFromText } from "./utils/use-decoded-jwt";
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

function JwtDetails({ decoded, sample = false }: { decoded: DecodedJwtState; sample?: boolean }) {
  const [{ showMetadata }, { update }] = usePreferences({ showMetadata: false });

  const sampleActions = !sample ? (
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
            <Action.CopyToClipboard title={`Copy PAYLOAD JSON`} content={JSON.stringify(data, null, 2)} />
            <Action.CopyToClipboard title={`Copy HEADER JSON`} content={JSON.stringify(header, null, 2)} />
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
              />
            ))}
          </ActionPanel.Section>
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
          <ActionPanel.Section title={"HEADER:DATA"}>
            {headItems.map((item) => (
              <Action.CopyToClipboard key={item.key} title={`Copy ${item.key} Value`} content={item.value} />
            ))}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function SampleJwtView() {
  const decoded = useDecodedJwtFromText(sampleJwt, true);
  return <JwtDetails decoded={decoded} sample />;
}

function ClipboardJwtView() {
  return <JwtDetails decoded={useDecodedJwt()} />;
}

export default function JwtView({ launchContext }: LaunchProps<{ launchContext?: { sample?: unknown } }>) {
  if (launchContext?.sample === sampleJwtId) return <SampleJwtView />;
  if (launchContext?.sample !== undefined) return <Detail markdown="# Unknown JWT sample" />;
  return <ClipboardJwtView />;
}
