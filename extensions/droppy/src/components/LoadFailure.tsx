import { Action, ActionPanel, Grid, Icon, List } from "@raycast/api";
import { asDroppyError } from "../lib/droppy";
import { describeError } from "../lib/feedback";
import { Glyph } from "../lib/theme";

/**
 * What a list shows when its read failed and nothing loaded before: the
 * failure, a Retry action, and the fix Droppy's refusal names. A failed read
 * never looks like an empty shelf, history, or list. Views that hold cached
 * results keep showing those instead.
 */
export function LoadFailure({
  error,
  onRetry,
  kind = "list",
  title,
}: {
  error: unknown;
  onRetry: () => void;
  kind?: "list" | "grid";
  /** Overrides the title for an ordinary failure, such as "Couldn't Load Your Notes". */
  title?: string;
}) {
  const droppyError = asDroppyError(error);
  const description = describeError(droppyError);
  const fix = description.fix;
  const heading =
    title && (droppyError.kind === "failed" || droppyError.kind === "timeout") ? title : description.title;
  const actions = (
    <ActionPanel>
      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
      {fix ? <Action title={fix.title} icon={Icon.ArrowRight} onAction={fix.onAction} /> : null}
    </ActionPanel>
  );
  const message = droppyError.kind === "failed" ? droppyError.message : description.message;
  if (kind === "grid") {
    return <Grid.EmptyView icon={Glyph.warning} title={heading} description={message} actions={actions} />;
  }
  return <List.EmptyView icon={Glyph.warning} title={heading} description={message} actions={actions} />;
}

/**
 * True when the last read failed and there is nothing cached to show in its
 * place. The failure stays up while a retry runs, so the view never flashes
 * an empty state in between.
 */
export function failedWithoutData(error: unknown, hasData: boolean): boolean {
  return !!error && !hasData;
}
