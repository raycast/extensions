import { Action, ActionPanel, confirmAlert, Detail, Icon, useNavigation } from "@raycast/api";
import { spawn } from "node:child_process";
import { useEffect, useState } from "react";
import type { VolumeInfo } from "./volumes";

const warning =
  "Back up important data first. This check requests no repairs, but can temporarily stall the disk or Mac. Closing this view stops the client, but filesystem work may continue.";

export function VerifyVolumeAction({ volume }: { volume: VolumeInfo }) {
  const { push } = useNavigation();
  const id = volume.DeviceIdentifier;
  if (!id || !/^disk\d+s\d+$/.test(id) || !volume.MountPoint?.startsWith("/Volumes/")) return null;
  return (
    <Action
      title="Verify Selected Volume Without Repairs"
      icon={Icon.CheckCircle}
      onAction={async () => {
        if (
          await confirmAlert({
            title: `Verify ${volume.MountPoint} (${id})?`,
            message: warning,
            primaryAction: { title: "Verify" },
          })
        ) {
          push(<Verification id={id} />);
        }
      }}
    />
  );
}

function Verification({ id }: { id: string }) {
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState("");
  useEffect(() => {
    let active = true;
    const child = spawn("/usr/sbin/diskutil", ["verifyVolume", id]);
    const append = (chunk: string) => {
      if (active) setOutput((previous) => previous + chunk);
    };
    child.stdout.setEncoding("utf8").on("data", append);
    child.stderr.setEncoding("utf8").on("data", append);
    child.on("error", (error) => {
      if (active) setStatus("Could not verify volume: " + error.message);
    });
    child.on("close", (code, signal) => {
      if (active)
        setStatus(
          (previous) =>
            previous ||
            (signal ? "Stopped by " + signal : "Exit status: " + code) +
              (code === 0
                ? ""
                : " — Use Disk Utility for repairs. For the startup disk, run First Aid from macOS Recovery."),
        );
    });
    return () => {
      active = false;
      if (child.exitCode === null && child.signalCode === null) child.kill();
    };
  }, [id]);

  return (
    <Detail
      navigationTitle={`Verify ${id}`}
      isLoading={!status}
      markdown={`### ${status || "Verifying " + id}\n\n${warning}\n\n    ${output.replace(/\n/g, "\n    ")}`}
      actions={
        <ActionPanel>
          <Action.Open title="Open in Disk Utility" target="/System/Applications/Utilities/Disk Utility.app" />
          <Action.CopyToClipboard title="Copy Verification Output" content={output + "\n" + status} />
        </ActionPanel>
      }
    />
  );
}
