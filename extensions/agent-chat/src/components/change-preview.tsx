import { Action, ActionPanel, Detail, Icon, useNavigation } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import type { Turn } from "../lib/conversation";

// Render both texts literally: selected Markdown and model output must not
// render external images or change the boundary between Original and Revised.
function literal(text: string) {
  const fence = "~".repeat(
    (text.match(/~+/g) ?? []).reduce<number>(
      (max, run) => Math.max(max, run.length),
      2,
    ) + 1,
  );
  return `${fence}\n${text}\n${fence}`;
}

export function ChangePreview({
  turn,
  apply,
}: {
  turn: Turn;
  apply: (id: string, active: () => boolean) => Promise<boolean>;
}) {
  const { pop } = useNavigation();
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <Detail
      navigationTitle="Preview Changes"
      markdown={`## Original\n\n${literal(turn.question)}\n\n## Revised\n\n${literal(turn.answer)}`}
      isLoading={busy}
      actions={
        !busy ? (
          <ActionPanel>
            <Action
              title="Replace Original Selection"
              icon={Icon.Pencil}
              style={Action.Style.Destructive}
              onAction={async () => {
                setBusy(true);
                try {
                  if (
                    (await apply(turn.id, () => mounted.current)) &&
                    mounted.current
                  )
                    pop();
                } finally {
                  if (mounted.current) setBusy(false);
                }
              }}
            />
            <Action.CopyToClipboard
              title="Copy Revised Text"
              content={turn.answer}
              concealed
            />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
