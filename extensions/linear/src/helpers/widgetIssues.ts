export function isCommandUnavailableError(error: unknown): boolean {
  return error instanceof Error && /no enabled command/i.test(error.message);
}

export type OpenWidgetTargetDeps = {
  launch: (options: { name: string; context?: { widgetIssueId: string } }) => Promise<void>;
  openUrl: (target: string) => Promise<void>;
  notifyFailure: (error: unknown, title: string, message?: string) => Promise<void>;
};

export async function openWidgetTarget(
  command: string,
  options: {
    context?: { widgetIssueId: string };
    fallbackCommands?: string[];
    fallbackUrl?: string;
  },
  deps: OpenWidgetTargetDeps,
) {
  try {
    await deps.launch({ name: command, context: options.context });
  } catch (error) {
    if (isCommandUnavailableError(error)) {
      for (const fallbackCommand of options.fallbackCommands ?? []) {
        try {
          await deps.launch({ name: fallbackCommand, context: options.context });
          return;
        } catch (fallbackError) {
          if (!isCommandUnavailableError(fallbackError)) {
            await deps.notifyFailure(fallbackError, "Could not open your issues");
            return;
          }
        }
      }

      if (options.fallbackUrl) {
        await deps.openUrl(options.fallbackUrl);
        return;
      }

      const commandTitle = command === "created-issues" ? "Created Issues" : "My Issues";
      await deps.notifyFailure(
        `Enable "${commandTitle}" in Raycast Settings to open it from the widget.`,
        `${commandTitle} command is disabled`,
      );
      return;
    }

    await deps.notifyFailure(error, "Could not open your issues");
  }
}
