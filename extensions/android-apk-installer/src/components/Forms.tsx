import { Action, ActionPanel, Form, getSelectedFinderItems, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import path from "node:path";
import { pair, requireAdb } from "../lib/adb";
import { CLASSIC_ADB_PORT, findAdbTlsService } from "../lib/discovery";
import { errorMessage } from "../lib/exec";
import { addressOf, SavedDevice, updateDevice } from "../lib/storage";
import { connectAndSave, installOnDevice, isApk } from "../lib/device";

const ADDRESS_PATTERN = /^\s*([A-Za-z0-9.-]+)(?::(\d{1,5}))?\s*$/;

function parseAddress(value: string): { host: string; port?: number } | undefined {
  const match = value.match(ADDRESS_PATTERN);
  return match ? { host: match[1], port: match[2] ? Number(match[2]) : undefined } : undefined;
}

function adbOrToast(): string | undefined {
  try {
    return requireAdb();
  } catch (error) {
    showFailureToast(error, { title: "ADB not available" });
    return undefined;
  }
}

export function AddDeviceForm(props: { onSaved: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ address: string; name: string }>({
    async onSubmit(values) {
      const address = parseAddress(values.address);
      const adb = adbOrToast();
      if (!address || !adb) return;
      const entry = await connectAndSave(adb, {
        host: address.host,
        port: address.port ?? CLASSIC_ADB_PORT,
        name: values.name.trim() || undefined,
      });
      if (entry) {
        props.onSaved();
        pop();
      }
    },
    validation: {
      address: (value) => (value && parseAddress(value) ? undefined : "Enter an IP address"),
    },
  });

  return (
    <Form
      navigationTitle="Add Device by Address"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Connect and Save" icon={Icon.Plug} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="The IP address is in the device's network settings. Port 5555 is used when you leave it out." />
      <Form.TextField title="Address" placeholder="192.168.1.20 or 192.168.1.20:5555" {...itemProps.address} />
      <Form.TextField title="Name" placeholder="Living Room TV (optional)" {...itemProps.name} />
    </Form>
  );
}

export function PairForm(props: { onSaved: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ address: string; code: string }>({
    async onSubmit(values) {
      const address = parseAddress(values.address);
      const adb = adbOrToast();
      if (!address?.port || !adb) return;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Pairing…" });
      try {
        await pair(adb, `${address.host}:${address.port}`, values.code.trim());
        toast.title = "Paired. Looking for the device's connection port…";
        const service = await findAdbTlsService(address.host);
        if (!service) {
          toast.style = Toast.Style.Failure;
          toast.title = "Paired, but the connection port wasn't found";
          toast.message =
            "Add the device by address (⌘N) with the IP address & port shown on the Wireless debugging screen.";
          return;
        }
        await toast.hide();
        const entry = await connectAndSave(adb, {
          host: address.host,
          port: service.port,
          mdnsNames: [service.mdnsName],
        });
        if (entry) {
          props.onSaved();
          pop();
        }
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't pair";
        toast.message = errorMessage(error);
      }
    },
    validation: {
      address: (value) => (value && parseAddress(value)?.port ? undefined : "Enter IP address:port"),
      code: (value) => (value && /^\s*\d{6}\s*$/.test(value) ? undefined : "Enter the 6-digit code"),
    },
  });

  return (
    <Form
      navigationTitle="Pair with Code"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Pair and Connect" icon={Icon.Link} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="On the device: Developer options → Wireless debugging → Pair device with pairing code. Enter the address and code shown there." />
      <Form.TextField title="Pairing Address" placeholder="192.168.1.20:37123" {...itemProps.address} />
      <Form.TextField title="Pairing Code" placeholder="123456" {...itemProps.code} />
    </Form>
  );
}

async function selectedApks(): Promise<string[]> {
  try {
    return (await getSelectedFinderItems()).map((item) => item.path).filter(isApk);
  } catch {
    return [];
  }
}

interface InstallFormProps {
  adb: string;
  entry: SavedDevice;
  /** Shown as the command's first screen (from "Install APK"): no navigation title, closes on success. */
  isRoot?: boolean;
}

export function InstallForm(props: InstallFormProps) {
  const finder = usePromise(selectedApks);
  const navigationTitle = props.isRoot ? undefined : `Install on ${props.entry.name}`;
  if (finder.isLoading) return <Form isLoading navigationTitle={navigationTitle} />;
  return <InstallFormFields {...props} navigationTitle={navigationTitle} initialFiles={finder.data ?? []} />;
}

function InstallFormFields(props: InstallFormProps & { initialFiles: string[]; navigationTitle?: string }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ files: string[] }>({
    async onSubmit(values) {
      const apks = values.files.filter(isApk);
      const skipped = values.files.filter((file) => !isApk(file)).map((file) => path.basename(file));
      if (apks.length === 0) {
        await showFailureToast(new Error("Choose at least one .apk file."), { title: "No APK selected" });
        return;
      }
      const installed = await installOnDevice(props.adb, props.entry, apks, {
        skipped,
        reportSuccess: props.isRoot ? "hud" : "toast",
      });
      if (installed && !props.isRoot) pop();
    },
    initialValues: { files: props.initialFiles },
    validation: { files: (value) => (value?.length ? undefined : "Add an APK file") },
  });

  return (
    <Form
      navigationTitle={props.navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Install" icon={Icon.Download} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description
        text={`APKs are installed on ${props.entry.name} (${addressOf(props.entry)}). Files selected in Finder are filled in.`}
      />
      <Form.FilePicker title="APK Files" allowMultipleSelection canChooseDirectories={false} {...itemProps.files} />
    </Form>
  );
}

export function RenameForm(props: { entry: SavedDevice; onSaved: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ name: string }>({
    async onSubmit(values) {
      await updateDevice(props.entry.id, { name: values.name.trim() });
      props.onSaved();
      await showToast({ style: Toast.Style.Success, title: `Renamed to ${values.name.trim()}` });
      pop();
    },
    initialValues: { name: props.entry.name },
    validation: { name: (value) => (value?.trim() ? undefined : "Enter a name") },
  });

  return (
    <Form
      navigationTitle="Rename Device"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename" icon={Icon.Pencil} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Living Room TV" {...itemProps.name} />
    </Form>
  );
}
