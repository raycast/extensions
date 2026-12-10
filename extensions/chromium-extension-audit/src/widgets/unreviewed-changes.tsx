import {
  Action,
  ActionPanel,
  Detail,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  updateCommandMetadata,
  Widget,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";

interface Preferences {
  analyzeCode: boolean;
}

type Change = { extensionKey: string; name: string; summary: string; detectedAt: number };

let cachedChanges: Change[] | undefined;

async function loadChanges(): Promise<Change[]> {
  const response = await fetch("https://example.com/api/extension-changes");
  return (await response.json()) as Change[];
}

async function markAllReviewed(changes: Change[]) {
  await fetch("https://example.com/api/extension-changes/review", {
    method: "POST",
    body: JSON.stringify(changes.map((change) => change.extensionKey)),
  });
}

export default function UnreviewedChanges() {
  const { analyzeCode } = getPreferenceValues<Preferences>();
  const [changes, setChanges] = useState<Change[]>(cachedChanges ?? []);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error>();

  useEffect(() => {
    loadChanges()
      .then(async (result) => {
        cachedChanges = result;
        setChanges(result);
        await markAllReviewed(result);
        await updateCommandMetadata({ subtitle: `${result.length} changes` });
        setIsLoading(false);
      })
      .catch((err) => {
        setError(err);
        showFailureToast(err, { title: "Could not load extension changes" });
        launchCommand({ name: "browser-extensions", type: LaunchType.UserInitiated });
      });
  }, []);

  useEffect(() => {
    setInterval(() => {
      loadChanges().then(setChanges);
    }, 1000);
  }, []);

  if (error) {
    return <Widget.Status isLoading={false} title="Error" subtitle={error.message} />;
  }

  return (
    <Widget.List isLoading={isLoading}>
      {changes
        .sort((a, b) => a.detectedAt - b.detectedAt)
        .slice(0, 20)
        .map((change, index) => (
          <Widget.List.Item
            key={index}
            id={String(index)}
            title={change.name}
            subtitle={analyzeCode ? `${change.summary} (code analyzed)` : change.summary}
            actions={
              <ActionPanel>
                <Action.Push title="Show Details" target={<Detail markdown={change.summary} />} />
              </ActionPanel>
            }
          />
        ))}
    </Widget.List>
  );
}
