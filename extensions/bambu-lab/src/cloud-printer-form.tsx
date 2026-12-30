import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { type ReactNode, useRef, useState } from "react";
import {
  CloudRegion,
  CloudSession,
  getCloudSessions,
  listCloudDevices,
  signIn,
  signInWithCode,
  signOutOfCloud,
} from "./utils/cloud";
import { PrinterForm } from "./printer-list";
import { removeCachedPrinterPreview } from "./utils/printer-status-cache";
import { getPrinters, savePrinter } from "./utils/printers";
import { Printer } from "./utils/types";

interface SignInValues {
  region: string;
  email: string;
  password: string;
  code: string;
}

function CloudSignInForm({
  onSignedIn,
  extraActions,
}: {
  onSignedIn: (username: string) => void;
  extraActions?: ReactNode;
}) {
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
        const username = codeSent
          ? await signInWithCode(cloudRegion, email.trim(), code.trim())
          : (await signIn(cloudRegion, email.trim(), password)).username;
        if (!username) {
          setCodeSent(true);
          toast.style = Toast.Style.Success;
          toast.title = "Verification Code Sent";
          toast.message = "Check your email and enter the code.";
          return;
        }
        await toast.hide();
        onSignedIn(username);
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
          <Action.SubmitForm title={codeSent ? "Verify Code" : "Sign in"} icon={Icon.Person} onSubmit={handleSubmit} />
          {extraActions}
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
        placeholder="Bambu Lab account password"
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
  accounts,
  printer,
  onAccountChange,
  onSaved,
  closeParent,
  onSignedIn,
  onSignedOut,
  switchToLan,
}: {
  session: CloudSession;
  accounts: CloudSession[];
  printer?: Printer;
  onAccountChange: (username: string) => void;
  onSaved: () => void;
  closeParent?: () => void;
  onSignedIn: (username: string) => void;
  onSignedOut: () => void;
  switchToLan?: ReactNode;
}) {
  const { pop, push } = useNavigation();
  const isSaving = useRef(false);
  // A saved cloud printer stays selectable in its own account even when the cloud no longer lists it.
  const keepsMissingPrinter = printer?.connection === "cloud" && printer.cloudUsername === session.username;
  const { handleSubmit, itemProps, setValue, values } = useForm<DeviceValues>({
    initialValues: {
      serialNumber: printer?.serialNumber ?? "",
      name: printer?.name ?? "",
      useAmsDefault: printer?.useAmsDefault ?? false,
    },
    validation: {
      serialNumber: (value) => {
        if (!value) return "Choose a printer.";
        // Never bind a printer to an account that doesn't own it; the user has to pick one explicitly.
        if (devices && !keepsMissingPrinter && !devices.some(({ dev_id }) => dev_id === value)) {
          return "This printer is not in the selected account. Choose another printer or account.";
        }
      },
    },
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
        closeParent?.();
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Could Not Save Printer" });
      } finally {
        isSaving.current = false;
      }
    },
  });

  const {
    data: devices,
    isLoading,
    revalidate,
  } = usePromise(listCloudDevices, [session], {
    onData: (list) => {
      // Only a new printer gets a default; editing keeps the saved printer until the user picks another.
      const known = list.some(({ dev_id }) => dev_id === values.serialNumber);
      if (!printer && !known) setValue("serialNumber", list[0]?.dev_id ?? "");
    },
    failureToastOptions: { title: "Could Not Load Printers" },
  });

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={printer ? "Edit Cloud Printer" : "Add Cloud Printer"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={printer ? "Save Printer" : "Add Printer"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
          <Action title="Reload Printers" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action
            title="Sign in to Another Account"
            icon={Icon.AddPerson}
            onAction={() =>
              push(
                <CloudSignInForm
                  onSignedIn={(username) => {
                    onSignedIn(username);
                    pop();
                  }}
                />,
              )
            }
          />
          {switchToLan}
          <Action
            title={`Sign out of ${session.email}`}
            icon={Icon.Logout}
            style={Action.Style.Destructive}
            onAction={async () => {
              const printers = await getPrinters();
              printers
                .filter(({ cloudUsername }) => cloudUsername === session.username)
                .forEach(removeCachedPrinterPreview);
              await signOutOfCloud(session.username);
              onSignedOut();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="account" title="Account" value={session.username} onChange={onAccountChange}>
        {accounts.map(({ username, email }) => (
          <Form.Dropdown.Item key={username} value={username} title={email} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown title="Printer" {...itemProps.serialNumber}>
        {printer && !devices?.some(({ dev_id }) => dev_id === printer.serialNumber) && (
          <Form.Dropdown.Item
            value={printer.serialNumber}
            title={`${printer.name} · ${keepsMissingPrinter ? "No Longer Listed" : "Not in This Account"}`}
          />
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

export function CloudPrinterForm({
  printer,
  onSaved,
  closeParent,
}: {
  printer?: Printer;
  onSaved: () => void;
  /** Closes the form that opened this one, so saving returns to the printer list. */
  closeParent?: () => void;
}) {
  const { pop, push } = useNavigation();
  const { data: sessions, isLoading, revalidate } = usePromise(getCloudSessions);
  const [username, setUsername] = useState(printer?.cloudUsername);
  if (isLoading && !sessions) return <Form isLoading />;

  // Account changes also change which printers have a session, so the list refreshes too.
  function onAccountsChanged() {
    onSaved();
    revalidate();
  }
  function onSignedIn(signedIn: string) {
    setUsername(signedIn);
    onAccountsChanged();
  }

  // Also offered while signed out, so a cloud printer can move to LAN without being re-added.
  const switchToLan = printer?.connection === "cloud" && (
    <Action
      title="Switch to LAN Connection"
      icon={Icon.Network}
      onAction={() => push(<PrinterForm printer={printer} onSaved={onSaved} closeParent={pop} />)}
    />
  );

  const accounts = Object.values(sessions ?? {});
  // A printer whose account was signed out never falls back to another account; the user signs in or picks one.
  const session = username ? sessions?.[username] : accounts[0];
  if (!session) {
    return (
      <CloudSignInForm
        onSignedIn={onSignedIn}
        extraActions={
          <>
            {accounts.length > 0 && (
              <Action
                title="Use Another Signed-In Account"
                icon={Icon.TwoPeople}
                onAction={() => setUsername(accounts[0].username)}
              />
            )}
            {switchToLan}
          </>
        }
      />
    );
  }
  return (
    <CloudDeviceForm
      session={session}
      accounts={accounts}
      printer={printer}
      onAccountChange={setUsername}
      onSaved={onSaved}
      closeParent={closeParent}
      onSignedIn={onSignedIn}
      onSignedOut={onAccountsChanged}
      switchToLan={switchToLan}
    />
  );
}
