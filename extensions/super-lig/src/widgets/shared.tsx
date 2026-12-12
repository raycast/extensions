import { Action, Icon } from "@raycast/api";
import { CommandName, openCommand } from "../lib/launch";

export const RefreshAction = ({ onRefresh }: { onRefresh: () => void }) => (
  <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={onRefresh} />
);

/** Widgets can't push views, so they open one of the extension's commands instead. */
export const OpenCommandAction = ({
  title,
  icon,
  command,
  clubId,
}: {
  title: string;
  icon: Icon;
  command: CommandName;
  clubId?: string;
}) => <Action title={title} icon={icon} onAction={() => openCommand(command, clubId)} />;

export const ordinal = (n: number) => {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");

  return `${n}${suffix}`;
};
