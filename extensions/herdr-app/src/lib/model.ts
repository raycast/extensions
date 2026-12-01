export interface Terminal {
  terminal: string;
  pane?: string | null;
  name?: string | null;
  app?: string | null;
  status?: string | null;
  sub_agents?: string[];
}

export interface Tab {
  id: string;
  name: string;
  active: boolean;
  terminals: Terminal[];
}

export interface Space {
  id: string;
  name: string;
  folder: string;
  machine: string | null;
  active: boolean;
  tabs: Tab[];
}

export interface Snapshot {
  spaces: Space[];
}

export interface TerminalRow extends Terminal {
  space: Space;
  tab: Tab;
  address: string;
}

/** Addresses are scoped to a core. Never send a remote terminal ID to the local core. */
export function terminalAddress(id: string, machine: string | null): string {
  return machine && !id.includes("/") ? `${machine}/${id}` : id;
}

export function terminalRows(snapshot: Snapshot): TerminalRow[] {
  const result: TerminalRow[] = [];
  for (const space of snapshot.spaces) {
    for (const tab of space.tabs) {
      for (const terminal of tab.terminals) {
        result.push({ ...terminal, space, tab, address: terminalAddress(terminal.terminal, space.machine) });
        // App ls returns child addresses, without their status or program metadata.
        for (const child of terminal.sub_agents || []) {
          result.push({ terminal: child, space, tab, address: terminalAddress(child, space.machine) });
        }
      }
    }
  }
  return result;
}

export function terminalTitle(row: TerminalRow): string {
  return row.name || row.app || row.terminal;
}

export function parseSnapshot(output: string): Snapshot {
  const value = JSON.parse(output) as Snapshot;
  if (!value || !Array.isArray(value.spaces)) throw new Error("Herdr App returned an invalid space list");
  for (const space of value.spaces) {
    if (typeof space.id !== "string" || !Array.isArray(space.tabs)) throw new Error("Invalid Herdr App space");
    for (const tab of space.tabs) {
      if (typeof tab.id !== "string" || !Array.isArray(tab.terminals)) throw new Error("Invalid Herdr App tab");
      const validate = (terminal: Terminal) => {
        if (!terminal || typeof terminal.terminal !== "string" || !terminal.terminal) {
          throw new Error("Invalid Herdr App terminal address");
        }
        if (terminal.sub_agents !== undefined) {
          if (!Array.isArray(terminal.sub_agents)) throw new Error("Invalid Herdr App sub-agent list");
          if (terminal.sub_agents.some((child) => typeof child !== "string" || !child)) {
            throw new Error("Invalid Herdr App sub-agent address");
          }
        }
      };
      tab.terminals.forEach(validate);
    }
  }
  return value;
}

export function outputMarkdown(output: string): string {
  const runs = output.match(/`+/g) || [];
  const fence = "`".repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
  return `${fence}text\n${output}\n${fence}`;
}
