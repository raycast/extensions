import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  CloudRegion,
  CloudSession,
  getCloudSession,
  listCloudDevices,
  signIn,
  signInWithCode,
  signOutOfCloud,
} from "./utils/cloud";
import { savePrinter } from "./utils/printers";
import { Printer } from "./utils/types";

interface SignInValues {
  region: string;
  email: string;
  password: string;
  code: string;
}

function CloudSignInForm({ onSignedIn }: { onSignedIn: () => void }) {
  const [codeSent, setCodeSent] = useState(false);
  const isSubmitting = useRef(false);
  const { handleSubmit, itemProps } = useForm<SignInValues>({
    initialValues: { region: "global", email: "", password: "", code: "" },
    validation: {
      email: (value) => (value?.trim() ? undefined : "This field is required."),
      code: (value) => (codeSent && !value?.trim() ? "Enter the code from your email." : undefined),
    },
    async onSubmit({ region, email, password, code }) {
      if (isSubmitting.current) return;
      isSubmitting.current = true;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Signing In…" });
      try {
        const cloudRegion = region as CloudRegion;
        if (codeSent) {
          await signInWithCode(cloudRegion, email.trim(), code.trim());
        } else if ((await signIn(cloudRegion, email.trim(), password)) === "code-sent") {
          setCodeSent(true);
          toast.style = Toast.Style.Success;
          toast.title = "Verification Code Sent";
          toast.message = "Check your email and enter the code.";
          return;
        }
        await toast.hide();
        onSignedIn();
      } catch (error) {
        await showFailureToast(error, { title: "Could Not Sign In" });
      } finally {
        isSubmitting.current = false;
      }
    },
  });

  return (
    <Form
      navigationTitle="Sign In to Bambu Cloud"
      actions={
        <ActionPanel>
          <Action.SubmitForm title={codeSent ? "Verify Code" : "Sign in"} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Reads printer status through Bambu Cloud, so LAN Only Mode stays off. On current firmware, Bambu Cloud only accepts the light command from third-party apps." />
      <Form.Dropdown title="Region" {...itemProps.region}>
        <Form.Dropdown.Item value="global" title="Global" />
        <Form.Dropdown.Item value="china" title="China" />
      </Form.Dropdown>
      <Form.TextField title="Email" placeholder="you@example.com" {...itemProps.email} />
      <Form.PasswordField
        title="Password"
        info="Leave empty if you sign in with Google, Apple or Facebook. Bambu will email you a code instead."
        {...itemProps.password}
      />
      {codeSent && <Form.TextField title="Verification Code" placeholder="123456" {...itemProps.code} />}
    </Form>
  );
}

interface DeviceValues {
  serialNumber: string;
  name: string;
  useAmsDefault: boolean;
}

function CloudDeviceForm({
  session,
  printer,
  onSaved,
  onSignedOut,
}: {
  session: CloudSession;
  printer?: Printer;
  onSaved: () => void;
  onSignedOut: () => void;
}) {
  const { pop } = useNavigation();
  const isSaving = useRef(false);
  const { handleSubmit, itemProps, setValue, values } = useForm<DeviceValues>({
    initialValues: {
      serialNumber: printer?.serialNumber ?? "",
      name: printer?.name ?? "",
      useAmsDefault: printer?.useAmsDefault ?? false,
    },
    validation: { serialNumber: (value) => (value ? undefined : "Choose a printer.") },
    async onSubmit({ serialNumber, name, useAmsDefault }) {
      if (isSaving.current) return;
      isSaving.current = true;
      try {
        const device = devices?.find(({ dev_id }) => dev_id === serialNumber);
        await savePrinter(
          {
            name: name.trim() || device?.name || serialNumber,
            ipAddress: "",
            accessCode: "",
            serialNumber,
            useAmsDefault,
            connection: "cloud",
            cloudUsername: session.username,
          },
          printer?.id,
        );
        onSaved();
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Could Not Save Printer" });
      } finally {
        isSaving.current = false;
      }
    },
  });

  const { data: devices, isLoading } = usePromise(listCloudDevices, [session], {
    onData: (list) => {
      if (!values.serialNumber && list[0]) setValue("serialNumber", list[0].dev_id);
    },
    onError: (error) => {
      void showFailureToast(error, { title: "Could Not Load Printers" });
    },
  });

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={printer ? "Edit Cloud Printer" : "Add Cloud Printer"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={printer ? "Save Printer" : "Add Printer"} onSubmit={handleSubmit} />
          <Action
            title="Sign out of Bambu Cloud"
            icon={Icon.Logout}
            onAction={async () => {
              await signOutOfCloud();
              onSignedOut();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Printer" {...itemProps.serialNumber}>
        {printer && !devices?.some(({ dev_id }) => dev_id === printer.serialNumber) && (
          <Form.Dropdown.Item value={printer.serialNumber} title={`${printer.name} · Not in This Account`} />
        )}
        {devices?.map(({ dev_id, name, dev_product_name, online }) => (
          <Form.Dropdown.Item
            key={dev_id}
            value={dev_id}
            title={`${name}${dev_product_name ? ` (${dev_product_name})` : ""}${online ? "" : " · Offline"}`}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField title="Name" placeholder="Same as in Bambu Handy" {...itemProps.name} />
      <Form.Checkbox title="Use AMS" label="Use AMS by Default" {...itemProps.useAmsDefault} />
    </Form>
  );
}

export function CloudPrinterForm({ printer, onSaved }: { printer?: Printer; onSaved: () => void }) {
  const { data: session, isLoading, revalidate } = usePromise(getCloudSession);
  if (isLoading) return <Form isLoading />;
  if (!session)
    return (
      <CloudSignInForm
        onSignedIn={() => {
          onSaved();
          revalidate();
        }}
      />
    );
  return (
    <CloudDeviceForm
      session={session}
      printer={printer}
      onSaved={onSaved}
      onSignedOut={() => {
        onSaved();
        revalidate();
      }}
    />
  );
}
