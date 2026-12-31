import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { FolderCommand } from "./report";
import { ScanReport } from "./scan-mac";

export default function Command() {
  const devGroups = ["projects", "xcode", "docker", "packages"];
  return (
    <List navigationTitle="Developer Cleanup" searchBarPlaceholder="Find a scan">
      <List.Item
        title="Scan Developer Files"
        subtitle="Projects, Xcode, Docker, and package caches"
        icon={Icon.HardDrive}
        actions={
          <ActionPanel>
            <Action.Push
              title="Scan Developer Files"
              target={<ScanReport title="Developer Files" groups={devGroups} />}
            />
          </ActionPanel>
        }
      />
      <List.Item
        title="Scan a Project Folder"
        subtitle="Find node_modules and build output in a chosen folder"
        icon={Icon.Folder}
        actions={
          <ActionPanel>
            <Action.Push
              title="Choose Folder"
              target={
                <FolderCommand
                  title="Scan Project Folder"
                  description="Only the folder you choose is scanned."
                  open={(folder) => <ScanReport title="Project Cleanup" groups={["projects"]} folder={folder} />}
                />
              }
            />
          </ActionPanel>
        }
      />
    </List>
  );
}
